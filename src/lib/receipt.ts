// Turning a photo, PDF or REWE eBon into price lines the user can check.
import { parsePack, toCents } from './units'
import type { PriceType, Unit } from './types'
import { askAI } from './ai'

export interface ReadLine { product: string; brand: string; price: number; packQty?: number; unit?: Unit; type: PriceType }
export interface ReadResult { shop: string; date: string; lines: ReadLine[]; by: string }

const PROMPT = `You read grocery prices from a photo of a receipt, shelf label or flyer from a shop in Germany.
Return only JSON: {"shop":"","date":"YYYY-MM-DD or empty","items":[{"item":"product name","brand":"","pack_size":"e.g. 500g, 1l, 6 pc, or empty","price":"price of ONE pack in euro, e.g. 1.99","unit_price":"","type":"regular|offer|app"}]}
Only list what is clearly readable. Never guess a price or a pack size. Skip deposits (Pfand), totals, tax, payment and loyalty lines.`

export function fromAI(data: any, by: string): ReadResult {
  const lines: ReadLine[] = []
  for (const x of Array.isArray(data?.items) ? data.items : []) {
    const price = toCents(String(x?.price ?? ''))
    const product = String(x?.item ?? '').trim()
    if (!product || !price) continue
    const pack = parsePack(String(x.pack_size ?? '')) ?? parsePack(product)
    lines.push({ product, brand: String(x.brand ?? '').trim(), price, packQty: pack?.qty, unit: pack?.unit,
      type: x.type === 'offer' || x.type === 'app' ? x.type : 'regular' })
  }
  const date = /^\d{4}-\d{2}-\d{2}$/.test(data?.date) ? data.date : ''
  return { shop: String(data?.shop ?? '').trim(), date, lines, by }
}

const SHOP_NAMES = ['REWE', 'EDEKA', 'Lidl', 'ALDI', 'Kaufland', 'Penny', 'Netto']
/** Read the text of a digital receipt (eBon) without any AI. */
export function parseEbon(text: string): ReadResult {
  const rows = text.split('\n').map(r => r.replace(/\s+/g, ' ').trim()).filter(Boolean)
  const shop = SHOP_NAMES.find(n => new RegExp(`\\b${n}\\b`, 'i').test(text)) ?? ''
  const d = text.match(/\b(\d{2})\.(\d{2})\.(20\d{2})\b/)
  const lines: ReadLine[] = []
  for (const row of rows) {
    if (/^(summe|zu zahlen|total|geg\.|rückgeld)/i.test(row)) break
    const each = row.match(/^(\d+)\s*(?:stk|x)\s*[x×]?\s*(-?\d+,\d{2})/i)
    const weighed = row.match(/(\d+,\d{3})\s*kg\s*[x×]\s*(\d+,\d{2})/i)
    const last = lines[lines.length - 1]
    if (weighed && last) { Object.assign(last, { price: toCents(weighed[2])!, packQty: 1, unit: 'kg' }); continue }
    if (each && last) { last.price = toCents(each[2].replace('-', ''))!; continue }
    const m = row.match(/^(.*[A-Za-zÄÖÜäöü].*?)\s+(-?\d+,\d{2})\s*[AB]?\s*\*?$/)
    if (!m || m[2].startsWith('-') || /pfand|leergut|rabatt|coupon|mwst|steuer|^eur\b/i.test(m[1])) continue
    const pack = parsePack(m[1])
    lines.push({ product: m[1].trim(), brand: '', price: toCents(m[2])!, packQty: pack?.qty, unit: pack?.unit, type: 'regular' })
  }
  return { shop, date: d ? `${d[3]}-${d[2]}-${d[1]}` : '', lines, by: 'eBon text (no AI)' }
}

async function toJpeg(source: Blob): Promise<string> {
  const url = URL.createObjectURL(source)
  try {
    const img = new Image()
    await new Promise((ok, bad) => { img.onload = ok; img.onerror = () => bad(new Error('Could not open this picture.')); img.src = url })
    const scale = Math.min(1, 1600 / Math.max(img.width, img.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(img.width * scale); canvas.height = Math.round(img.height * scale)
    canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height)
    return canvas.toDataURL('image/jpeg', 0.8)
  } finally { URL.revokeObjectURL(url) }
}

async function readPdf(file: File): Promise<{ text: string; images: () => Promise<string[]> }> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs')
  const workerSrc = (await import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url')).default
  pdfjs.GlobalWorkerOptions.workerSrc = workerSrc
  const pdf = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise
  let text = ''
  for (let n = 1; n <= Math.min(pdf.numPages, 6); n++) {
    const content = await (await pdf.getPage(n)).getTextContent()
    const rows = new Map<number, [number, string][]>()
    for (const it of content.items as any[]) {
      const y = Math.round(it.transform[5])
      if (!rows.has(y)) rows.set(y, [])
      rows.get(y)!.push([it.transform[4], it.str])
    }
    text += [...rows.keys()].sort((a, b) => b - a)
      .map(y => rows.get(y)!.sort((a, b) => a[0] - b[0]).map(x => x[1]).join(' ')).join('\n') + '\n'
  }
  const images = async () => {
    const out: string[] = []
    for (let n = 1; n <= Math.min(pdf.numPages, 3); n++) {
      const page = await pdf.getPage(n)
      const viewport = page.getViewport({ scale: 2 })
      const canvas = document.createElement('canvas')
      canvas.width = viewport.width; canvas.height = viewport.height
      await page.render({ canvas, canvasContext: canvas.getContext('2d')!, viewport }).promise
      out.push(canvas.toDataURL('image/jpeg', 0.8))
    }
    return out
  }
  return { text, images }
}

async function readImage(image: string): Promise<ReadResult> {
  const { data, by } = await askAI(PROMPT, image)
  return fromAI(data, by)
}

export async function readFile(file: File): Promise<ReadResult> {
  if (file.type === 'application/pdf' || /\.pdf$/i.test(file.name)) {
    const pdf = await readPdf(file)
    const direct = parseEbon(pdf.text)
    if (direct.lines.length >= 2) return direct
    const pages: ReadResult[] = []
    for (const image of await pdf.images()) pages.push(await readImage(image))
    return { ...pages[0], lines: pages.flatMap(p => p.lines) }
  }
  return readImage(await toJpeg(file))
}
