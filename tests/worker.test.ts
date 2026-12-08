import { afterEach, describe, expect, it, vi } from 'vitest'
// @ts-ignore plain JS Worker
import worker from '../worker/worker.js'

const env = { KADAI_KEY: 'secret' }
const call = (path: string, init: RequestInit & { headers?: Record<string, string> } = {}, e: object = env) =>
  worker.fetch(new Request('https://kadai.example.workers.dev' + path, init), e)
const auth = { 'x-relay-key': 'secret', origin: 'https://jayabalanvinothkumar.github.io' }
afterEach(() => vi.unstubAllGlobals())

describe('price Worker', () => {
  it('serves the agent profile publicly with the cache header the shops require', async () => {
    const r = await call('/ucp-agent.json')
    expect(r.status).toBe(200)
    expect(r.headers.get('cache-control')).toBe('public, max-age=3600')
    expect((await r.json()).ucp.services['dev.ucp.shopping'][0]).toMatchObject({ transport: 'mcp', schema: 'https://ucp.dev/2026-08-25/services/shopping/mcp.openrpc.json' })
  })
  it('refuses a wrong password, a foreign origin and a missing secret', async () => {
    expect((await call('/ping')).status).toBe(401)
    expect((await call('/ping', { headers: { ...auth, origin: 'https://evil.example' } })).status).toBe(403)
    expect((await call('/ping', { headers: auth }, {})).status).toBe(500)
    expect((await call('/ping', { headers: auth })).status).toBe(200)
  })
  it('searches a known shop using its own profile address', async () => {
    const spy = vi.fn(async () => new Response('{"result":{}}'))
    vi.stubGlobal('fetch', spy)
    const r = await call('/search', { method: 'POST', headers: auth, body: JSON.stringify({ shop: 'dookan', q: 'toor dal' }) })
    expect(r.status).toBe(200)
    const [url, init] = spy.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toContain('theremotelab-eu.myshopify.com')
    expect(String(init.body)).toContain('https://kadai.example.workers.dev/ucp-agent.json')
    expect((await call('/search', { method: 'POST', headers: auth, body: JSON.stringify({ shop: 'constructor', q: 'x' }) })).status).toBe(400)
  })
})
