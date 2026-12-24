import { useEffect, useRef, useState } from 'react'
import { Camera, Check, ChevronRight, RefreshCw, Share } from 'lucide-react'
import { db, onList } from '../lib/db'
import { bump, isActive } from '../lib/amount'
import { autoPrices } from '../lib/auto'
import { iconColors, iconFor } from '../lib/icons'
import { workerUrl } from '../lib/prices'
import { eur } from '../lib/units'
import { getShare, onStatus } from '../lib/sync'
import { MiniStepper, Money, Pic, TitleSwitch } from './common'
import { burst, dropFromBasket } from './motion'
import { useSection } from './usePlan'
import ItemSheet from './ItemSheet'
import ShareSheet from './ShareSheet'
import type { Item, Section } from '../lib/types'

export default function ListView({ section, setSection, openImport, openPlan, openShop }: { section: Section; setSection: (s: Section) => void; openImport: () => void; openPlan: () => void; openShop: () => void }) {
  const { ready, items, plan, where, auto } = useSection(section)
  const [open, setOpen] = useState<string | null>(null)
  const [sharing, setSharing] = useState(false)
  const [leaving, setLeaving] = useState<string[]>([])
  const [sync, setSync] = useState('')
  useEffect(() => onStatus(setSync), [])

  const order = (a: Item, b: Item) => Number(!!b.fav) - Number(!!a.fav) || a.name.localeCompare(b.name)
  const listed = items.filter(onList)
  const todo = listed.filter(i => !i.done).sort(order)
  const bought = listed.filter(i => i.done).sort(order)

  function tick(item: Item, el: Element) {
    if (item.done) { db.items.update(item.id, { done: false }); return }
    if (leaving.includes(item.id)) return
    const r = el.getBoundingClientRect()
    burst(r.left + r.width / 2, r.top + r.height / 2, iconColors(iconFor(item.name)), 12)
    setLeaving(l => [...l, item.id]) // let the tick and the line play before the row moves down
    setTimeout(() => { db.items.update(item.id, { done: true }).finally(() => setLeaving(l => l.filter(x => x !== item.id))) }, 430)
  }
  async function step(item: Item, d: 1 | -1, el: Element | null) {
    await bump(section, item.name, d)
    if (d < 0 && !isActive(await db.items.get(item.id))) dropFromBasket(iconFor(item.name), el)
  }

  return (
    <div className="page flex flex-col gap-4">
      <header className="sticky top-0 z-[5] -mx-4 bg-black/90 px-4 pb-2 backdrop-blur-xl" style={{ paddingTop: 'max(10px, env(safe-area-inset-top))' }}>
        <div className="flex items-center justify-between gap-2">
          <TitleSwitch value={section} onChange={setSection} />
          <div className="flex gap-2">
            <button className="round" onClick={openImport} aria-label="Add prices from photo"><Camera size={20} /></button>
            <button className="round" onClick={() => setSharing(true)} aria-label="Share list"><Share size={20} /></button>
          </div>
        </div>
        {getShare() && <p className="mute text-xs">{sync || 'Shared list'}</p>}
      </header>

      {plan.baskets.length > 0 && (
        <button className="card pop-in p-4 text-left" onClick={openPlan}>
          <span className="flex items-center justify-between">
            <span><span className="mute block text-sm">Best shop{plan.baskets.length === 1 ? '' : 's'} today</span><Money cents={plan.total} className="block text-3xl font-bold tracking-tight" /></span>
            <ChevronRight className="mute" />
          </span>
          {plan.baskets.map(b => (
            <span key={b.shop.id} className="mt-3 flex items-center gap-3">
              <span className="flex shrink-0 -space-x-3">{b.lines.slice(0, 3).map(l => <Pic key={l.item.id} icon={iconFor(l.item.name)} size={34} />)}</span>
              <span className="min-w-0 flex-1 truncate font-semibold">{b.shop.name}<span className="mute block text-xs font-medium">{b.lines.length} item{b.lines.length === 1 ? '' : 's'}{b.delivery ? `, ${eur(b.delivery)} delivery` : ''}</span></span>
              <b>{eur(b.total)}</b>
            </span>
          ))}
        </button>
      )}
      {auto.errors.length > 0 && <p className="warn">{auto.errors.join(' · ')}</p>}
      {listed.length > 0 && !workerUrl() && <p className="warn">For automatic prices, type the Worker password in Settings.</p>}

      {ready && !listed.length && (
        <div className="pop-in flex flex-col items-center gap-2 py-12 text-center">
          <div className="hero"><Pic icon="bag" size={150} /></div>
          <p className="mt-2 text-xl font-bold">Nothing to buy</p>
          <p className="mute">Add groceries and the best shop shows up here.</p>
          <button className="btn mt-3 px-8" onClick={openShop}>Add groceries</button>
        </div>
      )}
      {todo.length > 0 && (
        <section>
          <div className="mb-2 flex items-center justify-between">
            <h2 className="text-[17px] font-semibold">To buy <span className="mute ml-1 text-sm font-medium">{todo.length}</span></h2>
            {workerUrl() && <button className="mute flex min-h-10 items-center gap-1.5 text-sm font-medium" disabled={auto.busy.length > 0} onClick={() => autoPrices(true)}>
              <RefreshCw size={15} className={auto.busy.length ? 'animate-spin' : ''} />{auto.busy.length ? 'Checking prices' : 'Check prices'}</button>}
          </div>
          <ul className="card overflow-hidden">{todo.map((i, n) => <Row key={i.id} item={i} n={n} best={where.get(i.id)} busy={auto.busy.includes(i.id)} leaving={leaving.includes(i.id)} onTick={tick} onOpen={setOpen} onStep={step} />)}</ul>
        </section>
      )}
      {bought.length > 0 && (
        <section>
          <div className="mb-2 flex items-center justify-between">
            <h2 className="mute text-[17px] font-semibold">Bought <span className="ml-1 text-sm font-medium">{bought.length}</span></h2>
            <button className="mute min-h-10 text-sm font-medium" onClick={() => bought.forEach(i => db.items.update(i.id, { onList: false, done: false }))}>Clear bought</button>
          </div>
          <ul className="card overflow-hidden">{bought.map((i, n) => <Row key={i.id} item={i} n={n} busy={false} leaving={false} onTick={tick} onOpen={setOpen} onStep={step} />)}</ul>
        </section>
      )}
      {open && <ItemSheet id={open} onClose={() => setOpen(null)} />}
      {sharing && <ShareSheet section={section} onClose={() => setSharing(false)} />}
    </div>
  )
}

