// Looks prices up by itself for everything on the list.
import { db, getRejected, matchKey, onList, savePrice, setSetting, uid } from './db'
import { searchAll, workerUrl, type SourceResult } from './prices'
import { isMatch } from './match'
import { packsFor } from './planner'
import { today } from './units'
import type { Found } from './sources'
import type { Item, Price } from './types'

export interface AutoState { busy: string[]; errors: string[] }
let state: AutoState = { busy: [], errors: [] }
const listeners = new Set<(s: AutoState) => void>()
const set = (patch: Partial<AutoState>) => { state = { ...state, ...patch }; listeners.forEach(f => f(state)) }
export const onAuto = (f: (s: AutoState) => void) => { f(state); listeners.add(f); return () => { listeners.delete(f) } }

const signature = (i: Item) => [i.section, i.name, i.brandMode === 'exact' ? i.brand : '', i.unit].join('|').toLowerCase()
type Checked = Record<string, { sig: string; day: string }>

/** The best few real offers of one shop for this item. */
export function pick(item: Item, shopId: string, found: Found[], source: 'search' | 'offers', rejected: Set<string>): Price[] {
  return found
    .filter(f => f.type !== 'app' && f.available !== false && isMatch(f.product, item.name) && !rejected.has(matchKey(item.id, shopId, f.product)))
    .map(f => {
      const pack = f.packQty && f.unit ? { packQty: f.packQty, unit: f.unit } : item.unit === 'pc' ? { packQty: 1, unit: 'pc' as const } : null
      return pack && { id: uid(), itemId: item.id, shopId, product: f.product, brand: f.brand, ...pack, price: f.price, type: f.type,
        source, date: today(), validFrom: f.validFrom, validTo: f.validTo, url: f.url, auto: true } as Price
    })
    .filter((p): p is Price => !!p && packsFor(item, p) !== null)
    .sort((a, b) => packsFor(item, a)! * a.price - packsFor(item, b)! * b.price)
    .slice(0, 3)
}

async function lookUp(item: Item, results: SourceResult[]) {
  const rejected = new Set(await getRejected())
  const approved = await db.matches.where('itemId').equals(item.id).toArray()
  for (const r of results) {
    if (r.error) continue // keep the last known price
    const source = r.shop.auto === 'ucp' ? 'search' : 'offers'
    const mine = approved.filter(m => m.shopId === r.shop.id)
    if (mine.length) { // the user chose a product here: only update that one
      for (const f of r.found) {
        if (!f.packQty || !f.unit || !mine.some(m => m.key === matchKey(item.id, r.shop.id, f.product))) continue
        await savePrice({ itemId: item.id, shopId: r.shop.id, product: f.product, brand: f.brand, packQty: f.packQty, unit: f.unit,
          price: f.price, type: f.type, source, date: today(), validFrom: f.validFrom, validTo: f.validTo, url: f.url })
      }
      continue
    }
    const old = (await db.prices.where('itemId').equals(item.id).toArray()).filter(p => p.auto && p.shopId === r.shop.id)
    await db.prices.bulkDelete(old.map(p => p.id))
    await db.prices.bulkPut(pick(item, r.shop.id, r.found, source, rejected))
  }
}

// one line per reason, not one per shop
const grouped = (errors: Map<string, string>) => [...new Set(errors.values())]
  .map(why => `${[...errors].filter(([, w]) => w === why).map(([shop]) => shop).join(', ')}: ${why}`)

let running = false, again = false
const failed = new Map<string, number>() // item -> time of a failed try, so shops are not asked on every tap
/** Check every listed item that is new, changed or not checked today. */
export async function autoPrices(force = false): Promise<void> {
  if (!workerUrl() || !navigator.onLine) return
  if (running) { again = true; return }
  running = true
  try {
    const checked = ((await db.settings.get('checked'))?.value ?? {}) as Checked
    const shops = await db.shops.toArray()
    const due = (await db.items.toArray()).filter(i => onList(i) && !i.done &&
      (force || ((checked[i.id]?.sig !== signature(i) || checked[i.id]?.day !== today()) && Date.now() - (failed.get(i.id + signature(i)) ?? 0) > 600000)))
    if (!due.length) return
    const errors = new Map<string, string>()
    set({ busy: due.map(i => i.id), errors: [] })
    for (const item of due) {
      const results = await searchAll(item, shops)
      for (const r of results) if (r.error) errors.set(r.shop.name, r.error)
      if (await db.items.get(item.id)) await lookUp(item, results)
      if (results.every(r => !r.error)) checked[item.id] = { sig: signature(item), day: today() }
      else failed.set(item.id + signature(item), Date.now())
      set({ busy: state.busy.filter(id => id !== item.id), errors: grouped(errors) })
    }
    await setSetting('checked', checked)
  } finally {
    running = false
    set({ busy: [] })
    if (again) { again = false; void autoPrices() }
  }
}
