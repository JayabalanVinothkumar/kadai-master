import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { addItem, db, deleteItem, onList, removePrice, savePrice } from '../lib/db'
import { family } from '../lib/variants'
import KindChips from './KindChips'
import { iconFor } from '../lib/icons'
import { currentPrices } from '../lib/planner'
import { crowdPrices, searchAll, workerUrl, type CrowdPrice, type SourceResult } from '../lib/prices'
import { queryFor } from '../lib/synonyms'
import type { Found } from '../lib/sources'
import { eur, parsePack, perLabel, toCents, today, unitPrice } from '../lib/units'
import { PriceTags, Seg, Sheet, shortDate } from './common'
import ImportSheet from './ImportSheet'
import type { Item, PriceType, Unit } from '../lib/types'

const sizeText = (q: number, u: Unit) => (u === 'pc' ? `${q} pc` : q < 1 ? `${Math.round(q * 1000)}${u === 'kg' ? 'g' : 'ml'}` : `${q}${u}`)

export default function ItemSheet({ id: first, onClose }: { id: string; onClose: () => void }) {
  const [id, setId] = useState(first) // choosing another kind moves the sheet to that item
  const item = useLiveQuery(() => db.items.get(id), [id])
  const prices = useLiveQuery(() => db.prices.where('itemId').equals(id).toArray(), [id]) ?? []
  const shops = useLiveQuery(() => db.shops.toArray()) ?? []
  const [results, setResults] = useState<SourceResult[] | null>(null)
  const [crowd, setCrowd] = useState<CrowdPrice[] | string | null>(null)
  const [busy, setBusy] = useState(false)
  const [photo, setPhoto] = useState(false)
  if (!item) return null

  const mine = shops.filter(s => s.section === item.section)
  const approved = currentPrices(item, prices, today())
    .filter(p => mine.some(s => s.id === p.shopId))
    .sort((a, b) => unitPrice(a.price, a.packQty) - unitPrice(b.price, b.packQty))
  const update = (patch: Partial<Item>) => db.items.update(id, patch)
  const fam = family(item.name)

  async function chooseKind(name: string) {
    if (name.toLowerCase() === item!.name.toLowerCase()) return
    const next = await addItem(item!.section, name, { qty: item!.qty, unit: item!.unit, fav: item!.fav })
    await db.items.update(id, { onList: false })
    setId(next); setResults(null); setCrowd(null)
  }

  async function find() {
    setBusy(true); setResults(null)
    setResults(await searchAll(item!, shops))
    setBusy(false)
  }
  async function findCrowd() {
    setCrowd('Searching…')
    try {
      const q = `${item!.brandMode === 'exact' ? item!.brand : ''} ${queryFor(item!.name, 'german')}`.trim()
      const list = await crowdPrices(q)
      setCrowd(list.length ? list : 'No crowd prices found.')
    } catch { setCrowd('Open Prices is unavailable right now.') }
  }

  return (
    <Sheet title={item.name} onClose={onClose} icon={iconFor(item.name)}>
      {fam && (
        <div className="card flex flex-col gap-3 p-4">
          <span className="font-semibold">Which {fam.base.toLowerCase()}?</span>
          <KindChips base={fam.base} isOn={n => n === (fam.kind?.name ?? fam.base)} onPick={chooseKind} />
        </div>
      )}
      <div className="card flex flex-col gap-3 p-4" key={id}>
        <input className="field" aria-label="Item name" value={item.name} onChange={e => update({ name: e.target.value })} />
        <div className="flex gap-2">
          <input className="field" placeholder="Brand" value={item.brand} onChange={e => update({ brand: e.target.value, ...(e.target.value ? {} : { brandMode: 'any' }) })} />
          <Seg label="Brand rule" value={item.brandMode} onChange={v => update({ brandMode: v })} options={[['exact', 'Exact'], ['any', 'Any']]} />
        </div>
        <div className="flex gap-2">
          <input className="field" style={{ width: 90 }} type="number" min="0" step="any" aria-label="Quantity" defaultValue={item.qty}
            onChange={e => { const v = Number(e.target.value); if (v > 0) update({ qty: v }) }} />
          <select className="field" aria-label="Unit" value={item.unit} onChange={e => update({ unit: e.target.value as Unit })}>
            <option value="kg">kg</option><option value="l">litre</option><option value="pc">packs</option>
          </select>
        </div>
        <label className="flex items-center gap-2"><input type="checkbox" className="h-5 w-5" checked={item.frozen} onChange={e => update({ frozen: e.target.checked })} /> Frozen (adds cooling-pack fee online)</label>
        <div className="flex gap-2">
          <button className="ghost flex-1" aria-pressed={!!item.fav} onClick={() => update({ fav: !item.fav })}>{item.fav ? '★ Favourite' : '☆ Favourite'}</button>
          <button className="ghost flex-1" onClick={() => update({ onList: !onList(item), done: false })}>{onList(item) ? 'Take off list' : 'Put on list'}</button>
        </div>
        <div className="flex gap-2">
          <button className="ghost flex-1" onClick={() => update({ section: item.section === 'indian' ? 'german' : 'indian' })}>
            Move to {item.section === 'indian' ? 'German' : 'Indian'}
          </button>
          <button className="ghost" onClick={async () => { if (confirm(`Delete ${item.name} and its prices?`)) { await deleteItem(id); onClose() } }}>Delete</button>
        </div>
      </div>

      <h3 className="font-bold">Your prices, cheapest per unit first</h3>
      {!approved.length && <p className="mute text-sm">No current price{item.brandMode === 'exact' && item.brand ? ` for ${item.brand}` : ''} yet.</p>}
      {approved.map(p => (
        <div key={p.id} className="card flex flex-col gap-1 p-3">
          <div className="flex justify-between gap-2">
            <span className="min-w-0"><b>{shops.find(s => s.id === p.shopId)?.name}</b><span className="mute block truncate text-sm">{p.product} · {sizeText(p.packQty, p.unit)}</span></span>
            <span className="shrink-0 text-right"><b>{eur(p.price)}</b><span className="mute block text-sm">{eur(unitPrice(p.price, p.packQty))}/{perLabel(p.unit)}</span></span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <PriceTags p={p} />
            <button className="mute shrink-0 text-sm underline" onClick={() => removePrice(p)}>{p.auto ? 'not my item' : 'remove'}</button>
          </div>
          {p.auto && <button className="ghost text-sm" onClick={() => { const { id: _id, auto: _auto, ...mine } = p; savePrice(mine) }}>Yes, this is my item</button>}
          {item.unit !== 'pc' && p.unit !== item.unit && <p className="warn">Not used in the plan: pack is in {p.unit}, your list is in {item.unit}.</p>}
        </div>
      ))}

      <ManualPrice item={item} shopList={mine} />
      <button className="ghost" onClick={() => setPhoto(true)}>Add prices from photo</button>

      <button className="btn" onClick={find} disabled={busy || !workerUrl()}>{busy ? 'Searching shops…' : 'Search online shops and offers'}</button>
      {!workerUrl() && <p className="mute text-sm">Automatic search needs your Cloudflare Worker (see Settings).</p>}
      {results?.map(r => (
        <div key={r.shop.id} className="flex flex-col gap-2">
          <h4 className="font-semibold">{r.shop.name}</h4>
          {r.error && <p className="warn">{r.error}. Your last saved price stays.</p>}
          {!r.error && !r.found.length && <p className="mute text-sm">Nothing matching.</p>}
          {r.found.map((f, i) => <Candidate key={i} item={item} f={f} source={r.shop.auto === 'ucp' ? 'search' : 'offers'} />)}
        </div>
      ))}

      <button className="ghost" onClick={findCrowd}>Check crowd data (Open Prices)</button>
      {typeof crowd === 'string' && <p className="mute text-sm">{crowd}</p>}
      {Array.isArray(crowd) && (
        <div className="card flex flex-col gap-3 p-4 text-sm">
          <p className="mute">Crowd data from other shoppers. For orientation only, not used in your plan.</p>
          {crowd.map((c, i) => (
            <div key={i} className="flex justify-between gap-2">
              <span className="min-w-0">{c.shop}{c.city && `, ${c.city}`}<span className="mute block truncate">{c.brand} {c.product} · {shortDate(c.date)}{c.date.slice(0, 4)}</span></span>
              <b>{eur(c.price)}</b>
            </div>
          ))}
        </div>
      )}
      {photo && <ImportSheet section={item.section} itemId={id} onClose={() => setPhoto(false)} />}
    </Sheet>
  )
}

