// Kadai price Worker. Paste this whole file into a Cloudflare Worker.
// Secrets / bindings:  KADAI_KEY (required password) · AI (Workers AI binding, optional)
//                      GROQ_KEY, MISTRAL_KEY, OPENROUTER_KEY (optional)
//                      LISTS (KV namespace binding, for the shared shopping list)
const ALLOWED_ORIGINS = ['https://jayabalanvinothkumar.github.io']
const UA = 'Kadai/1.0 (personal price list; +https://github.com/JayabalanVinothkumar/kadai-master)'
// The shops ask who is searching. They only accept this file with a "public" cache header,
// which GitHub Pages cannot send, so the Worker serves it.
const V = '2026-08-25'
const ref = (spec, schema) => [{ version: V, spec: `https://ucp.dev/${V}/specification/${spec}`, schema: `https://ucp.dev/${V}/${schema}` }]
const PROFILE = { ucp: {
  version: V,
  services: { 'dev.ucp.shopping': [{ ...ref('overview', 'services/shopping/mcp.openrpc.json')[0], transport: 'mcp' }] },
  capabilities: {
    'dev.ucp.shopping.catalog.search': ref('catalog/search', 'schemas/shopping/catalog_search.json'),
    'dev.ucp.shopping.catalog.lookup': ref('catalog/lookup', 'schemas/shopping/catalog_lookup.json'),
  },
  payment_handlers: {},
} }

const OFFERS = {
  penny: 'https://www.penny.de/angebote',
  kaufland: 'https://filiale.kaufland.de/angebote/uebersicht.html',
  aldi: 'https://www.aldi-nord.de/angebote.html',
}
// Shopify catalog search (read only)
const SHOPS = {
  jamoona: 'https://de-jamoona.myshopify.com/api/ucp/mcp',
  dookan: 'https://theremotelab-eu.myshopify.com/api/ucp/mcp',
  spicevillage: 'https://spice-village-eu.myshopify.com/api/ucp/mcp',
  'zora-online': 'https://a2166e-3.myshopify.com/api/ucp/mcp',
  anuhita: 'https://p1cxeg-j0.myshopify.com/api/ucp/mcp',
  indiansupermarkt: 'https://indiansupermarkt.myshopify.com/api/ucp/mcp',
  nammamarkt: 'https://namma-grocery.myshopify.com/api/ucp/mcp',
}
// WooCommerce public product list (read only)
const WOO = {
  littleindia: 'https://littleindia.de/wp-json/wc/store/v1/products',
}
const AI_BASE = {
  groq: ['https://api.groq.com/openai/v1', 'GROQ_KEY'],
  mistral: ['https://api.mistral.ai/v1', 'MISTRAL_KEY'],
  openrouter: ['https://openrouter.ai/api/v1', 'OPENROUTER_KEY'],
}
const pause = new Map() // source -> time until which we leave it alone after a "too many requests"

