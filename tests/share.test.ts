// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { decrypt, encrypt, inviteCode, merge, readInvite, sameState } from '../src/lib/sync'
import { fromText, toText } from '../src/lib/listText'
import { ESSENTIALS } from '../src/lib/essentials'
// @ts-ignore plain JS Worker
import worker from '../worker/worker.js'
import type { Item } from '../src/lib/types'

const item = (id: string, updatedAt: number, o: Partial<Item> = {}): Item =>
  ({ id, section: 'german', name: id, brand: '', brandMode: 'any', qty: 1, unit: 'pc', frozen: false, done: false, updatedAt, ...o })

describe('merging two phones', () => {
  const mine = { items: [item('milk', 5, { done: true }), item('eggs', 1)], deleted: {} }
  const theirs = { items: [item('milk', 3), item('bread', 4)], deleted: { eggs: 2 } }
  it('keeps the newest change and respects deletions, in either order', () => {
    const a = merge(mine, theirs)
    expect(a.items.map(i => i.id).sort()).toEqual(['bread', 'milk'])
    expect(a.items.find(i => i.id === 'milk')!.done).toBe(true)
    expect(sameState(a, merge(theirs, mine))).toBe(true)
  })
  it('brings an item back when it is added again after deletion', () => {
    expect(merge({ items: [item('eggs', 9)], deleted: {} }, theirs).items.map(i => i.id)).toContain('eggs')
  })
})

describe('invite and encryption', () => {
  const share = { u: 'https://kadai.x.workers.dev', i: 'a'.repeat(32), k: Buffer.alloc(32, 7).toString('base64url') }
  it('reads the code out of a whole message', () => {
    expect(readInvite(`Join my list\n\n${inviteCode(share)}\n`)).toEqual(share)
    expect(readInvite('hello')).toBeNull()
  })
  it('stores nothing readable and decrypts again', async () => {
    const body = await encrypt({ items: [item('milk', 1)], deleted: {} }, share.k)
    expect(body).not.toContain('milk')
    expect((await decrypt(body, share.k)).items[0].name).toBe('milk')
  })
  it('Worker: creating needs the password, afterwards the list id is enough', async () => {
    const store = new Map<string, string>()
    const env = { KADAI_KEY: 'pw', LISTS: { get: async (k: string) => store.get(k) ?? null, put: async (k: string, v: string) => { store.set(k, v) } } }
    const call = (method: string, headers: Record<string, string> = {}, id = share.i) =>
      worker.fetch(new Request(`https://w.dev/list/${id}`, { method, headers, body: method === 'PUT' ? 'x' : undefined }), env)
    expect((await call('GET')).status).toBe(404)
    expect((await call('PUT')).status).toBe(401)
    expect((await call('PUT', { 'x-relay-key': 'pw' })).status).toBe(200)
    expect((await call('PUT')).status).toBe(200)
    expect((await call('GET')).status).toBe(200)
    expect((await call('GET', { origin: 'https://evil.example' })).status).toBe(403)
  })
})

describe('list as text', () => {
  it('survives a round trip', () => {
    const text = toText([item('Milk', 1, { qty: 2, unit: 'l' }), item('Toor dal', 1, { section: 'indian', qty: 1, unit: 'kg', brand: 'TRS' }), item('Old', 1, { done: true })])
    expect(fromText(text, 'german')).toEqual([{ section: 'indian', name: 'Toor dal', qty: 1, unit: 'kg', brand: 'TRS' }, { section: 'german', name: 'Milk', qty: 2, unit: 'l' }])
    expect(fromText('1. Eggs\n• Bread', 'german').map(l => l.name)).toEqual(['Eggs', 'Bread'])
  })
  it('essentials have no duplicates', () => {
    for (const groups of Object.values(ESSENTIALS)) {
      const names = groups.flatMap(([, l]) => l.map(e => e[0]))
      expect(new Set(names).size).toBe(names.length)
    }
  })
})
