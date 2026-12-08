// Multi-key AI chain for reading price photos. Keys stay in localStorage on this phone.
import { workerKey, workerUrl } from './prices'

export type ProviderId = 'groq' | 'mistral' | 'cloudflare' | 'geminiLite' | 'openrouter' | 'gemini' | 'claude'
interface Provider {
  label: string; kind: 'openai' | 'gemini' | 'claude' | 'cfai'; keyField: string | null
  model: string; relay?: string; base?: string; strImg?: boolean; get: string
}
export const PROVIDERS: Record<ProviderId, Provider> = {
  groq: { label: 'Groq', kind: 'openai', keyField: 'groqKey', model: 'qwen/qwen3.6-27b', relay: 'groq', get: 'console.groq.com → API Keys (free)' },
  mistral: { label: 'Mistral', kind: 'openai', keyField: 'mistralKey', model: 'mistral-small-latest', relay: 'mistral', strImg: true, get: 'console.mistral.ai → API keys (free plan)' },
  cloudflare: { label: 'Cloudflare AI', kind: 'cfai', keyField: null, model: '@cf/meta/llama-3.2-11b-vision-instruct', get: 'Uses the AI binding of your Worker, no key' },
  geminiLite: { label: 'Gemini Flash-Lite', kind: 'gemini', keyField: 'geminiKey', model: 'gemini-flash-lite-latest', get: 'aistudio.google.com → Get API key' },
  openrouter: { label: 'OpenRouter', kind: 'openai', keyField: 'openrouterKey', model: 'openrouter/free', base: 'https://openrouter.ai/api/v1', get: 'openrouter.ai → Keys' },
  gemini: { label: 'Gemini Flash', kind: 'gemini', keyField: 'geminiKey', model: 'gemini-flash-latest', get: 'Same key as Flash-Lite' },
  claude: { label: 'Claude', kind: 'claude', keyField: 'claudeKey', model: 'claude-sonnet-5-5', get: 'platform.claude.com → API keys (paid)' },
}
export const IDS = Object.keys(PROVIDERS) as ProviderId[]

export interface AiConfig { chain: { id: ProviderId; on: boolean }[]; keys: Record<string, string>; models: Partial<Record<ProviderId, string>> }
export function loadAi(): AiConfig {
  let c: Partial<AiConfig> = {}
  try { c = JSON.parse(localStorage.getItem('kadai.ai') ?? '{}') } catch { /* start fresh */ }
  const chain = (c.chain ?? []).filter(x => PROVIDERS[x.id])
  for (const id of IDS) if (!chain.some(x => x.id === id)) chain.push({ id, on: true })
  return { chain, keys: c.keys ?? {}, models: c.models ?? {} }
}
export const saveAi = (c: AiConfig) => localStorage.setItem('kadai.ai', JSON.stringify(c))

export function ready(id: ProviderId, c: AiConfig): boolean {
  const p = PROVIDERS[id]
  const relayOk = !!workerUrl()
  if (p.kind === 'cfai') return relayOk
  if (p.relay) return relayOk // key may be typed here or stored as a Worker secret
  return !!c.keys[p.keyField!]
}
export const hasAnyAi = () => { const c = loadAi(); return c.chain.some(x => x.on && ready(x.id, c)) }

const ALIASES: Record<string, ProviderId> = { groq: 'groq', mistral: 'mistral', cloudflare: 'cloudflare', cf: 'cloudflare', gemini_lite: 'geminiLite', geminilite: 'geminiLite', flashlite: 'geminiLite', openrouter: 'openrouter', gemini: 'gemini', gemini_flash: 'gemini', claude: 'claude', anthropic: 'claude' }
const prefixField = (k: string) => (k.startsWith('AIza') ? 'geminiKey' : k.startsWith('sk-ant') ? 'claudeKey' : k.startsWith('sk-or-') ? 'openrouterKey' : k.startsWith('gsk_') ? 'groqKey' : null)