export default {
  async fetch(request, env) {
    const origin = request.headers.get('origin') || ''
    const cors = {
      'access-control-allow-origin': ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0],
      'access-control-allow-methods': 'GET,POST,PUT,OPTIONS',
      'access-control-allow-headers': 'content-type,authorization,x-relay-key',
      vary: 'origin',
    }
    const reply = (body, status = 200, type = 'application/json') =>
      new Response(typeof body === 'string' ? body : JSON.stringify(body), { status, headers: { ...cors, 'content-type': type } })

    const url = new URL(request.url)
    // public on purpose: contains no secrets and no user data
    if (url.pathname === '/ucp-agent.json')
      return new Response(JSON.stringify(PROFILE), { headers: { 'content-type': 'application/json', 'cache-control': 'public, max-age=3600', 'access-control-allow-origin': '*' } })
    if (request.method === 'OPTIONS') return new Response(null, { headers: cors })
    if (origin && !ALLOWED_ORIGINS.includes(origin)) return reply({ error: 'origin not allowed' }, 403)

    // Shared list. The content is encrypted on the phone. The long random id is what gives access,
    // so your partner needs no password; only creating a new list needs it.
    const list = url.pathname.match(/^\/list\/([a-f0-9]{32})$/)
    if (list) {
      if (!env.LISTS) return reply({ error: 'add the LISTS KV binding to this Worker' }, 501)
      const key = `list:${list[1]}`
      if (request.method === 'GET') {
        const value = await env.LISTS.get(key)
        return value ? reply(value) : reply({ error: 'not found' }, 404)
      }
      if (request.method === 'PUT') {
        const body = await request.text()
        if (body.length > 200000) return reply({ error: 'too large' }, 413)
        const allowed = (env.KADAI_KEY && request.headers.get('x-relay-key') === env.KADAI_KEY) || (await env.LISTS.get(key))
        if (!allowed) return reply({ error: 'wrong password' }, 401)
        await env.LISTS.put(key, body)
        return reply({ ok: true })
      }
      return reply({ error: 'not found' }, 404)
    }
    if (!env.KADAI_KEY) return reply({ error: 'Set the KADAI_KEY secret on this Worker' }, 500)
    if (request.headers.get('x-relay-key') !== env.KADAI_KEY) return reply({ error: 'wrong password' }, 401)

    const path = url.pathname
    try {
      if (path === '/ping') return reply({ ok: true })

      const offer = path.match(/^\/offers\/(\w+)$/)
      if (offer && Object.hasOwn(OFFERS, offer[1])) {
        const id = offer[1]
        if (pause.get(id) > Date.now()) return reply({ error: 'source asked us to wait' }, 429)
        const r = await fetch(OFFERS[id], { headers: { 'user-agent': UA, accept: 'text/html', 'accept-language': 'de-DE' }, cf: { cacheEverything: true, cacheTtlByStatus: { '200-299': 21600 } } })
        if (r.status === 429) pause.set(id, Date.now() + 600000)
        if (!r.ok) return reply({ error: 'source unavailable' }, r.status === 429 ? 429 : 502)
        return reply(await r.text(), 200, 'text/html; charset=utf-8')
      }

      if (path === '/search' && request.method === 'POST') {
        const { shop, q } = await request.json()
        if (!(Object.hasOwn(SHOPS, shop) || Object.hasOwn(WOO, shop)) || typeof q !== 'string' || !q.trim()) return reply({ error: 'bad request' }, 400)
        if (pause.get(shop) > Date.now()) return reply({ error: 'source asked us to wait' }, 429)
        const woo = Object.hasOwn(WOO, shop)
        const r = woo
          ? await fetch(`${WOO[shop]}?per_page=20&search=${encodeURIComponent(q.slice(0, 80))}`, { headers: { accept: 'application/json', 'user-agent': UA } })
          : await fetch(SHOPS[shop], {
          method: 'POST',
          headers: { 'content-type': 'application/json', accept: 'application/json', 'user-agent': UA },
          body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'search_catalog', arguments: {
            meta: { 'ucp-agent': { profile: `${url.origin}/ucp-agent.json` } },
            catalog: { query: q.slice(0, 80), context: { address_country: 'DE', currency: 'EUR' }, pagination: { limit: 10 } },
          } } }),
        })
        if (r.status === 429) pause.set(shop, Date.now() + 600000)
        if (!r.ok) return reply({ error: 'source unavailable' }, r.status === 429 ? 429 : 502)
        return reply(await r.text())
      }

      if (path === '/agree') { // one-time licence confirmation for the Llama vision model
        await env.AI.run('@cf/meta/llama-3.2-11b-vision-instruct', { prompt: 'agree' })
        return reply({ ok: true })
      }
      if (path === '/cfai' && request.method === 'POST') {
        if (!env.AI) return reply({ error: 'add the AI binding to this Worker' }, 400)
        const { model, prompt, image } = await request.json()
        const input = { messages: [{ role: 'user', content: prompt }], max_tokens: 3000 }
        if (image) input.image = image
        const out = await env.AI.run(model, input)
        return reply({ text: typeof out.response === 'string' ? out.response : JSON.stringify(out.response ?? out) })
      }
      const ai = path.match(/^\/v1\/(groq|mistral|openrouter)\/chat\/completions$/)
      if (ai && request.method === 'POST') {
        const [base, secret] = AI_BASE[ai[1]]
        const authorization = request.headers.get('authorization') || (env[secret] ? `Bearer ${env[secret]}` : '')
        if (!authorization) return reply({ error: `no key for ${ai[1]}` }, 401)
        const r = await fetch(`${base}/chat/completions`, { method: 'POST', headers: { authorization, 'content-type': 'application/json' }, body: await request.text() })
        return new Response(r.body, { status: r.status, headers: { ...cors, 'content-type': 'application/json' } })
      }
      return reply({ error: 'not found' }, 404)
    } catch (e) {
      const message = String(e?.message || e)
      return reply({ error: message }, /limit|429/i.test(message) ? 429 : /agree/i.test(message) ? 403 : 502)
    }
  },
}
