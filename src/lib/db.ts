import { VARIANTS } from './variants'
import Dexie, { type Table } from 'dexie'
import type { Item, Price, Section, Shop } from './types'
import { DEFAULT_SHOPS, MORE_SHOPS } from './shops'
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
    this.version(2).upgrade(async tx => {
      await tx.table('shops').bulkPut(MORE_SHOPS)
      await tx.table('settings').delete('checked') // look every price up again, now in more shops
    })
    this.on('populate', () => { this.shops.bulkAdd(DEFAULT_SHOPS) })
  }
}
export const db = new KadaiDB()
export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7)

// stamp every change, so two phones know which version is newer
db.items.hook('creating', (_key, item) => { item.updatedAt ??= Date.now() })
db.items.hook('updating', changes => ('updatedAt' in changes ? undefined : { updatedAt: Date.now() }))

export const onList = (i: Item) => i.onList !== false
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

/** Put an item on the list. A known item comes back with its brand and prices. */
export async function addItem(section: Section, name: string, extra: Partial<Item> = {}): Promise<string> {
  const clean = name.trim()
  const known = (await db.items.where('section').equals(section).toArray()).find(i => same(i.name, clean))
  if (known) {
    await db.items.update(known.id, { onList: true, done: false, ...extra })
    return known.id
  }
  // the same name gives the same id on both phones, so they merge
  let id = `${section}:${clean.toLowerCase().replace(/\s+/g, '-')}`
  if (await db.items.get(id)) id = uid()
  await db.items.add({ id, section, name: clean, brand: '', brandMode: 'any', qty: 1, unit: 'pc', frozen: false, done: false, onList: true, ...extra })
  return id
}
/** Switch one kind of a product on or off. "Any" (the base) and specific kinds exclude each other. */
export async function toggleKind(section: Section, base: string, name: string, defaults: Partial<Item>) {
  const items = await db.items.where('section').equals(section).toArray()
  const find = (n: string) => items.find(i => same(i.name, n))
  const active = (i?: Item) => !!i && onList(i) && !i.done
  if (active(find(name))) { await db.items.update(find(name)!.id, { onList: false }); return }
  const main = find(base)
  const others = same(name, base) ? (VARIANTS[base] ?? []).map(v => find(v.name)) : [main]
  for (const o of others) if (active(o)) await db.items.update(o!.id, { onList: false })
  // a new kind starts with the amount and star of the product itself
  await addItem(section, name, find(name) ? {} : { ...defaults, ...(main ? { qty: main.qty, unit: main.unit, fav: main.fav } : {}) })
}
export const getDeleted = async () => ((await db.settings.get('deletedItems'))?.value ?? {}) as Record<string, number>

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
  // the user's own choice replaces the app's guesses for this shop
  const guesses = (await db.prices.where('itemId').equals(p.itemId).toArray()).filter(o => o.auto && o.shopId === p.shopId)
  await db.prices.bulkDelete(guesses.map(o => o.id))
  await db.prices.put({ ...p, auto: false, id: same && !same.auto ? same.id : uid() })
  await db.matches.put({ key: matchKey(p.itemId, p.shopId, p.product), itemId: p.itemId, shopId: p.shopId, product: p.product })
}
export async function deleteItem(id: string) {
  await setSetting('deletedItems', { ...(await getDeleted()), [id]: Date.now() })
  await db.items.delete(id)
  await db.prices.where('itemId').equals(id).delete()
  await db.matches.where('itemId').equals(id).delete()
}
export const getRejected = async () => ((await db.settings.get('rejected'))?.value ?? []) as string[]

export async function removePrice(p: Price) {
  if (p.auto) await setSetting('rejected', [...new Set([...(await getRejected()), matchKey(p.itemId, p.shopId, p.product)])])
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
