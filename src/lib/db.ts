import Dexie, { type Table } from 'dexie'
import type { Item, Price, Shop } from './types'
import { DEFAULT_SHOPS } from './shops'
import { DEFAULT_MIN_SAVING } from './planner'

export interface Setting { key: string; value: unknown }
export interface Match { key: string; itemId: string; shopId: string; product: string }

class KadaiDB extends Dexie {
  shops!: Table<Shop, string>
  items!: Table<Item, string>
  prices!: Table<Price, string>
  matches!: Table<Match, string>
  settings!: Table<Setting, string>
  constructor() {
    // github.io apps share one origin, so the name must be unique
    super('kadai-grocery-berlin')
    this.version(1).stores({ shops: 'id,section', items: 'id,section', prices: 'id,itemId,shopId', matches: 'key,itemId', settings: 'key' })
    this.on('populate', () => { this.shops.bulkAdd(DEFAULT_SHOPS) })
  }
}
export const db = new KadaiDB()
export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7)

export const getMinSaving = async () => {
  const v = (await db.settings.get('minSaving'))?.value
  return typeof v === 'number' ? v : DEFAULT_MIN_SAVING
}
export const setSetting = (key: string, value: unknown) => db.settings.put({ key, value })

export const matchKey = (itemId: string, shopId: string, product: string) =>
  `${itemId}|${shopId}|${product.toLowerCase().trim()}`

/** Save a price the user has approved. The same product on the same day is replaced. */
export async function savePrice(p: Omit<Price, 'id'>) {
  const same = (await db.prices.where('itemId').equals(p.itemId).toArray()).find(o =>
    o.shopId === p.shopId && o.date === p.date && o.type === p.type && o.packQty === p.packQty &&
    o.product.toLowerCase() === p.product.toLowerCase())
  await db.prices.put({ ...p, id: same?.id ?? uid() })
  await db.matches.put({ key: matchKey(p.itemId, p.shopId, p.product), itemId: p.itemId, shopId: p.shopId, product: p.product })
}
export async function deleteItem(id: string) {
  await db.items.delete(id)
  await db.prices.where('itemId').equals(id).delete()
  await db.matches.where('itemId').equals(id).delete()
}
export async function removePrice(p: Price) {
  const all = await db.prices.where('itemId').equals(p.itemId).toArray()
  const ids = all.filter(o => o.shopId === p.shopId && o.product === p.product && o.packQty === p.packQty).map(o => o.id)
  await db.prices.bulkDelete(ids)
  await db.matches.delete(matchKey(p.itemId, p.shopId, p.product))
}

// Backups never contain API keys: keys live in localStorage, not in this database.
export async function exportJson() {
  return JSON.stringify({ app: 'kadai', version: 1, exported: new Date().toISOString(),
    shops: await db.shops.toArray(), items: await db.items.toArray(), prices: await db.prices.toArray(),
    matches: await db.matches.toArray(), settings: await db.settings.toArray() }, null, 1)
}
export async function importJson(text: string) {
  const d = JSON.parse(text)
  if (d?.app !== 'kadai' || !Array.isArray(d.items) || !Array.isArray(d.shops)) throw new Error('This is not a Kadai backup file.')
  await db.transaction('rw', [db.shops, db.items, db.prices, db.matches, db.settings], async () => {
    for (const t of [db.shops, db.items, db.prices, db.matches, db.settings]) {
      await (t as Table).clear()
      await (t as Table).bulkPut(d[t.name] ?? [])
    }
  })
}
