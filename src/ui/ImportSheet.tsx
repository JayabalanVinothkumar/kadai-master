import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, savePrice, uid } from '../lib/db'
import { hasAnyAi } from '../lib/ai'
import { readFile, type ReadResult } from '../lib/receipt'
import { mentions } from '../lib/synonyms'
import { parsePack, toCents, today } from '../lib/units'
import { Seg, Sheet } from './common'
import type { PriceType, Section } from '../lib/types'

interface Row { on: boolean; target: string; product: string; brand: string; price: string; size: string; type: PriceType }

export default function ImportSheet({ section, itemId, onClose }: { section: Section; itemId?: string; onClose: () => void }) {
  const shops = useLiveQuery(() => db.shops.toArray()) ?? []
  const items = useLiveQuery(() => db.items.toArray()) ?? []
  const [agreed, setAgreed] = useState(() => localStorage.getItem('kadai.photoNotice') === '1')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [result, setResult] = useState<ReadResult | null>(null)
  const [rows, setRows] = useState<Row[]>([])
  const [shopId, setShopId] = useState('')
  const [date, setDate] = useState(today())
  const [saved, setSaved] = useState('')

  async function pick(file: File) {
    setBusy(true); setError(''); setResult(null); setSaved('')
    try {
      const r = await readFile(file)
      if (!r.lines.length) throw new Error('No readable prices found. Try a sharper photo.')
      const word = r.shop.split(' ')[0].toLowerCase()
      const shop = word ? shops.find(s => s.name.toLowerCase().includes(word)) : undefined
      setShopId(shop?.id ?? '')
      setDate(r.date || today())
      setRows(r.lines.map(l => {
        const match = items.find(i => mentions(l.product, i.name))
        const target = match?.id ?? (itemId && r.lines.length === 1 ? itemId : '')
        const size = l.packQty && l.unit ? `${l.packQty} ${l.unit}` : ''
        return { on: !!target, target, product: l.product, brand: l.brand, price: (l.price / 100).toFixed(2), size, type: l.type }
      }))
      setResult(r)
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not read this file.') }
    setBusy(false)
  }

  const edit = (i: number, patch: Partial<Row>) => setRows(rows.map((r, n) => (n === i ? { ...r, ...patch } : r)))
  const packOf = (r: Row) => parsePack(r.size) ?? (items.find(i => i.id === r.target)?.unit === 'pc' || (r.target === 'new' && !r.size) ? { qty: 1, unit: 'pc' as const } : null)
  const shopSection = shops.find(s => s.id === shopId)?.section
  const fits = (target: string) => target === 'new' || items.find(i => i.id === target)?.section === shopSection
  const good = rows.filter(r => r.on && r.target && (!shopSection || fits(r.target)) && toCents(r.price) && packOf(r) && r.product.trim())

  async function save() {
    const shop = shops.find(s => s.id === shopId)
    if (!shop || !result) return
    const end = new Date(date + 'T12:00:00'); end.setDate(end.getDate() + ((6 - end.getDay() + 7) % 7))
    for (const r of good) {
      const pack = packOf(r)!
      let target = r.target
      if (target === 'new') {
        target = uid()
        await db.items.add({ id: target, section: shop.section, name: r.product.trim(), brand: r.brand, brandMode: 'any', qty: 1, unit: 'pc', frozen: false, done: false, onList: false })
      }
      await savePrice({ itemId: target, shopId, product: r.product.trim(), brand: r.brand, packQty: pack.qty, unit: pack.unit, price: toCents(r.price)!,
        type: r.type, source: result.by.startsWith('eBon') ? 'ebon' : 'photo', date, validTo: r.type === 'regular' ? undefined : today(end) })
    }
    setSaved(`Saved ${good.length} price${good.length === 1 ? '' : 's'}.`)
    setResult(null); setRows([])
  }

  const ordered = items.filter(i => !shopSection || i.section === shopSection)
    .sort((a, b) => Number(b.section === section) - Number(a.section === section) || a.name.localeCompare(b.name))

  return (
    <Sheet title="Prices from photo" onClose={onClose}>
      {!agreed ? (
        <div className="card flex flex-col gap-3 p-4">
          <p><b>Before the first photo:</b> pictures are sent to the AI service you set up in Settings. Cover loyalty-card numbers and card details first.</p>
          <p className="mute text-sm">A REWE eBon PDF is read on your phone, without AI.</p>
          <button className="btn" onClick={() => { localStorage.setItem('kadai.photoNotice', '1'); setAgreed(true) }}>Understood</button>
        </div>
      ) : (
        <>
          <label className="btn block text-center">
            {busy ? 'Reading…' : 'Take photo or choose picture / PDF'}
            <input type="file" className="sr-only" accept="image/*,application/pdf" disabled={busy}
              onChange={e => { const f = e.target.files?.[0]; if (f) pick(f); e.target.value = '' }} />
          </label>
          {!hasAnyAi() && <p className="warn">No AI key yet: only digital receipts (PDF with text) can be read. Add a key in Settings for photos.</p>}
        </>
      )}
      {error && <p className="warn">{error}</p>}
      {saved && <p className="leaf font-semibold">{saved}</p>}
      {result && (
        <>
          <p className="mute text-sm">Read by {result.by}. Check every line; nothing is saved until you tap Save.</p>
          <div className="flex gap-2">
            <select className="field" aria-label="Shop" value={shopId} onChange={e => setShopId(e.target.value)}>
              <option value="">Which shop?{result.shop ? ` (read: ${result.shop})` : ''}</option>
              {shops.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
            <input className="field" style={{ width: 185 }} type="date" aria-label="Date" value={date} max={today()} onChange={e => setDate(e.target.value)} />
          </div>
          {rows.map((r, i) => (
            <div key={i} className="card flex flex-col gap-2 p-3" style={{ opacity: r.on ? 1 : 0.6 }}>
              <div className="flex items-center gap-2">
                <input type="checkbox" className="h-6 w-6 shrink-0" aria-label={`Save ${r.product}`} checked={r.on} onChange={e => edit(i, { on: e.target.checked })} />
                <input className="field" aria-label="Product" value={r.product} onChange={e => edit(i, { product: e.target.value })} />
              </div>
              <select className="field" aria-label="List item" value={r.target} onChange={e => edit(i, { target: e.target.value, on: !!e.target.value })}>
                <option value="">Belongs to which list item?</option>
                <option value="new">+ New list item with this name</option>
                {ordered.map(it => <option key={it.id} value={it.id}>{it.name} ({it.section === 'indian' ? 'Indian' : 'German'})</option>)}
              </select>
              <div className="flex gap-2">
                <input className="field" inputMode="decimal" aria-label="Price" value={r.price} onChange={e => edit(i, { price: e.target.value })} />
                <input className="field" aria-label="Pack size" placeholder="Pack, e.g. 500g" value={r.size} onChange={e => edit(i, { size: e.target.value })} />
              </div>
              <Seg label="Price type" value={r.type} onChange={v => edit(i, { type: v })} options={[['regular', 'Regular'], ['offer', 'Offer'], ['app', 'App only']]} />
              {r.on && r.target && shopSection && !fits(r.target) && <p className="warn">That item is on the other list. Pick another, or move it first.</p>}
              {r.on && r.target && !packOf(r) && <p className="warn">Add the pack size to save this line.</p>}
            </div>
          ))}
          <button className="btn" onClick={save} disabled={!shopId || !good.length}>{shopId ? `Save ${good.length} price${good.length === 1 ? '' : 's'}` : 'Choose the shop first'}</button>
        </>
      )}
    </Sheet>
  )
}