function ManualPrice({ item, shopList }: { item: Item; shopList: { id: string; name: string }[] }) {
  const [shopId, setShop] = useState(() => localStorage.getItem(`kadai.lastShop.${item.section}`) ?? '')
  const [price, setPrice] = useState('')
  const [size, setSize] = useState('')
  const [type, setType] = useState<PriceType>('regular')
  const [msg, setMsg] = useState('')
  const shop = shopList.find(s => s.id === shopId) ?? shopList[0]
  const cents = toCents(price)
  const typed = size.trim() ? parsePack(/^\d+([.,]\d+)?$/.test(size.trim()) && item.unit !== 'pc' ? size + item.unit : size) : null
  // empty size means "price per kg / litre / pack"
  const pack = size.trim() ? typed : { qty: 1, unit: item.unit }

  async function save(e: React.FormEvent) {
    e.preventDefault()
    if (!shop || !cents || !pack) return
    const end = new Date(); end.setDate(end.getDate() + ((6 - end.getDay() + 7) % 7))
    await savePrice({ itemId: item.id, shopId: shop.id, brand: item.brand, product: `${item.brand} ${item.name}`.trim(),
      packQty: pack.qty, unit: pack.unit, price: cents, type, source: 'manual', date: today(), validTo: type === 'regular' ? undefined : today(end) })
    localStorage.setItem(`kadai.lastShop.${item.section}`, shop.id)
    setPrice(''); setSize(''); setType('regular'); setMsg(`Saved for ${shop.name}.`)
  }
  return (
    <form onSubmit={save} className="card flex flex-col gap-3 p-4">
      <h3 className="font-bold">Type a price</h3>
      <select className="field" aria-label="Shop" value={shop?.id ?? ''} onChange={e => setShop(e.target.value)}>
        {shopList.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
      </select>
      <div className="flex gap-2">
        <input className="field" inputMode="decimal" placeholder="Price €" value={price} onChange={e => { setPrice(e.target.value); setMsg('') }} />
        <input className="field" placeholder={item.unit === 'pc' ? 'Size (optional)' : 'Pack, e.g. 500g'} value={size} onChange={e => setSize(e.target.value)} />
      </div>
      {item.unit !== 'pc' && !size.trim() && <p className="mute text-sm">Empty pack = price per {item.unit === 'l' ? 'litre' : item.unit}.</p>}
      <Seg label="Price type" value={type} onChange={setType} options={[['regular', 'Regular'], ['offer', 'Offer'], ['app', 'App only']]} />
      {!pack && <p className="warn">Write the pack like 500g, 2kg, 1l or 6 pc.</p>}
      <button className="btn" disabled={!cents || !pack}>Save price</button>
      {msg && <p className="leaf text-sm">{msg}</p>}
    </form>
  )
}

function Candidate({ item, f, source }: { item: Item; f: Found; source: 'search' | 'offers' }) {
  const [size, setSize] = useState('')
  const [added, setAdded] = useState(false)
  const pack = f.packQty && f.unit ? { qty: f.packQty, unit: f.unit } : parsePack(size) ?? (item.unit === 'pc' ? { qty: 1, unit: 'pc' as const } : null)
  async function add() {
    if (!pack) return
    await savePrice({ itemId: item.id, shopId: f.shopId, product: f.product, brand: f.brand, packQty: pack.qty, unit: pack.unit, price: f.price,
      type: f.type, source, date: today(), validFrom: f.validFrom, validTo: f.validTo, url: f.url })
    setAdded(true)
  }
  return (
    <div className="card flex flex-col gap-3 p-4">
      <div className="flex justify-between gap-2">
        <span className="min-w-0 text-sm">{f.url ? <a className="underline" href={f.url} target="_blank" rel="noreferrer">{f.product}</a> : f.product}
          <span className="mute block">{f.type === 'app' ? 'app only' : f.type}{f.validFrom && f.validFrom > today() ? ` from ${shortDate(f.validFrom)}` : ''}
            {f.packQty && f.unit ? ` · ${sizeText(f.packQty, f.unit)} · ${eur(unitPrice(f.price, f.packQty))}/${perLabel(f.unit)}` : ''}</span></span>
        <b className="shrink-0">{eur(f.price)}</b>
      </div>
      <div className="flex gap-2">
        {!f.packQty && <input className="field" placeholder="Pack size, e.g. 500g" value={size} onChange={e => setSize(e.target.value)} />}
        <button className="ghost flex-1" onClick={add} disabled={added || !pack}>{added ? 'Added' : 'This is my item'}</button>
      </div>
    </div>
  )
}
