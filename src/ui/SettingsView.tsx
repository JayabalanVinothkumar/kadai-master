import { useEffect, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, exportJson, getMinSaving, importJson, setSetting, uid } from '../lib/db'
import { DEFAULT_MIN_SAVING } from '../lib/planner'
import { PROVIDERS, callProvider, clearCooling, coolingNote, importKeys, loadAi, ready, saveAi, type AiConfig, type ProviderId } from '../lib/ai'
import { DEFAULT_WORKER, pingWorker } from '../lib/prices'
import { toCents, today } from '../lib/units'
import { SectionSwitch, Seg } from './common'
import type { Section, Shop } from '../lib/types'

const money = (c: number) => (c / 100).toFixed(2)

export default function SettingsView() {
  return (
    <div className="page flex flex-col gap-4" style={{ paddingTop: 'max(14px, env(safe-area-inset-top))' }}>
      <h1 className="text-[28px] font-bold tracking-tight">Settings</h1>
      <MinSaving />
      <Shops />
      <Worker />
      <Ai />
      <Backup />
    </div>
  )
}

function MoneyInput({ cents, onChange, label }: { cents: number; onChange: (c: number) => void; label: string }) {
  const [text, setText] = useState(money(cents))
  useEffect(() => { setText(t => (toCents(t) === cents ? t : money(cents))) }, [cents])
  return <input className="field" inputMode="decimal" aria-label={label} value={text}
    onChange={e => { setText(e.target.value); const c = toCents(e.target.value); if (c !== null) onChange(c) }}
    onBlur={() => setText(money(toCents(text) ?? cents))} />
}

function MinSaving() {
  const min = useLiveQuery(getMinSaving)
  if (min === undefined) return null
  return (
    <section className="card flex flex-col gap-3 p-4">
      <h2 className="font-bold">When to suggest another shop</h2>
      <label className="text-sm">Suggest another shop only if it saves more than €</label>
      <div className="flex gap-2">
        <MoneyInput label="Minimum saving in euro" cents={min} onChange={c => setSetting('minSaving', c)} />
        <button className="ghost shrink-0" onClick={() => setSetting('minSaving', DEFAULT_MIN_SAVING)}>Reset to €3.00</button>
      </div>
    </section>
  )
}

function Shops() {
  const [section, setSection] = useState<Section>('indian')
  const shops = useLiveQuery(() => db.shops.where('section').equals(section).toArray(), [section]) ?? []
  const [open, setOpen] = useState('')
  const [name, setName] = useState('')
  const patch = (s: Shop, p: Partial<Shop>) => db.shops.update(s.id, p)
  const fees = (s: Shop, p: Partial<Shop>) => patch(s, { ...p, checked: today() })

  return (
    <section className="card flex flex-col gap-3 p-4">
      <h2 className="font-bold">Shops and delivery fees</h2>
      <SectionSwitch value={section} onChange={setSection} />
      {shops.map(s => (
        <div key={s.id} className="border-t pt-2" style={{ borderColor: 'var(--line)' }}>
          <button className="flex w-full justify-between py-1 text-left" onClick={() => setOpen(open === s.id ? '' : s.id)}>
            <span>{s.name}</span>
            <span className="mute text-sm">{s.online ? `€${money(s.fee)} below €${money(s.freeFrom)}` : s.auto === 'offers' ? 'walk-in · offers' : 'walk-in'}</span>
          </button>
          {open === s.id && (
            <div className="flex flex-col gap-2 py-2">
              <input className="field" aria-label="Shop name" value={s.name} onChange={e => patch(s, { name: e.target.value })} />
              <Seg label="Shop type" value={s.online ? 'online' : 'walk'} onChange={v => patch(s, { online: v === 'online' })} options={[['walk', 'Walk-in'], ['online', 'Online']]} />
              {s.online && (
                <>
                  <label className="text-sm">Delivery fee €<MoneyInput label="Delivery fee" cents={s.fee} onChange={fee => fee !== s.fee && fees(s, { fee })} /></label>
                  <label className="text-sm">Free delivery from €<MoneyInput label="Free delivery from" cents={s.freeFrom} onChange={freeFrom => freeFrom !== s.freeFrom && fees(s, { freeFrom })} /></label>
                  <label className="text-sm">Frozen cooling-pack fee €<MoneyInput label="Frozen fee" cents={s.frozenFee} onChange={frozenFee => frozenFee !== s.frozenFee && fees(s, { frozenFee })} /></label>
                  <p className="mute text-sm">Last checked: {s.checked ?? 'not confirmed'}{s.note ? `. ${s.note}` : ''}</p>
                  <button className="ghost" onClick={() => patch(s, { checked: today(), note: undefined })}>I checked these fees today</button>
                </>
              )}
              <button className="ghost" onClick={async () => {
                if (!confirm(`Delete ${s.name} and its prices?`)) return
                await db.shops.delete(s.id); await db.prices.where('shopId').equals(s.id).delete()
              }}>Delete shop</button>
            </div>
          )}
        </div>
      ))}
      <form className="flex gap-2" onSubmit={e => {
        e.preventDefault()
        if (!name.trim()) return
        db.shops.add({ id: uid(), name: name.trim(), section, online: false, fee: 0, freeFrom: 0, frozenFee: 0, auto: 'none' })
        setName('')
      }}>
        <input className="field" placeholder="Add a shop" value={name} onChange={e => setName(e.target.value)} />
        <button className="ghost shrink-0">Add</button>
      </form>
    </section>
  )
}

