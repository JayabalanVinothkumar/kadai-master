// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { fromAI, parseEbon } from '../src/lib/receipt'
import { importKeys, loadAi, parseAIJson } from '../src/lib/ai'

describe('eBon text', () => {
  it('reads items, quantities and weighed goods, and skips deposit and totals', () => {
    const r = parseEbon(`REWE Markt GmbH
EUR
BIO MILCH 1L 1,29 B
JOGHURT 1,38 B
2 Stk x 0,69
BANANEN 1,02 B
0,512 kg x 1,99 EUR/kg
PFAND 0,25 EURO 0,25 A
SUMME EUR 3,94
Datum: 05.12.2026`)
    expect(r.shop).toBe('REWE')
    expect(r.date).toBe('2026-12-05')
    expect(r.lines.map(l => [l.product, l.price, l.unit])).toEqual([['BIO MILCH 1L', 129, 'l'], ['JOGHURT', 69, undefined], ['BANANEN', 199, 'kg']])
  })
})
describe('AI replies and keys', () => {
  it('drops lines without a readable price', () => {
    const r = fromAI(parseAIJson('<think>x</think>```json\n{"shop":"Zora","items":[{"item":"Toor Dal","pack_size":"2kg","price":"7,99"},{"item":"x","price":""},]}\n```'), 'test')
    expect(r.lines).toMatchObject([{ price: 799, packQty: 2, unit: 'kg' }])
  })
  it('imports a FuelTrack style keys file', () => {
    const { config, count } = importKeys('# keys\ngemini_key = AIzaTEST\nclaude_key = paste-here\norder = groq, gemini\nrelay_url = https://x.workers.dev', loadAi())
    expect(count).toBe(1)
    expect(config.keys).toEqual({ geminiKey: 'AIzaTEST' })
    expect(config.chain.filter(c => c.on).map(c => c.id)).toEqual(['groq', 'gemini'])
  })
})
