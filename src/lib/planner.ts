import type { Item, Price, Shop } from './types'

export const DEFAULT_MIN_SAVING = 300
export const STALE_DAYS = 60

export interface Line { item: Item; price: Price; packs: number; cost: number; onlyHere: boolean }
export interface ShopBasket {
  shop: Shop; lines: Line[]; subtotal: number; delivery: number; frozen: number
  total: number; missingForFree: number
}
export interface Plan { baskets: ShopBasket[]; total: number }
export interface SectionPlan { plan: Plan; unpriced: Item[]; note: string }

export const ageDays = (date: string, now: string) =>
  Math.round((Date.parse(now) - Date.parse(date)) / 86400000)
export const isLive = (p: Price, now: string) =>
  (!p.validTo || p.validTo >= now) && (!p.validFrom || p.validFrom <= now)

const clean = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
export function brandOk(item: Item, p: Pick<Price, 'brand' | 'product'>) {
  if (item.brandMode !== 'exact' || !item.brand.trim()) return true
  const b = ` ${clean(item.brand)} `
  return ` ${clean(p.brand)} `.includes(b) || ` ${clean(p.product)} `.includes(b)
}
export function packsFor(item: Item, p: Price): number | null {
  if (item.unit === 'pc') return Math.max(1, Math.ceil(item.qty - 1e-9))
  if (p.unit !== item.unit || !(p.packQty > 0)) return null
  return Math.max(1, Math.ceil(item.qty / p.packQty - 1e-9))
}

/** Latest observation of every product per shop, still valid and matching the brand rule. */
export function currentPrices(item: Item, prices: Price[], now: string): Price[] {
  const latest = new Map<string, Price>()
  for (const p of prices) {
    if (p.itemId !== item.id || !isLive(p, now) || !brandOk(item, p)) continue
    const key = `${p.shopId}|${clean(p.product)}|${p.packQty}|${p.type === 'app' ? 'app' : ''}`
    const old = latest.get(key)
    if (!old || p.date >= old.date) latest.set(key, p)
  }
  return [...latest.values()]
}

function cheapestByShop(item: Item, prices: Price[], now: string) {
  const out = new Map<string, { price: Price; packs: number; cost: number }>()
  for (const p of currentPrices(item, prices, now)) {
    const packs = packsFor(item, p)
    if (packs === null) continue
    const cost = packs * p.price
    const old = out.get(p.shopId)
    if (!old || cost < old.cost) out.set(p.shopId, { price: p, packs, cost })
  }
  return out
}

type Options = Map<string, { price: Price; packs: number; cost: number }>

function basket(shop: Shop, lines: Line[]): ShopBasket {
  const subtotal = lines.reduce((s, l) => s + l.cost, 0)
  const below = shop.online && lines.length > 0 && subtotal < shop.freeFrom
  const delivery = below ? shop.fee : 0
  const frozen = shop.online && lines.some(l => l.item.frozen) ? shop.frozenFee : 0
  return { shop, lines, subtotal, delivery, frozen, total: subtotal + delivery + frozen,
    missingForFree: below && shop.fee > 0 ? shop.freeFrom - subtotal : 0 }
}

function build(assign: Map<string, string>, items: Item[], options: Map<string, Options>, shops: Shop[], only: Set<string>): Plan {
  const baskets = shops
    .map(s => basket(s, items.filter(i => assign.get(i.id) === s.id).map(i => {
      const o = options.get(i.id)!.get(s.id)!
      return { item: i, ...o, onlyHere: only.has(i.id) }
    })))
    .filter(b => b.lines.length)
  return { baskets, total: baskets.reduce((s, b) => s + b.total, 0) }
}