function Worker() {
  const [url, setUrl] = useState(() => localStorage.getItem('kadai.workerUrl') || DEFAULT_WORKER)
  const [key, setKey] = useState(() => localStorage.getItem('kadai.workerKey') ?? '')
  const [status, setStatus] = useState('')
  return (
    <section className="card flex flex-col gap-3 p-4">
      <h2 className="font-bold">Price Worker (Cloudflare)</h2>
      <p className="mute text-sm">Needed for automatic prices, and for Groq, Mistral and Cloudflare AI.</p>
      <input className="field" placeholder="Worker address" autoCapitalize="off" autoCorrect="off" aria-label="Worker address"
        value={url} onChange={e => { setUrl(e.target.value); localStorage.setItem('kadai.workerUrl', e.target.value) }} />
      <input className="field" type="password" placeholder="Worker password" aria-label="Worker password"
        value={key} onChange={e => { setKey(e.target.value); localStorage.setItem('kadai.workerKey', e.target.value) }} />
      <button className="ghost" onClick={async () => {
        setStatus('Testing…')
        try { await pingWorker(); setStatus('Connected.') } catch (e) { setStatus(e instanceof Error ? e.message : 'Not reachable.') }
      }}>Test connection</button>
      {status && <p className="text-sm">{status}</p>}
    </section>
  )
}