/** Reads a keys file in the FuelTrack format. The relay settings of FuelTrack are ignored on purpose. */
export function importKeys(text: string, c: AiConfig): { config: AiConfig; count: number } {
  const pairs: [string, string][] = []
  try { pairs.push(...Object.entries(JSON.parse(text)).map(([k, v]) => [k, String(v)] as [string, string])) }
  catch {
    for (const line of text.split(/\r?\n/)) {
      const m = line.replace(/^\s*#.*$/, '').match(/^\s*([\w.-]+)\s*[=:]\s*(.+?)\s*$/)
      if (m) pairs.push([m[1], m[2].replace(/^["']|["']$/g, '')])
    }
  }
  const next: AiConfig = { chain: c.chain.map(x => ({ ...x })), keys: { ...c.keys }, models: { ...c.models } }
  const keyNames: Record<string, string> = { gemini_key: 'geminiKey', claude_key: 'claudeKey', anthropic_key: 'claudeKey', claude_apikey: 'claudeKey', openrouter_key: 'openrouterKey', groq_key: 'groqKey', mistral_key: 'mistralKey' }
  const modelNames: Record<string, ProviderId> = { gemini_model: 'gemini', gemini_lite_model: 'geminiLite', claude_model: 'claude', openrouter_model: 'openrouter', groq_model: 'groq', mistral_model: 'mistral', cloudflare_model: 'cloudflare' }
  let count = 0
  for (const [rawName, rawValue] of pairs) {
    const name = rawName.toLowerCase(), value = rawValue.trim()
    if (!value || /^paste|^your|^x+$|placeholder|^https:\/\/your/i.test(value)) continue
    if (keyNames[name]) {
      const key = value.replace(/\s+/g, '')
      next.keys[prefixField(key) ?? keyNames[name]] = key; count++
    } else if (modelNames[name]) next.models[modelNames[name]] = value
    else if (name === 'order') {
      const ids = value.split(',').map(s => ALIASES[s.trim().toLowerCase()]).filter(Boolean)
      if (ids.length) next.chain = [...new Set(ids)].map(id => ({ id, on: true })).concat(IDS.filter(id => !ids.includes(id)).map(id => ({ id, on: false })))
    }
  }
  return { config: next, count }
}

class AiError extends Error { constructor(message: string, public status?: number, public parse = false) { super(message) } }

export function parseAIJson(raw: string): any {
  let t = raw.replace(/<think>[\s\S]*?<\/think>/g, '').replace(/```(json)?/gi, '')
  const a = t.indexOf('{'), b = t.lastIndexOf('}')
  if (a < 0 || b <= a) throw new AiError('unreadable reply', undefined, true)
  t = t.slice(a, b + 1)
  try { return JSON.parse(t) }
  catch {
    try { return JSON.parse(t.replace(/,\s*([}\]])/g, '$1').replace(/[“”]/g, '"')) }
    catch { throw new AiError('unreadable reply', undefined, true) }
  }
}

async function post(url: string, headers: Record<string, string>, body: unknown): Promise<any> {
  const ctl = new AbortController()
  const timer = setTimeout(() => ctl.abort(), 25000)
  try {
    const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body), signal: ctl.signal })
    if (!r.ok) throw new AiError((await r.text()).slice(0, 200), r.status)
    return await r.json()
  } finally { clearTimeout(timer) }
}

/** One request to one provider. `image` is a JPEG data URL, or null for a text prompt. */
export async function callProvider(id: ProviderId, c: AiConfig, prompt: string, image: string | null): Promise<string> {
  const p = PROVIDERS[id]
  const model = c.models[id] || p.model
  const key = p.keyField ? c.keys[p.keyField] ?? '' : ''
  const b64 = image?.split(',')[1]
  if (p.kind === 'gemini') {
    const j = await post(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, { 'x-goog-api-key': key }, {
      contents: [{ role: 'user', parts: [...(b64 ? [{ inline_data: { mime_type: 'image/jpeg', data: b64 } }] : []), { text: prompt }] }],
      generationConfig: { responseMimeType: 'application/json' },
    })
    return (j.candidates?.[0]?.content?.parts ?? []).filter((x: any) => !x.thought).map((x: any) => x.text ?? '').join('')
  }
  if (p.kind === 'claude') {
    const j = await post('https://api.anthropic.com/v1/messages', { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' }, {
      model, max_tokens: 4000,
      messages: [{ role: 'user', content: [...(b64 ? [{ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: b64 } }] : []), { type: 'text', text: prompt }] }],
    })
    return (j.content ?? []).map((x: any) => x.text ?? '').join('')
  }
  if (p.kind === 'cfai') {
    const j = await post(`${workerUrl()}/cfai`, { 'x-relay-key': workerKey() }, { model, prompt, image })
    return j.text ?? ''
  }
  const url = p.relay ? `${workerUrl()}/v1/${p.relay}/chat/completions` : `${p.base}/chat/completions`
  const headers: Record<string, string> = key ? { authorization: `Bearer ${key}` } : {}
  if (p.relay) headers['x-relay-key'] = workerKey()
  else Object.assign(headers, { 'HTTP-Referer': location.origin, 'X-Title': 'Kadai' })
  const body: Record<string, unknown> = {
    model, max_tokens: 4000, temperature: 0.2,
    messages: [{ role: 'user', content: [{ type: 'text', text: prompt }, ...(image ? [{ type: 'image_url', image_url: p.strImg ? image : { url: image } }] : [])] }],
  }
  if (id === 'groq') body.reasoning_format = 'hidden'
  let j: any
  try { j = await post(url, headers, body) }
  catch (e) {
    if (id !== 'groq' || !(e instanceof AiError) || e.status !== 400) throw e
    delete body.reasoning_format
    j = await post(url, headers, body)
  }
  return j.choices?.[0]?.message?.content ?? ''
}

const cooling = new Map<ProviderId, { until: number; why: string }>()
function coolFor(e: unknown): [number, string] {
  const err = e as AiError
  if (err?.parse) return [15, 'unreadable reply']
  const s = err?.status
  if (s === 429) return [90, 'limit reached']
  if (s === 401 || s === 403) return [600, 'key rejected']
  if (s === 404) return [600, 'model not found']
  if (!s || s >= 500) return [45, 'busy or offline']
  return [20, 'error']
}
export const coolingNote = (id: ProviderId) => { const c = cooling.get(id); return c && c.until > Date.now() ? c.why : '' }
export const clearCooling = (id: ProviderId) => cooling.delete(id)

/** Try the providers in the user's order until one returns usable JSON. */
export async function askAI(prompt: string, image: string | null): Promise<{ data: any; by: string }> {
  const c = loadAi()
  const list = c.chain.filter(x => x.on && ready(x.id, c)).map(x => x.id)
  if (!list.length) throw new Error('No AI is set up. Add a key in Settings, or type the price in by hand.')
  const rested = list.filter(id => !coolingNote(id))
  const failed: string[] = []
  for (const id of rested.length ? rested : list) {
    try { return { data: parseAIJson(await callProvider(id, c, prompt, image)), by: PROVIDERS[id].label } }
    catch (e) {
      const [seconds, why] = coolFor(e)
      cooling.set(id, { until: Date.now() + seconds * 1000, why })
      failed.push(`${PROVIDERS[id].label}: ${why}`)
    }
  }
  throw new Error(`No AI could read it. ${failed.join(', ')}.`)
}
