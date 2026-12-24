// The + and − buttons: sensible steps, and what an item starts with.
import { addItem, db, onList } from './db'
import { ESSENTIALS, type Essential } from './essentials'
import { family } from './variants'
import type { Item, Section, Unit } from './types'

export function defaultFor(section: Section, name: string): { qty: number; unit: Unit } | undefined {
  const base = family(name)?.base ?? name
  const entry = ESSENTIALS[section].flatMap(([, l]) => l).find((e: Essential) => e[0].toLowerCase() === base.toLowerCase())
  return entry && { qty: entry[1], unit: entry[2] }
}
/** 100 g of spice, 1 kg of onions, a 5 kg sack of rice */
export function stepOf(unit: Unit, start: number): number {
  if (unit === 'pc') return 1
  return start >= 5 || start <= 1 ? start : 1
}
const tidy = (n: number) => Math.round(n * 1000) / 1000
/** The next amount; 0 means "take it off the list". */
export function nextQty(qty: number, step: number, dir: 1 | -1): number {
  const n = tidy(qty + dir * step)
  return n > 0 ? n : 0
}
export const isActive = (i?: Item): i is Item => !!i && onList(i) && !i.done

export async function bump(section: Section, name: string, dir: 1 | -1): Promise<void> {
  const item = (await db.items.where('section').equals(section).toArray()).find(i => i.name.toLowerCase() === name.toLowerCase())
  const start = defaultFor(section, name)
  if (!isActive(item)) { if (dir > 0) await addItem(section, name, item ? {} : start ?? {}); return }
  const same = start && start.unit === item.unit ? start.qty : item.unit === 'pc' ? 1 : Math.min(item.qty, 1)
  const qty = nextQty(item.qty, stepOf(item.unit, same), dir)
  // off the list: the next + starts with the usual amount again
  await db.items.update(item.id, qty ? { qty } : { onList: false, qty: same })
}
export const amountText = (qty: number, unit: Unit) =>
  unit === 'pc' ? `${qty}` : qty < 1 ? `${Math.round(qty * 1000)} ${unit === 'kg' ? 'g' : 'ml'}` : `${qty} ${unit}`
