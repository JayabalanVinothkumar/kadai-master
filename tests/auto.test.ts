import { describe, expect, it } from 'vitest'
import { isMatch } from '../src/lib/match'
import { pick } from '../src/lib/auto'
import { queryFor } from '../src/lib/synonyms'
import { family } from '../src/lib/variants'
import type { Item } from '../src/lib/types'

describe('automatic matching (titles seen in shops on 8 Dec 2026)', () => {
  it('takes real onions and leaves sausage and spring onions', () => {
    expect(isMatch('Dtsch./niederl. Zwiebeln, rot', 'Onions')).toBe(true)
    expect(isMatch('Zwiebeln rot', 'Onions')).toBe(true)
    expect(isMatch('MEINE METZGEREI Schinken-Zwiebelmettwurst XXL', 'Onions')).toBe(false)
    expect(isMatch('Ital. Lauchzwiebeln', 'Onions')).toBe(false)
  })
  it('takes dal, not snacks or flour made from it', () => {
    expect(isMatch('Fortune Toor Dal Plain / Pigeon Peas (1kg)', 'Toor dal')).toBe(true)
    expect(isMatch('Haldiram Toor Dal Namkeen Snack 200g', 'Toor dal')).toBe(false)
    expect(isMatch('TRS Rice Flour 1kg', 'Rice flour')).toBe(true)
    expect(isMatch('TRS Rice Flour 1kg', 'Basmati rice')).toBe(false)
    expect(queryFor('Rice flour', 'indian')).toBe('Rice flour')
  })
  it('knows German main words', () => {
    expect(isMatch('Deutsche Markenbutter', 'Butter')).toBe(true)
    expect(isMatch('Erdnussbutter', 'Butter')).toBe(false)
    expect(isMatch('Salatgurke', 'Cucumber')).toBe(true)
    expect(isMatch('Kölln Haferflocken', 'Oats')).toBe(true)
  })
  it('keeps the cheapest usable offers and skips card prices and rejected products', () => {
    const item: Item = { id: 'o', section: 'german', name: 'Onions', brand: '', brandMode: 'any', qty: 2, unit: 'kg', frozen: false, done: false }
    const f = (product: string, price: number, o = {}) => ({ shopId: 'aldi', product, brand: '', price, type: 'offer' as const, packQty: 1, unit: 'kg' as const, ...o })
    const r = pick(item, 'aldi', [f('Zwiebeln rot', 99), f('Zwiebeln gelb', 79, { type: 'app' }), f('Speisezwiebeln', 149), f('Gemüsezwiebeln', 50)],
      'offers', new Set(['o|aldi|gemüsezwiebeln']))
    expect(r.map(p => [p.product, p.price, p.auto])).toEqual([['Zwiebeln rot', 99, true], ['Speisezwiebeln', 149, true]])
  })
})

describe('kinds of a product', () => {
  it('each onion kind takes only its own', () => {
    expect(isMatch('Dtsch./niederl. Zwiebeln, rot', 'Red onions')).toBe(true)
    expect(isMatch('Dtsch./niederl. Zwiebeln, rot', 'Yellow onions')).toBe(false)
    expect(isMatch('Speisezwiebeln', 'Yellow onions')).toBe(true)
    expect(isMatch('Speisezwiebeln', 'Red onions')).toBe(false)
    expect(isMatch('Gemüsezwiebeln', 'Big onions')).toBe(true)
    expect(isMatch('Ital. Lauchzwiebeln', 'Spring onions')).toBe(true)
    expect(isMatch('Zwiebeln rot', 'Onions')).toBe(true)
  })
  it('works for other products too', () => {
    expect(isMatch('Süßkartoffeln', 'Potatoes')).toBe(false)
    expect(isMatch('Süßkartoffeln', 'Sweet potatoes')).toBe(true)
    expect(isMatch('Cherry-Rispentomaten', 'Cherry tomatoes')).toBe(true)
    expect(isMatch('Frische Vollmilch 3,5 % Fett', 'Full fat milk')).toBe(true)
    expect(isMatch('Fettarme Milch 1,5 %', 'Full fat milk')).toBe(false)
    expect(isMatch('Bio Eier', 'Organic eggs')).toBe(true)
    expect(isMatch('TRS Cumin Seeds 100g', 'Cumin')).toBe(true)
  })
  it('knows the family from a typed name', () => {
    expect(family('red onion')?.base).toBe('Onions')
    expect(family('Onions')?.kind).toBeUndefined()
    expect(family('Rice flour')).toBeUndefined()
    expect(queryFor('Red onions', 'german')).toBe('rot zwiebeln')
  })
})
