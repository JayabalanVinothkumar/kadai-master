import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, getMinSaving, onList } from '../lib/db'
import { planSection, type SectionPlan } from '../lib/planner'
import { refreshApproved, workerUrl } from '../lib/prices'
import { eur, today } from '../lib/units'
import { iconFor } from '../lib/icons'
import { Money, Pic, PriceTags, shortDate } from './common'

export default function PlanView() {
  const data = useLiveQuery(async () => {
    const [items, shops, prices, min, last] = await Promise.all([db.items.toArray(), db.shops.toArray(), db.prices.toArray(), getMinSaving(), db.settings.get('lastRefresh')])
    const run = (section: 'indian' | 'german') =>
      planSection(items.filter(i => i.section === section && onList(i) && !i.done), shops.filter(s => s.section === section), prices, today(), min)
    return { indian: run('indian'), german: run('german'), last: last?.value as string | undefined }
  })
  const [status, setStatus] = useState('')
  if (!data) return null

  async function refresh() {
    setStatus('Refreshing…')
    try {
      const r = await refreshApproved(name => setStatus(`Refreshing ${name}…`))
      setStatus([`${r.updated} price${r.updated === 1 ? '' : 's'} updated.`, ...r.errors].join(' '))
    } catch { setStatus('Refresh failed. Your last saved prices stay.') }
  }
  const total = data.indian.plan.total + data.german.plan.total
  const missing = data.indian.unpriced.length + data.german.unpriced.length

  return (
    <div className="page flex flex-col gap-5" style={{ paddingTop: 'max(14px, env(safe-area-inset-top))' }}>
      <h1 className="text-[28px] font-bold tracking-tight">Plan</h1>
      <div className="card pop-in p-5">
        <p className="mute text-sm">Everything left to buy, delivery included</p>
        <Money cents={total} className="block text-5xl font-bold tracking-tight" />
        {missing > 0 && <p className="warn mt-2">{missing} item{missing === 1 ? '' : 's'} without a price {missing === 1 ? 'is' : 'are'} not in this total.</p>}
      </div>
      <Block title="Indian" r={data.indian} />
      <Block title="German" r={data.german} />
      {workerUrl() && <button className="ghost" onClick={refresh}>Refresh saved online prices{data.last ? ` (last ${shortDate(data.last)})` : ''}</button>}
      {status && <p className="mute text-sm">{status}</p>}
    </div>
  )
}

function Block({ title, r }: { title: string; r: SectionPlan }) {
  const nothing = !r.plan.baskets.length && !r.unpriced.length
  return (
    <section className="flex flex-col gap-2">
      <div className="flex items-baseline justify-between">
        <h2 className="text-xl font-bold">{title}</h2><b>{eur(r.plan.total)}</b>
      </div>
      {nothing && <p className="mute text-sm">Nothing to buy.</p>}
      {r.note && <p className="mute text-sm">{r.note}</p>}
      {r.plan.baskets.map(b => (
        <div key={b.shop.id} className="card pop-in flex flex-col gap-3 p-4">
          <div className="flex justify-between text-lg font-bold"><span>{b.shop.name}</span><span>{eur(b.total)}</span></div>
          {b.lines.map(l => (
            <div key={l.item.id} className="flex flex-col gap-1 border-t pt-2" style={{ borderColor: 'var(--line)' }}>
              <div className="flex items-center gap-3">
                <Pic icon={iconFor(l.item.name)} size={44} className="shrink-0" />
                <span className="min-w-0 flex-1 font-semibold">{l.item.name}{l.onlyHere && <span className="chip ml-2">only here</span>}
                  <span className="mute block truncate text-sm font-normal">{l.packs} × {l.price.product} at {eur(l.price.price)}</span></span>
                <b>{eur(l.cost)}</b>
              </div>
              <PriceTags p={l.price} />
            </div>
          ))}
          {b.delivery > 0 && <div className="flex justify-between border-t pt-2 text-sm" style={{ borderColor: 'var(--line)' }}><span>Delivery</span><span>{eur(b.delivery)}</span></div>}
          {b.frozen > 0 && <div className="flex justify-between text-sm"><span>Frozen cooling pack</span><span>{eur(b.frozen)}</span></div>}
          {b.missingForFree > 0 && <p className="warn">Delivery {eur(b.delivery)}. Add {eur(b.missingForFree)} for free delivery.</p>}
          {b.shop.online && b.shop.note && <p className="mute text-xs">{b.shop.note}</p>}
        </div>
      ))}
      {r.unpriced.length > 0 && (
        <div className="card p-4"><b>No price yet</b><div className="mt-2 flex flex-wrap gap-x-4 gap-y-2">{r.unpriced.map(i => <span key={i.id} className="mute flex items-center gap-1.5 text-sm"><Pic icon={iconFor(i.name)} size={28} />{i.name}</span>)}</div></div>
      )}
    </section>
  )
}