type Best = ReturnType<typeof useSection>['where'] extends Map<string, infer T> ? T : never
function Row({ item, n, best, busy, leaving, onTick, onOpen, onStep }: {
  item: Item; n: number; best?: Best; busy: boolean; leaving: boolean
  onTick: (i: Item, el: Element) => void; onOpen: (id: string) => void; onStep: (i: Item, d: 1 | -1, el: Element | null) => void
}) {
  const row = useRef<HTMLLIElement>(null)
  const done = item.done || leaving
  const brand = item.brand && (item.brandMode === 'exact' ? `only ${item.brand}` : `${item.brand} or similar`)
  return (
    <li ref={row} className="row pop-in flex items-center gap-1 py-1.5 pr-2.5 pl-0.5" style={{ '--i': n } as React.CSSProperties} data-done={done} data-leaving={leaving}>
      <button className="tick" role="checkbox" aria-checked={done} aria-label={`Bought ${item.name}`} onClick={e => onTick(item, e.currentTarget)}><span><Check size={16} strokeWidth={3.4} /></span></button>
      <button className="flex min-h-14 min-w-0 flex-1 items-center gap-2 text-left" onClick={() => onOpen(item.id)}>
        <Pic icon={iconFor(item.name)} size={42} className="shrink-0" />
        <span className="min-w-0">
          <span className="block truncate font-semibold"><span className="strike">{item.name}</span></span>
          {brand && <span className="mute block truncate text-xs">{brand}</span>}
          {!item.done && (best
            ? <span className="mute block truncate text-[13px]"><b className="text-white">{eur(best.line.cost)}</b> {best.shop.name}{best.line.price.auto ? ' · auto' : ''}</span>
            : busy ? <span className="shimmer h-3 w-24" role="status" aria-label="Looking up the price" /> : <span className="mute block text-[13px]">No price found</span>)}
        </span>
      </button>
      {!item.done && <MiniStepper item={item} onStep={d => onStep(item, d, row.current)} />}
    </li>
  )
}
