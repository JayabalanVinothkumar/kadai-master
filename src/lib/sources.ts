import { parsePack } from './units'
import type { PriceType, Unit } from './types'

export interface Found {
  shopId: string; product: string; brand: string; price: number; type: PriceType
  packQty?: number; unit?: Unit; url?: string; validFrom?: string; validTo?: string; available?: boolean
}

const withPack = (f: Found, label: string): Found => {
  const p = parsePack(label)
  return p ? { ...f, packQty: p.qty, unit: p.unit } : f
}
const txt = (el: Element | null | undefined) => (el?.textContent ?? '').replace(/\s+/g, ' ').trim()
const money = (s: string) => {
  const m = s.replace(/\*/g, '').match(/(\d+)[.,](\d{2}|–|-)/)
  return m ? Number(m[1]) * 100 + (/\d{2}/.test(m[2]) ? Number(m[2]) : 0) : null
}
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

/** Weekly offers end on Saturday. */
export function comingSaturday(from: string): string {
  const d = new Date(from + 'T12:00:00')
  d.setDate(d.getDate() + ((6 - d.getDay() + 7) % 7))
  return iso(d)
}

export function parsePenny(doc: Document, now: string): Found[] {
  const out: Found[] = []
  for (const a of doc.querySelectorAll('a.offer-tile__link')) {
    const label = txt(a.querySelector('.l-visually-hidden'))
    const m = label.match(/^(.*),\s*([^,]*?pre?is)\s+(\d+[.,]\d{2})\s*€/i)
    if (!m) continue
    const href = a.getAttribute('href') ?? ''
    out.push(withPack({ shopId: 'penny', product: m[1].trim(), brand: '', price: money(m[3])!,
      type: /app/i.test(m[2]) ? 'app' : 'offer', validTo: comingSaturday(now),
      url: href ? new URL(href, 'https://www.penny.de').href : undefined }, m[1]))
  }
  return out
}

export function parseKaufland(doc: Document, now: string): Found[] {
  const out: Found[] = []
  for (const t of doc.querySelectorAll('.k-product-tile')) {
    const brand = txt(t.querySelector('.k-product-tile__title'))
    const name = txt(t.querySelector('.k-product-tile__subtitle'))
    const size = txt(t.querySelector('.k-product-tile__unit-price'))
    const base = { shopId: 'kaufland', brand, product: [brand, name].filter(Boolean).join(' '), validTo: comingSaturday(now) }
    if (!base.product) continue
    const normal = money(txt(t.querySelector('.k-product-tile__pricetags-normal .k-price-tag__price')))
    if (normal) out.push(withPack({ ...base, price: normal, type: 'offer' }, size))
    const card = money(txt(t.querySelector('.k-product-tile__pricetags-loyalty .k-price-tag__price')))
    if (card) out.push(withPack({ ...base, price: card, type: 'app' }, size))
  }
  return out
}

export function parseAldi(doc: Document, now: string): Found[] {
  const out: Found[] = []
  let from: string | undefined
  const year = Number(now.slice(0, 4))
  // headings such as "Ab Do. 10.12." apply to the tiles that follow them
  for (const el of doc.querySelectorAll('h1,h2,h3,h4,.product-tile')) {
    if (!el.classList.contains('product-tile')) {
      const m = txt(el).match(/Ab\s+\p{L}{2}\.?\s*(\d{1,2})\.(\d{1,2})\./u)
      if (m) {
        let d = new Date(year, Number(m[2]) - 1, Number(m[1]), 12)
        if (d.getTime() - Date.parse(now) > 180 * 86400000) d = new Date(year - 1, d.getMonth(), d.getDate(), 12)
        if (Date.parse(now) - d.getTime() > 180 * 86400000) d = new Date(year + 1, d.getMonth(), d.getDate(), 12)
        from = iso(d)
      }
      continue
    }
    const brand = txt(el.querySelector('[data-testid="brand-name"]'))
    const name = txt(el.querySelector('[data-testid="product-name"]'))
    const price = money(txt(el.querySelector('[data-testid="tag-current-price-amount"]')))
    if (!name || !price) continue
    const start = from && from > now ? from : now
    out.push(withPack({ shopId: 'aldi', brand, product: [brand, name].filter(Boolean).join(' '), price,
      type: 'offer', validFrom: from, validTo: comingSaturday(start) },
      txt(el.querySelector('[data-testid="tag-sales-unit"]'))))
  }
  return out
}

export const OFFER_PARSERS = { penny: parsePenny, kaufland: parseKaufland, aldi: parseAldi } as const

const decode = (s: string) => new DOMParser().parseFromString(s, 'text/html').documentElement.textContent ?? s

/** Reply of a WooCommerce product list */
export function parseWoo(shopId: string, list: any[]): Found[] {
  const out: Found[] = []
  for (const p of list) {
    const price = Number(p?.prices?.price)
    if (!p?.name || !price || p.prices.currency_code !== 'EUR' || p.prices.currency_minor_unit !== 2) continue
    const product = p.name.includes('&') ? decode(p.name) : p.name
    out.push(withPack({ shopId, product, brand: '', price, url: p.permalink, available: p.is_in_stock !== false,
      type: p.on_sale ? 'offer' : 'regular' }, product))
  }
  return out
}

/** Reply of a Shopify catalog search */
export function parseUcp(shopId: string, rpc: any): Found[] {
  let data = rpc?.result?.structuredContent
  if (!data) { try { data = JSON.parse(rpc?.result?.content?.[0]?.text) } catch { /* handled below */ } }
  if (!Array.isArray(data?.products)) throw new Error(rpc?.error?.message ?? 'unexpected reply')
  const out: Found[] = []
  for (const p of data.products) {
    for (const v of p.variants ?? []) {
      if (v?.price?.amount == null || (v.price.currency && v.price.currency !== 'EUR')) continue
      const variant = v.title && v.title !== 'Default Title' ? v.title : ''
      const product = [p.title, variant].filter(Boolean).join(' ')
      out.push(withPack({ shopId, product, brand: '', price: v.price.amount, url: p.url,
        available: v.availability?.available !== false,
        type: v.list_price?.amount > v.price.amount ? 'offer' : 'regular' }, variant ? `${variant} ${p.title}` : p.title))
    }
  }
  return out
}
