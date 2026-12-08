// Talks to the user's own Cloudflare Worker, and to Open Prices as an optional fallback.
import { OFFER_PARSERS, parseUcp, parseWoo, type Found } from './sources'
import { mentions, queryFor } from './synonyms'
import { family } from './variants'
import { isMatch } from './match'
import { brandOk } from './planner'
import { db, matchKey, savePrice, setSetting } from './db'
import { today, parsePack } from './units'
import type { Item, Shop } from './types'

export const DEFAULT_WORKER = 'https://kadai-master.vinoth-jey.workers.dev'
export const workerKey = () => (localStorage.getItem('kadai.workerKey') ?? '').trim()
// the password alone is enough: the address is filled in
export const workerUrl = () => (localStorage.getItem('kadai.workerUrl') ?? '').trim().replace(/\/+$/, '') || (workerKey() ? DEFAULT_WORKER : '')

async function worker(path: string, init: RequestInit = {}): Promise<Response> {
  if (!workerUrl()) throw new Error('Type the Worker password in Settings first.')
  const ctl = new AbortController()
  const timer = setTimeout(() => ctl.abort(), 30000)
  try {
    const r = await fetch(workerUrl() + path, { ...init, signal: ctl.signal, headers: { 'x-relay-key': workerKey(), ...init.headers } })
    if (!r.ok) throw new Error(r.status === 401 ? 'Worker password is wrong' : r.status === 400 ? 'not in your Worker yet (update the Worker)' : `source unavailable (${r.status})`)
    return r
  } finally { clearTimeout(timer) }
}
export const pingWorker = async () => (await worker('/ping')).ok

const offerCache = new Map<string, { at: number; list: Found[] }>()
export async function offers(shopId: keyof typeof OFFER_PARSERS): Promise<Found[]> {
  const hit = offerCache.get(shopId)
  if (hit && Date.now() - hit.at < 3600000) return hit.list
  const html = await (await worker(`/offers/${shopId}`)).text()
  const list = OFFER_PARSERS[shopId](new DOMParser().parseFromString(html, 'text/html'), today())
  if (!list.length) throw new Error('source unavailable (page layout changed?)')
  offerCache.set(shopId, { at: Date.now(), list })
  return list
}
export async function shopSearch(shopId: string, q: string): Promise<Found[]> {
  const r = await worker('/search', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ shop: shopId, q }) })
  const data = await r.json()
  return Array.isArray(data) ? parseWoo(shopId, data) : parseUcp(shopId, data)
}

export interface SourceResult { shop: Shop; found: Found[]; error?: string }

/** Search every shop of the item's section that has an automatic source. */
export async function searchAll(item: Item, shops: Shop[]): Promise<SourceResult[]> {
  const auto = shops.filter(s => s.section === item.section && s.auto !== 'none')
  return Promise.all(auto.map(async shop => {
    try {
      const brand = item.brandMode === 'exact' ? item.brand.trim() : ''
      const name = queryFor(item.name, shop.section)
      let found: Found[]
      if (shop.auto === 'ucp') found = await shopSearch(shop.id, `${brand} ${name}`.trim())
      else found = (await offers(shop.id as keyof typeof OFFER_PARSERS)).filter(f => (family(item.name)?.kind ? isMatch(f.product, item.name) : mentions(f.product, item.name)))
      found = found.filter(f => f.available !== false && brandOk(item, f))
      return { shop, found: found.slice(0, 30) }
    } catch (e) {
      return { shop, found: [], error: e instanceof Error ? e.message : 'source unavailable' }
    }
  }))
}

/** Update prices of products the user approved before. New products are never added silently. */
export async function refreshApproved(onStep: (text: string) => void) {
  const items = await db.items.toArray(), shops = await db.shops.toArray(), matches = await db.matches.toArray()
  const approved = new Set(matches.map(m => m.key))
  const errors = new Set<string>()
  let updated = 0
  for (const item of items) {
    const mine = shops.filter(s => matches.some(m => m.itemId === item.id && m.shopId === s.id))
    if (!mine.some(s => s.auto !== 'none')) continue
    onStep(item.name)
    for (const r of await searchAll({ ...item, brandMode: 'any' }, mine)) {
      if (r.error) errors.add(`${r.shop.name}: ${r.error}`)
      for (const f of r.found) {
        if (!f.packQty || !f.unit || !approved.has(matchKey(item.id, r.shop.id, f.product))) continue
        await savePrice({ itemId: item.id, shopId: r.shop.id, product: f.product, brand: f.brand, packQty: f.packQty, unit: f.unit,
          price: f.price, type: f.type, source: r.shop.auto === 'ucp' ? 'search' : 'offers', date: today(),
          validFrom: f.validFrom, validTo: f.validTo, url: f.url })
        updated++
      }
    }
  }
  await setSetting('lastRefresh', today())
  return { updated, errors: [...errors] }
}

export interface CrowdPrice { product: string; brand: string; shop: string; city: string; price: number; date: string; packQty?: number; unit?: 'kg' | 'l' | 'pc' }
/** Open Prices (Open Food Facts): community data, optional fallback. */
export async function crowdPrices(q: string): Promise<CrowdPrice[]> {
  const search = await fetch(`https://world.openfoodfacts.org/cgi/search.pl?search_terms=${encodeURIComponent(q)}&json=1&page_size=6&fields=code,product_name,brands,quantity&countries_tags_en=germany`)
  if (!search.ok) throw new Error('Open Food Facts unavailable')
  const products: any[] = (await search.json()).products ?? []
  const lists = await Promise.all(products.map(async p => {
    const r = await fetch(`https://prices.openfoodfacts.org/api/v1/prices?product_code=${encodeURIComponent(p.code)}&currency=EUR&order_by=-date&size=4`)
    if (!r.ok) return []
    const pack = parsePack(p.quantity ?? '')
    return ((await r.json()).items ?? []).filter((x: any) => x.price > 0).map((x: any): CrowdPrice => ({
      product: p.product_name || p.code, brand: p.brands ?? '', shop: x.location?.osm_name ?? 'unknown shop',
      city: x.location?.osm_address_city ?? '', price: Math.round(x.price * 100), date: x.date,
      packQty: pack?.qty, unit: pack?.unit,
    }))
  }))
  return lists.flat().sort((a, b) => b.date.localeCompare(a.date)).slice(0, 15)
}
