import { useEffect, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { addItem, db, onList } from '../lib/db'
import { planSection, DEFAULT_MIN_SAVING } from '../lib/planner'
import { autoPrices, onAuto, type AutoState } from '../lib/auto'
import { getMinSaving } from '../lib/db'
import { workerUrl } from '../lib/prices'
import { eur, today } from '../lib/units'
import { getShare, onStatus } from '../lib/sync'
import { SectionSwitch, Seg } from './common'
import ItemSheet from './ItemSheet'
import EssentialsSheet from './EssentialsSheet'
import ShareSheet from './ShareSheet'
import type { Item, Section, Unit } from '../lib/types'

export default function ListView({ section, setSection, openImport, openPlan }: { section: Section; setSection: (s: Section) => void; openImport: () => void; openPlan: () => void }) {
  const items = useLiveQuery(() => db.items.where('section').equals(section).toArray(), [section]) ?? []
  const prices = useLiveQuery(() => db.prices.toArray()) ?? []
  const shops = useLiveQuery(() => db.shops.toArray()) ?? []
  const min = useLiveQuery(getMinSaving) ?? DEFAULT_MIN_SAVING
  const [auto, setAuto] = useState<AutoState>({ busy: [], errors: [] })
  useEffect(() => onAuto(setAuto), [])
  const [name, setName] = useState('')
  const [more, setMore] = useState(false)
  const [brand, setBrand] = useState('')
  const [mode, setMode] = useState<Item['brandMode']>('any')
  const [qty, setQty] = useState('1')
  const [unit, setUnit] = useState<Unit>('pc')
  const [open, setOpen] = useState<string | null>(null)
  const [sheet, setSheet] = useState<'essentials' | 'share' | null>(null)
  const [sync, setSync] = useState('')
  useEffect(() => onStatus(setSync), [])

  async function add(e: React.FormEvent) {
    e.preventDefault()
    if (!name.trim()) return
    const amount = parseFloat(qty.replace(',', '.'))
    // without "Options", a known item keeps its own brand and quantity
    await addItem(section, name, more ? { brand: brand.trim(), brandMode: brand.trim() ? mode : 'any', qty: amount > 0 ? amount : 1, unit } : {})
    setName(''); setBrand(''); setMode('any'); setQty('1')
  }

  // where to buy, by the same rule as the Plan tab (delivery and minimum saving included)
  const { plan } = planSection(items.filter(i => onList(i) && !i.done), shops.filter(s => s.section === section), prices, today(), min)
  const where = new Map(plan.baskets.flatMap(b => b.lines.map(l => [l.item.id, { line: l, shop: b.shop }] as const)))

  const order = (a: Item, b: Item) => Number(!!b.fav) - Number(!!a.fav) || a.name.localeCompare(b.name)
  const listed = items.filter(onList)
  const todo = listed.filter(i => !i.done).sort(order)
  const bought = listed.filter(i => i.done).sort(order)
  const quick = items.filter(i => i.fav && !onList(i)).sort(order)

  const row = (item: Item) => {
    const best = where.get(item.id)
    const detail = [item.unit === 'pc' ? (item.qty === 1 ? '' : `${item.qty} packs`) : `${item.qty} ${item.unit}`,
      item.brand && (item.brandMode === 'exact' ? `only ${item.brand}` : `${item.brand} or similar`)].filter(Boolean).join(' · ')
    return (
      <li key={item.id} className="flex items-center gap-3 px-3 py-2" style={{ borderColor: 'var(--line)' }}>
        <input type="checkbox" className="h-6 w-6 shrink-0" aria-label={`Bought ${item.name}`} checked={item.done} onChange={() => db.items.update(item.id, { done: !item.done })} />
        <button className="flex min-h-11 min-w-0 flex-1 items-center justify-between gap-2 text-left" onClick={() => setOpen(item.id)}>
          <span className="min-w-0">
            <span className="block truncate font-semibold" style={{ textDecoration: item.done ? 'line-through' : 'none', opacity: item.done ? 0.5 : 1 }}>{item.name}</span>
            {detail && <span className="mute block truncate text-sm">{detail}</span>}
          </span>
          {!item.done && (best
            ? <span className="max-w-36 shrink-0 text-right"><span className="leaf block truncate text-sm font-bold">{best.shop.name}</span><span className="mute block text-xs">{eur(best.line.cost)}{best.line.price.auto ? ' · auto' : ''}</span></span>
            : <span className="mute shrink-0 text-xs">{auto.busy.includes(item.id) ? 'checking…' : 'no price found'}</span>)}
        </button>
        <button className="h-11 w-9 shrink-0 text-xl" style={{ color: item.fav ? '#d99400' : 'var(--mute)' }} aria-label={`${item.fav ? 'Remove favourite' : 'Favourite'} ${item.name}`} onClick={() => db.items.update(item.id, { fav: !item.fav })}>{item.fav ? '★' : '☆'}</button>
      </li>
    )
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-3xl font-extrabold leaf">Kadai</h1>
        <div className="flex gap-2">
          <button className="ghost" onClick={openImport} aria-label="Add prices from photo">Photo prices</button>
          <button className="ghost" onClick={() => setSheet('share')}>Share</button>
        </div>
      </div>
      {getShare() && <p className="mute -mt-2 text-right text-xs">{sync || 'Shared list'}</p>}
      <SectionSwitch value={section} onChange={setSection} />
      <form onSubmit={add} className="flex flex-col gap-2">
        <div className="flex gap-2">
          <input className="field" placeholder="Add an item" aria-label="Add an item" value={name} onChange={e => setName(e.target.value)} />
          <button className="btn shrink-0" disabled={!name.trim()}>Add</button>
        </div>
        {more && (
          <div className="card flex flex-col gap-2 p-3">
            <div className="flex gap-2">
              <input className="field" placeholder="Brand (optional)" value={brand} onChange={e => { setBrand(e.target.value); setMode(e.target.value.trim() ? 'exact' : 'any') }} />
              <Seg label="Brand rule" value={mode} onChange={setMode} options={[['exact', 'Exact'], ['any', 'Any']]} />
            </div>
            <div className="flex gap-2">
              <input className="field" inputMode="decimal" aria-label="Quantity" value={qty} onChange={e => setQty(e.target.value)} />
              <select className="field" aria-label="Unit" value={unit} onChange={e => setUnit(e.target.value as Unit)}>
                <option value="pc">packs</option><option value="kg">kg</option><option value="l">litre</option>
              </select>
            </div>
          </div>
        )}
        <div className="flex gap-2">
          <button type="button" className="ghost flex-1" onClick={() => setSheet('essentials')}>+ Essentials</button>
          <button type="button" className="ghost" aria-expanded={more} onClick={() => setMore(!more)}>{more ? 'Hide options' : 'Brand / quantity'}</button>
        </div>
      </form>

      {quick.length > 0 && (
        <div className="flex gap-2 overflow-x-auto pb-1" aria-label="Favourites not on the list">
          {quick.map(i => <button key={i.id} className="ghost shrink-0 text-sm" onClick={() => db.items.update(i.id, { onList: true, done: false })}>★ + {i.name}</button>)}
        </div>
      )}

      {plan.baskets.length > 0 && (
        <button className="card p-3 text-left" onClick={openPlan}>
          <span className="mute block text-xs font-semibold">WHERE TO BUY</span>
          {plan.baskets.map(b => (
            <span key={b.shop.id} className="flex justify-between gap-2 font-semibold">
              <span>{b.shop.name} <span className="mute font-normal">· {b.lines.length} item{b.lines.length === 1 ? '' : 's'}{b.delivery ? ', incl. delivery' : ''}</span></span>
              <span>{eur(b.total)}</span>
            </span>
          ))}
        </button>
      )}
      {auto.busy.length > 0 && <p className="mute text-sm">Looking up prices…</p>}
      {auto.errors.length > 0 && <p className="warn">{auto.errors.join(' · ')}</p>}
      {listed.length > 0 && !workerUrl() && <p className="warn">For automatic prices, type the Worker password in Settings.</p>}
      {listed.length > 0 && workerUrl() && !auto.busy.length && <button className="mute self-start text-sm underline" onClick={() => autoPrices(true)}>Check prices again</button>}

      {!listed.length && <p className="mute px-1 py-6 text-center">Nothing to buy. Add an item or tap Essentials.</p>}
      {todo.length > 0 && <ul className="card divide-y">{todo.map(row)}</ul>}
      {bought.length > 0 && (
        <>
          <div className="flex items-center justify-between">
            <h2 className="mute font-semibold">Bought ({bought.length})</h2>
            <button className="ghost text-sm" onClick={() => bought.forEach(i => db.items.update(i.id, { onList: false, done: false }))}>Clear bought</button>
          </div>
          <ul className="card divide-y">{bought.map(row)}</ul>
        </>
      )}
      {open && <ItemSheet id={open} onClose={() => setOpen(null)} />}
      {sheet === 'essentials' && <EssentialsSheet section={section} setSection={setSection} onClose={() => setSheet(null)} />}
      {sheet === 'share' && <ShareSheet section={section} onClose={() => setSheet(null)} />}
    </div>
  )
}