function Ai() {
  const [cfg, setCfg] = useState<AiConfig>(loadAi)
  const [open, setOpen] = useState('')
  const [status, setStatus] = useState<Record<string, string>>({})
  const [msg, setMsg] = useState('')
  const set = (next: AiConfig) => { setCfg(next); saveAi(next) }
  const move = (i: number, d: number) => {
    const chain = [...cfg.chain]
    const [x] = chain.splice(i, 1); chain.splice(i + d, 0, x)
    set({ ...cfg, chain })
  }
  async function test(id: ProviderId) {
    setStatus(s => ({ ...s, [id]: 'Testing…' }))
    clearCooling(id)
    try {
      const reply = await callProvider(id, cfg, 'Reply with only this JSON: {"ok":true}', null)
      setStatus(s => ({ ...s, [id]: reply ? 'Works.' : 'Empty reply.' }))
    } catch (e) { setStatus(s => ({ ...s, [id]: `Failed${(e as any).status ? ` (${(e as any).status})` : ''}: ${(e as Error).message.slice(0, 120)}` })) }
  }

  return (
    <section className="card flex flex-col gap-3 p-4">
      <h2 className="font-bold">AI for photo reading (optional)</h2>
      <p className="mute text-sm">Tried from top to bottom. Keys stay on this phone and are not part of backups.</p>
      {cfg.chain.map((c, i) => {
        const p = PROVIDERS[c.id]
        return (
          <div key={c.id} className="border-t pt-2" style={{ borderColor: 'var(--line)' }}>
            <div className="flex items-center gap-2">
              <input type="checkbox" className="h-5 w-5" aria-label={`Use ${p.label}`} checked={c.on} onChange={e => set({ ...cfg, chain: cfg.chain.map(x => (x.id === c.id ? { ...x, on: e.target.checked } : x)) })} />
              <button className="flex-1 text-left" onClick={() => setOpen(open === c.id ? '' : c.id)}>
                {i + 1}. {p.label} <span className="chip">{coolingNote(c.id) || (ready(c.id, cfg) ? 'ready' : 'not set up')}</span>
              </button>
              <button className="ghost" aria-label={`Move ${p.label} up`} disabled={i === 0} onClick={() => move(i, -1)}>↑</button>
              <button className="ghost" aria-label={`Move ${p.label} down`} disabled={i === cfg.chain.length - 1} onClick={() => move(i, 1)}>↓</button>
            </div>
            {open === c.id && (
              <div className="flex flex-col gap-2 py-2">
                <p className="mute text-sm">{p.get}{p.relay ? '. Goes through your Worker; leave empty if the key is a Worker secret.' : ''}</p>
                {p.keyField && <input className="field" type="password" placeholder="API key" aria-label={`${p.label} key`} value={cfg.keys[p.keyField] ?? ''}
                  onChange={e => set({ ...cfg, keys: { ...cfg.keys, [p.keyField!]: e.target.value.replace(/\s+/g, '') } })} />}
                <input className="field" aria-label={`${p.label} model`} placeholder={p.model} autoCapitalize="off" value={cfg.models[c.id] ?? ''}
                  onChange={e => set({ ...cfg, models: { ...cfg.models, [c.id]: e.target.value.trim() } })} />
                <button className="ghost" onClick={() => test(c.id)}>Test</button>
                {status[c.id] && <p className="text-sm break-words">{status[c.id]}</p>}
              </div>
            )}
          </div>
        )
      })}
      <label className="ghost block text-center">
        Import keys file
        <input type="file" className="sr-only" accept=".txt,.json,text/plain,application/json" onChange={async e => {
          const f = e.target.files?.[0]
          if (!f) return
          const r = importKeys(await f.text(), cfg)
          set(r.config); setMsg(`${r.count} key${r.count === 1 ? '' : 's'} imported.`)
          e.target.value = ''
        }} />
      </label>
      {msg && <p className="text-sm">{msg}</p>}
    </section>
  )
}

function Backup() {
  const [msg, setMsg] = useState('')
  async function download() {
    const file = new File([await exportJson()], `kadai-backup-${today()}.json`, { type: 'application/json' })
    if (navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file] }).catch(() => {}); return }
    const a = document.createElement('a')
    a.href = URL.createObjectURL(file); a.download = file.name; a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 5000)
  }
  return (
    <section className="card flex flex-col gap-3 p-4">
      <h2 className="font-bold">Backup</h2>
      <p className="mute text-sm">Your lists and prices exist only on this phone. Export now and then.</p>
      <button className="ghost" onClick={download}>Export JSON</button>
      <label className="ghost block text-center">
        Import JSON
        <input type="file" className="sr-only" accept=".json,application/json" onChange={async e => {
          const f = e.target.files?.[0]
          e.target.value = ''
          if (!f || !confirm('Replace everything on this phone with the backup?')) return
          try { await importJson(await f.text()); setMsg('Backup restored.') } catch (err) { setMsg((err as Error).message) }
        }} />
      </label>
      {msg && <p className="text-sm">{msg}</p>}
    </section>
  )
}
