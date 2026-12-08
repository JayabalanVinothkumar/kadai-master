import { describe, expect, it } from 'vitest'
import { planSection, DEFAULT_MIN_SAVING, brandOk, currentPrices } from '../src/lib/planner'
import { parsePack, toCents } from '../src/lib/units'
import type { Item, Price, Shop } from '../src/lib/types'

const NOW = '2026-12-08'
const shop = (id: string, o: Partial<Shop> = {}): Shop => ({ id, name: id, section: 'indian', online: false, fee: 0, freeFrom: 0, frozenFee: 0, auto: 'none', ...o })
const item = (id: string, o: Partial<Item> = {}): Item => ({ id, section: 'indian', name: id, brand: '', brandMode: 'any', qty: 1, unit: 'pc', frozen: false, done: false, ...o })
let n = 0
const price = (itemId: string, shopId: string, cents: number, o: Partial<Price> = {}): Price =>
  ({ id: 'p' + n++, itemId, shopId, product: itemId, brand: '', packQty: 1, unit: 'pc', price: cents, type: 'regular', source: 'manual', date: NOW, ...o })

// one shop costs 20.00; splitting saves exactly `saving` cents
const split = (saving: number, min = DEFAULT_MIN_SAVING) => planSection(
  [item('a'), item('b')], [shop('A'), shop('B')],
  [price('a', 'A', 1000), price('b', 'A', 1000), price('a', 'B', 1500), price('b', 'B', 1000 - saving)], NOW, min)

describe('split rule', () => {
  it('stays at one shop for savings up to and including the minimum', () => {
    expect(split(299).plan.baskets).toHaveLength(1)
    expect(split(300).plan.baskets).toHaveLength(1)
    expect(split(300).note).toContain('€3.00')
  })
  it('suggests a second shop above the minimum', () => {
    expect(split(301).plan.baskets).toHaveLength(2)
    expect(split(301).plan.total).toBe(1699)
  })
  it('follows a changed minimum', () => {
    expect(split(400, 500).plan.baskets).toHaveLength(1)
    expect(split(400, 0).plan.baskets).toHaveLength(2)
  })
  it('allows a second shop when an item is sold only there', () => {
    const r = planSection([item('a'), item('b')], [shop('A'), shop('B')], [price('a', 'A', 100), price('b', 'B', 100)], NOW, 300)
    expect(r.plan.baskets).toHaveLength(2)
    expect(r.plan.baskets[0].lines[0].onlyHere).toBe(true)
  })
  it('never counts unpriced items as zero', () => {
    const r = planSection([item('a'), item('x')], [shop('A')], [price('a', 'A', 100)], NOW, 300)
    expect(r.unpriced.map(i => i.id)).toEqual(['x'])
  })
})

describe('delivery', () => {
  const online = shop('J', { online: true, fee: 499, freeFrom: 3900, frozenFee: 399 })
  const one = (cents: number, o: Partial<Item> = {}) =>
    planSection([item('a', o)], [online], [price('a', 'J', cents)], NOW, 300).plan.baskets[0]
  it('adds the fee below the threshold and says how much is missing', () => {
    expect(one(3580)).toMatchObject({ delivery: 499, missingForFree: 320, total: 4079 })
  })
  it('is free from the threshold', () => { expect(one(3900)).toMatchObject({ delivery: 0, total: 3900 }) })
  it('adds the frozen pack as its own line, not counted towards free delivery', () => {
    expect(one(3600, { frozen: true })).toMatchObject({ delivery: 499, frozen: 399, total: 4498 })
  })
  it('moves an item online when that earns free delivery', () => {
    const r = planSection([item('a'), item('b')], [online, shop('W')],
      [price('a', 'J', 3600), price('b', 'J', 350), price('b', 'W', 300), price('a', 'W', 5000)], NOW, 0)
    expect(r.plan.total).toBe(3950)
  })
})

describe('brands, dates and packs', () => {
  const it1 = item('dal', { unit: 'kg', qty: 2, brand: 'TRS', brandMode: 'exact' })
  const ps = [price('dal', 'A', 549, { product: 'TRS Toor Dal 1kg', unit: 'kg' }), price('dal', 'A', 499, { product: 'AR Toor Dal 2kg', unit: 'kg', packQty: 2 })]
  it('exact brand and any brand give different results', () => {
    expect(planSection([it1], [shop('A')], ps, NOW, 300).plan.total).toBe(1098)
    expect(planSection([{ ...it1, brandMode: 'any' }], [shop('A')], ps, NOW, 300).plan.total).toBe(499)
    expect(brandOk(it1, { brand: '', product: 'TRSX dal' })).toBe(false)
  })
  it('drops expired and not-yet-valid offers', () => {
    const old = [price('a', 'A', 1, { validTo: '2026-12-05' }), price('a', 'A', 2, { product: 'z', validFrom: '2026-12-10' })]
    expect(currentPrices(item('a'), old, NOW)).toHaveLength(0)
  })
  it('reads pack sizes from real shop labels', () => {
    expect(parsePack('Fortune Toor Dal Plain / Pigeon Peas (1kg)')).toEqual({ qty: 1, unit: 'kg' })
    expect(parsePack('TRS Toor Dal 500gm')).toEqual({ qty: 0.5, unit: 'kg' })
    expect(parsePack('je 6 St. = 400 - 420-g-Packg.')).toEqual({ qty: 0.4, unit: 'kg' })
    expect(parsePack('1,5-kg-Beutel')).toEqual({ qty: 1.5, unit: 'kg' })
    expect(parsePack('kg-Preis')).toEqual({ qty: 1, unit: 'kg' })
    expect(parsePack('3er-Schale')).toEqual({ qty: 3, unit: 'pc' })
    expect(toCents('3,5')).toBe(350)
    expect(toCents('abc')).toBeNull()
  })
})
