import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, uid } from '../lib/db'
import { currentPrices, packsFor } from '../lib/planner'
import { eur, today } from '../lib/units'
import { SectionSwitch, Seg } from './common'
import ItemSheet from './ItemSheet'
import type { Item, Section, Unit } from '../lib/types'

export default function ListView({ section, setSection, openImport }: { section: Section; setSection: (s: Section) => void; openImport: () => void }) {
  const items = useLiveQuery(() => db.items.where('section').equals(section).toArray(), [section]) ?? []
  const prices = useLiveQuery(() => db.prices.toArray()) ?? []
  const shops = useLiveQuery(() => db.shops.toArray()) ?? []
  const [name, setName] = useState('')
  const [brand, setBrand] = useState('')
  const [mode, setMode] = useState<Item['brandMode']>('any')
  const [qty, setQty] = useState('1')
  const [unit, setUnit] = useState<Unit>('kg')
  const [open, setOpen] = useState<string | null>(null)

  async function add(e: React.FormEvent) {
    e.preventDefault()
    if (!name.trim()) return
    const amount = parseFloat(qty.replace(',', '.'))
    await db.items.add({ id: uid(), section, name: name.trim(), brand: brand.trim(), brandMode: brand.trim() ? mode : 'any',
      qty: amount > 0 ? amount : 1, unit, frozen: false, done: false })
    setName(''); setBrand(''); setMode('any'); setQty('1')
  }

  const cheapest = (item: Item) => {
    let best: { cost: number; shop: string; online: boolean } | null = null
    for (const p of currentPrices(item, prices, today())) {
      const packs = packsFor(item, p), shop = shops.find(s => s.id === p.shopId && s.section === item.section)
      if (packs && shop && (!best || packs * p.price < best.cost)) best = { cost: packs * p.price, shop: shop.name, online: shop.online }
    }
    return best
  }
  const sorted = [...items].sort((a, b) => Number(a.done) - Number(b.done))

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <h1 className="text-3xl font-extrabold leaf">Kadai</h1>
        <button className="ghost" onClick={openImport}>Add prices from photo</button>
      </div>
      <SectionSwitch value={section} onChange={setSection} />
      <form onSubmit={add} className="card flex flex-col gap-2 p-3">
        <input className="field" placeholder={section === 'indian' ? 'Add item, e.g. toor dal' : 'Add item, e.g. onion'} value={name} onChange={e => setName(e.target.value)} />
        <div className="flex gap-2">
          <input className="field" placeholder="Brand (optional)" value={brand} onChange={e => { setBrand(e.target.value); setMode(e.target.value.trim() ? 'exact' : 'any') }} />
          <Seg label="Brand rule" value={mode} onChange={setMode} options={[['exact', 'Exact'], ['any', 'Any']]} />
        </div>
        <div className="flex gap-2">
          <input className="field" style={{ width: 80 }} inputMode="decimal" aria-label="Quantity" value={qty} onChange={e => setQty(e.target.value)} />
          <select className="field" style={{ width: 110 }} aria-label="Unit" value={unit} onChange={e => setUnit(e.target.value as Unit)}>
            <option value="kg">kg</option><option value="l">litre</option><option value="pc">packs</option>
          </select>
          <button className="btn flex-1" disabled={!name.trim()}>Add</button>
        </div>
      </form>

      {!items.length && <p className="mute px-1 py-6 text-center">Your {section === 'indian' ? 'Indian' : 'German'} list is empty.</p>}
      <ul className="flex flex-col gap-2">
        {sorted.map(item => {
          const best = cheapest(item)
          return (
            <li key={item.id} className="card flex items-center gap-3 p-3" style={{ opacity: item.done ? 0.5 : 1 }}>
              <input type="checkbox" className="h-6 w-6 shrink-0" aria-label={`Bought ${item.name}`} checked={item.done} onChange={() => db.items.update(item.id, { done: !item.done })} />
              <button className="flex min-w-0 flex-1 items-center justify-between gap-2 text-left" onClick={() => setOpen(item.id)}>
                <span className="min-w-0">
                  <span className="block truncate font-semibold" style={{ textDecoration: item.done ? 'line-through' : 'none' }}>{item.name}</span>
                  <span className="mute block text-sm">{item.qty} {item.unit === 'pc' ? 'pack' + (item.qty === 1 ? '' : 's') : item.unit}
                    {item.brand && ` · ${item.brandMode === 'exact' ? 'only' : 'any brand, not only'} ${item.brand}`}</span>
                </span>
                {best ? <span className="shrink-0 text-right"><span className="block font-bold">{eur(best.cost)}</span><span className="mute block text-xs">{best.shop}{best.online ? ' + delivery' : ''}</span></span>
                  : <span className="chip">no price</span>}
              </button>
            </li>
          )
        })}
      </ul>
      {items.some(i => i.done) && <button className="ghost" onClick={() => items.filter(i => i.done).forEach(i => db.items.update(i.id, { done: false }))}>Untick all (new shopping trip)</button>}
      {open && <ItemSheet id={open} onClose={() => setOpen(null)} />}
    </div>
  )
}
