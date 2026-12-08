import type { Unit } from './types'

export const eur = (cents: number) => '€' + (cents / 100).toFixed(2)
/** "3,49" | "3.49" | "€3" -> cents, null when it is not a number */
export function toCents(s: string): number | null {
  const t = s.replace(/[€\s]/g, '').replace(',', '.')
  if (!/^\d+(\.\d{0,2})?$|^\.\d{1,2}$/.test(t)) return null
  return Math.round(parseFloat(t) * 100)
}
export const today = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

const num = (s: string) => parseFloat(s.replace(',', '.'))
const norm = (value: number, u: string): { qty: number; unit: Unit } => {
  const x = u.toLowerCase()
  if (x === 'kg') return { qty: value, unit: 'kg' }
  if (/^(g|gm|gms|gr|grm)$/.test(x)) return { qty: value / 1000, unit: 'kg' }
  if (x === 'ml') return { qty: value / 1000, unit: 'l' }
  if (x === 'cl') return { qty: value / 100, unit: 'l' }
  return { qty: value, unit: 'l' }
}
const U = '(kg|gms|gm|grm|gr|g|ml|cl|ltr|litre|liter|l)(?![a-zäöü])'

/** Pack size from a product title or offer label. Ranges use the smaller size. */
export function parsePack(text: string): { qty: number; unit: Unit } | null {
  const t = text.toLowerCase()
  if (/\bkg-preis\b|\bje kg\b|\bper kg\b/.test(t)) return { qty: 1, unit: 'kg' }
  let m = t.match(new RegExp(`(\\d+)\\s*[x×]\\s*(\\d+(?:[.,]\\d+)?)\\s*-?\\s*${U}`))
  if (m) { const r = norm(num(m[2]), m[3]); return { qty: r.qty * Number(m[1]), unit: r.unit } }
  m = t.match(new RegExp(`(\\d+(?:[.,]\\d+)?)\\s*-\\s*\\d+(?:[.,]\\d+)?\\s*-?\\s*${U}`))
  if (m) return norm(num(m[1]), m[2])
  m = t.match(new RegExp(`(\\d+(?:[.,]\\d+)?)\\s*-?\\s*${U}`))
  if (m) return norm(num(m[1]), m[2])
  m = t.match(/(\d+)\s*(?:er[- ]|st(?:ü|u)ck|stk|st\.|pcs?\b|pieces)/)
  if (m) return { qty: Number(m[1]), unit: 'pc' }
  if (/\bstück\b|\bje bund\b/.test(t)) return { qty: 1, unit: 'pc' }
  return null
}
export const unitPrice = (price: number, packQty: number) => Math.round(price / (packQty || 1))
export const perLabel = (u: Unit) => (u === 'pc' ? 'pc' : u)
