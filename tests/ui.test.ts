import { existsSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { nextQty, stepOf, amountText } from '../src/lib/amount'
import { ESSENTIALS } from '../src/lib/essentials'
import { iconFor } from '../src/lib/icons'
import { VARIANTS } from '../src/lib/variants'

describe('pictures', () => {
  const names = [...Object.values(ESSENTIALS).flatMap(s => s.flatMap(([, l]) => l.map(e => e[0]))), ...Object.values(VARIANTS).flat().map(v => v.name)]
  it('every product and kind has its own picture, and the file exists', () => {
    expect(names.filter(n => iconFor(n) === 'bag')).toEqual([])
    expect(names.filter(n => !existsSync(`public/icons/${iconFor(n)}.webp`))).toEqual([])
  })
  it('picks the specific one', () => {
    const want = { 'Red onions': 'onion_red', 'Small onion': 'shallot', 'Coconut': 'coconut', 'Basmati rice': 'rice_basmati', 'Idli rice': 'rice_idli', 'Rice flour': 'rice_flour', 'Vengayam': 'onion',
      'Peppers': 'pepper_red', 'Black pepper': 'pepper_black', 'Pepper appalam': 'appalam', 'Garlic pickle': 'pickle', 'Hand soap': 'hand_soap', 'Dish soap': 'dish_soap', 'Colour detergent': 'detergent_color', 'Sweet potatoes': 'sweet_potato', 'Chicken': 'bag' }
    expect(Object.fromEntries(Object.keys(want).map(n => [n, iconFor(n)]))).toEqual(want)
  })
})
describe('plus and minus', () => {
  it('uses sensible steps', () => {
    expect([stepOf('kg', 5), stepOf('kg', 2), stepOf('kg', 0.1), stepOf('pc', 1)]).toEqual([5, 1, 0.1, 1])
    expect(nextQty(0.2, 0.1, 1)).toBe(0.3)
    expect(nextQty(1, 1, -1)).toBe(0)
    expect(amountText(0.3, 'kg')).toBe('300 g')
  })
})
