// Live shared list between two phones through the user's Worker. End-to-end encrypted.
import { db, getDeleted, setSetting } from './db'
import { workerKey, workerUrl } from './prices'
import type { Item } from './types'

export interface ListState { items: Item[]; deleted: Record<string, number> }
export interface Share { u: string; i: string; k: string }

const canon = (v: unknown): string =>
  JSON.stringify(v, (_k, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))) : x))
export const sameState = (a: ListState, b: ListState) => {
  const norm = (s: ListState) => canon({ deleted: s.deleted, items: [...s.items].sort((x, y) => (x.id < y.id ? -1 : 1)) })
  return norm(a) === norm(b)
}

/** Newest change wins, item by item. Same result whichever phone does the merge. */
export function merge(a: ListState, b: ListState): ListState {
  const deleted = { ...a.deleted }
  for (const [id, at] of Object.entries(b.deleted)) deleted[id] = Math.max(at, deleted[id] ?? 0)
  const items = new Map<string, Item>()
  for (const item of [...a.items, ...b.items]) {
    const old = items.get(item.id)
    const newer = !old || (item.updatedAt ?? 0) > (old.updatedAt ?? 0) || ((item.updatedAt ?? 0) === (old.updatedAt ?? 0) && canon(item) > canon(old))
    if (newer) items.set(item.id, item)
  }
  return { items: [...items.values()].filter(i => !(deleted[i.id] >= (i.updatedAt ?? 0))), deleted }
}

const b64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
const unb64 = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0))
const aes = (k: string) => crypto.subtle.importKey('raw', unb64(k), 'AES-GCM', false, ['encrypt', 'decrypt'])

export async function encrypt(state: ListState, k: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await aes(k), new TextEncoder().encode(JSON.stringify(state)))
  let bin = ''
  for (const byte of new Uint8Array(data)) bin += String.fromCharCode(byte)
  return JSON.stringify({ iv: b64(iv), data: btoa(bin) })
}
export async function decrypt(body: string, k: string): Promise<ListState> {
  const { iv, data } = JSON.parse(body)
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(iv) }, await aes(k), unb64(data))
  const state = JSON.parse(new TextDecoder().decode(plain))
  const items = (state.items ?? []).filter((i: Item) => i && typeof i.id === 'string' && typeof i.name === 'string' && (i.section === 'indian' || i.section === 'german'))
  return { items, deleted: state.deleted ?? {} }
}

export const inviteCode = (s: Share) => 'KADAI1.' + b64(new TextEncoder().encode(JSON.stringify(s)))
export function readInvite(text: string): Share | null {
  const m = text.match(/KADAI1\.([A-Za-z0-9_-]+)/)
  if (!m) return null
  try {
    const s = JSON.parse(new TextDecoder().decode(unb64(m[1])))
    return /^https:\/\//.test(s.u) && /^[a-f0-9]{32}$/.test(s.i) && typeof s.k === 'string' ? s : null
  } catch { return null }
}
export const getShare = (): Share | null => { try { return JSON.parse(localStorage.getItem('kadai.share') ?? 'null') } catch { return null } }
export const leaveShare = () => { localStorage.removeItem('kadai.share'); report('') }

let status = ''
const listeners = new Set<(s: string) => void>()
const report = (s: string) => { status = s; listeners.forEach(f => f(s)) }
export const onStatus = (f: (s: string) => void) => { f(status); listeners.add(f); return () => { listeners.delete(f) } }

const localState = async (): Promise<ListState> => ({ items: await db.items.toArray(), deleted: await getDeleted() })

async function apply(state: ListState) {
  await db.transaction('rw', [db.items, db.prices, db.matches, db.settings], async () => {
    const current = await getDeleted()
    for (const [id, at] of Object.entries(state.deleted)) {
      const item = await db.items.get(id)
      if (item && at >= (item.updatedAt ?? 0)) {
        await db.items.delete(id)
        await db.prices.where('itemId').equals(id).delete()
        await db.matches.where('itemId').equals(id).delete()
      }
      current[id] = Math.max(at, current[id] ?? 0)
    }
    await setSetting('deletedItems', current)
    for (const item of state.items) {
      const mine = await db.items.get(item.id)
      // never overwrite a change made here while we were talking to the server
      if (!mine ? !(current[item.id] >= (item.updatedAt ?? 0)) : (item.updatedAt ?? 0) > (mine.updatedAt ?? 0))
        await db.items.put({ ...item, updatedAt: item.updatedAt ?? 0 })
    }
  })
}

async function call(share: Share, init: RequestInit = {}) {
  const ctl = new AbortController()
  const timer = setTimeout(() => ctl.abort(), 15000)
  try { return await fetch(`${share.u}/list/${share.i}`, { ...init, signal: ctl.signal, cache: 'no-store' }) }
  finally { clearTimeout(timer) }
}
const problem = (code: number) => new Error(code === 501 ? 'The Worker is missing the LISTS storage (see setup notes).' : code === 401 ? 'The Worker password is wrong.' : `Sharing server error (${code}).`)

async function once(share: Share) {
  const r = await call(share)
  if (r.status === 404) throw new Error('Shared list not found yet. Try again in a minute.')
  if (!r.ok) throw problem(r.status)
  const remote = await decrypt(await r.text(), share.k)
  await apply(merge(await localState(), remote))
  const mine = merge(await localState(), remote)
  if (!sameState(mine, remote)) {
    const put = await call(share, { method: 'PUT', body: await encrypt(mine, share.k) })
    if (!put.ok) throw problem(put.status)
  }
}

let running: Promise<void> | null = null
export function syncNow(): Promise<void> {
  const share = getShare()
  if (!share) return Promise.resolve()
  running ??= once(share)
    .then(() => report(`Synced ${new Date().toTimeString().slice(0, 5)}`))
    .catch(e => report(e instanceof TypeError || e?.name === 'AbortError' ? 'Offline, will sync later' : e.message))
    .finally(() => { running = null })
  return running
}

export async function createShare(): Promise<Share> {
  if (!workerUrl()) throw new Error('Set up your Worker in Settings first.')
  const share: Share = { u: workerUrl(), i: [...crypto.getRandomValues(new Uint8Array(16))].map(x => x.toString(16).padStart(2, '0')).join(''), k: b64(crypto.getRandomValues(new Uint8Array(32))) }
  const r = await call(share, { method: 'PUT', headers: { 'x-relay-key': workerKey() }, body: await encrypt(await localState(), share.k) })
  if (!r.ok) throw problem(r.status)
  localStorage.setItem('kadai.share', JSON.stringify(share))
  report('Shared')
  return share
}
export async function joinShare(text: string) {
  const share = readInvite(text)
  if (!share) throw new Error('No invite code found in that text.')
  localStorage.setItem('kadai.share', JSON.stringify(share))
  await syncNow()
}