/** Cheapest way to buy every item using only `set`, or null if an item is not sold there. */
function planFor(set: Shop[], items: Item[], options: Map<string, Options>, only: Set<string>): Plan | null {
  const assign = new Map<string, string>()
  for (const i of items) {
    let best: [string, number] | null = null
    for (const s of set) {
      const o = options.get(i.id)!.get(s.id)
      if (o && (!best || o.cost < best[1])) best = [s.id, o.cost]
    }
    if (!best) return null
    assign.set(i.id, best[0])
  }
  let plan = build(assign, items, options, set, only)
  // Moving items into an online basket can be cheaper than paying its delivery fee.
  for (const target of set.filter(s => s.online && s.fee > 0)) {
    const trial = new Map(assign)
    const movable = items
      .filter(i => trial.get(i.id) !== target.id && options.get(i.id)!.has(target.id))
      .sort((a, b) => extra(a) - extra(b))
    function extra(i: Item) {
      const o = options.get(i.id)!
      return (o.get(target.id)!.cost - o.get(assign.get(i.id)!)!.cost) / o.get(target.id)!.cost
    }
    let sub = items.filter(i => trial.get(i.id) === target.id)
      .reduce((s, i) => s + options.get(i.id)!.get(target.id)!.cost, 0)
    if (sub === 0 && set.length > 1) continue
    for (const i of movable) {
      if (sub >= target.freeFrom) break
      trial.set(i.id, target.id)
      sub += options.get(i.id)!.get(target.id)!.cost
      const p = build(trial, items, options, set, only)
      if (p.total < plan.total) { plan = p; trial.forEach((v, k) => assign.set(k, v)) }
    }
  }
  return plan
}

function* subsets<T>(arr: T[], k: number, start = 0, cur: T[] = []): Generator<T[]> {
  if (cur.length === k) { yield cur.slice(); return }
  for (let i = start; i < arr.length; i++) { cur.push(arr[i]); yield* subsets(arr, k, i + 1, cur); cur.pop() }
}

/**
 * Start with the fewest shops that sell everything we have a price for.
 * Each further shop must save MORE than `minSaving`, delivery included.
 */
export function planSection(items: Item[], shops: Shop[], prices: Price[], now: string, minSaving: number): SectionPlan {
  const options = new Map<string, Options>()
  for (const i of items) options.set(i.id, cheapestByShop(i, prices, now))
  const known = new Set(shops.map(s => s.id))
  for (const o of options.values()) for (const id of [...o.keys()]) if (!known.has(id)) o.delete(id)
  const priced = items.filter(i => options.get(i.id)!.size > 0)
  const unpriced = items.filter(i => options.get(i.id)!.size === 0)
  const empty: SectionPlan = { plan: { baskets: [], total: 0 }, unpriced, note: '' }
  if (!priced.length) return empty

  const only = new Set(priced.filter(i => options.get(i.id)!.size === 1).map(i => i.id))
  const useful = shops.filter(s => priced.some(i => options.get(i.id)!.has(s.id))).slice(0, 14)
  const maxK = Math.min(useful.length, 5)

  const bestByK: (Plan | null)[] = []
  let first = 0
  for (let k = 1; k <= useful.length; k++) {
    let best: Plan | null = null
    for (const set of subsets(useful, k)) {
      const p = planFor(set, priced, options, only)
      if (p && (!best || p.total < best.total)) best = p
    }
    bestByK[k] = best
    if (best && !first) first = k
    if (first && k >= Math.max(first, maxK)) break
  }
  if (!first) return empty

  const base = bestByK[first]!
  let chosen = base
  for (let k = first + 1; k < bestByK.length; k++) {
    const p = bestByK[k]
    if (!p) continue
    const added = p.baskets.length - chosen.baskets.length
    if (added > 0 && chosen.total - p.total > minSaving * added) chosen = p
    else if (added <= 0 && p.total < chosen.total) chosen = p
  }

  const euro = (c: number) => '€' + (c / 100).toFixed(2)
  let note = ''
  if (chosen.baskets.length > base.baskets.length) {
    const n = chosen.baskets.length - base.baskets.length
    note = `${n === 1 ? 'The extra shop saves' : `${n} extra shops save`} ${euro(base.total - chosen.total)}.`
  } else {
    const cheaper = bestByK.reduce((m, p) => (p && p.total < m ? p.total : m), chosen.total)
    if (cheaper < chosen.total)
      note = `Splitting further saves only ${euro(chosen.total - cheaper)} (your minimum: more than ${euro(minSaving)} per extra shop).`
  }
  return { plan: chosen, unpriced, note }
}
