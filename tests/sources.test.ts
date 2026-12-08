// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { comingSaturday, parseAldi, parseKaufland, parsePenny, parseUcp, parseWoo } from '../src/lib/sources'
import { mentions, queryFor } from '../src/lib/synonyms'

const doc = (html: string) => new DOMParser().parseFromString(html, 'text/html')
const NOW = '2026-12-08'

describe('offer pages (structure as seen on 8 Dec 2026)', () => {
  it('Penny', () => {
    const r = parsePenny(doc(`<a class="offer-tile__link" href="/angebote/x"><span class="l-visually-hidden">FERRERO Rocher, Angebotspreis 2.79 €</span></a>
      <a class="offer-tile__link"><span class="l-visually-hidden">NATURGUT Bio-Clementinen, App-preis 1.59 € (Nur mit App)</span></a>`), NOW)
    expect(r.map(f => [f.product, f.price, f.type])).toEqual([['FERRERO Rocher', 279, 'offer'], ['NATURGUT Bio-Clementinen', 159, 'app']])
    expect(r[0].validTo).toBe('2026-12-12')
  })
  it('Kaufland with card price', () => {
    const r = parseKaufland(doc(`<div class="k-product-tile"><div class="k-product-tile__title">K-CLASSIC</div><div class="k-product-tile__subtitle">Speisezwiebeln</div>
      <div class="k-product-tile__unit-price">je 500-g-Packg.</div><div class="k-product-tile__pricetags-normal"><span class="k-price-tag__price">0.79 </span></div>
      <div class="k-product-tile__pricetags-loyalty"><span class="k-price-tag__price">0.69</span></div></div>`), NOW)
    expect(r).toMatchObject([{ price: 79, packQty: 0.5, unit: 'kg', type: 'offer' }, { price: 69, type: 'app' }])
    expect(mentions(r[0].product, 'vengayam')).toBe(true)
  })
  it('ALDI Nord marks offers that start later', () => {
    const tile = `<div class="product-tile"><p data-testid="brand-name">GUT</p><p data-testid="product-name">Tomaten</p>
      <span data-testid="tag-current-price-amount">1.11<sup>**</sup></span><span data-testid="tag-sales-unit">kg-Preis</span></div>`
    const r = parseAldi(doc(`<h2>Ab Mo. 7.12.</h2>${tile}<h2>Ab Do. 10.12.</h2>${tile}`), NOW)
    expect(r).toMatchObject([{ price: 111, validFrom: '2026-12-07', packQty: 1 }, { validFrom: '2026-12-10', validTo: '2026-12-12' }])
  })
})

describe('shop search and names', () => {
  it('reads a catalog reply', () => {
    const r = parseUcp('dookan', { result: { structuredContent: { products: [{ title: 'Fortune Toor Dal Plain / Pigeon Peas (1kg)', url: 'u',
      variants: [{ title: 'Default Title', price: { amount: 299, currency: 'EUR' }, list_price: { amount: 499 }, availability: { available: true } }] }] } } })
    expect(r[0]).toMatchObject({ price: 299, packQty: 1, unit: 'kg', type: 'offer' })
  })
  it('reports a broken reply instead of inventing a price', () => {
    expect(() => parseUcp('dookan', { error: { message: 'nope' } })).toThrow('nope')
  })
  it('translates item names', () => {
    expect(queryFor('thuvaram paruppu', 'indian')).toBe('toor dal')
    expect(queryFor('onion', 'german')).toBe('zwiebeln')
    expect(comingSaturday('2026-12-12')).toBe('2026-12-12')
  })
})

describe('Little India product list (shape seen on 8 Dec 2026)', () => {
  it('reads price, pack and stock', () => {
    const p = { name: 'AliBaba Toor Dal 1kg', permalink: 'https://littleindia.de/product/x/', on_sale: false, is_in_stock: true,
      prices: { price: '405', currency_code: 'EUR', currency_minor_unit: 2 } }
    expect(parseWoo('littleindia', [p, { ...p, prices: { ...p.prices, currency_code: 'PLN' } }])).toEqual([
      expect.objectContaining({ product: 'AliBaba Toor Dal 1kg', price: 405, packQty: 1, unit: 'kg', type: 'regular', available: true }),
    ])
  })
})
