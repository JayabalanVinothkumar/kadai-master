import { Fragment, useEffect, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Camera, Search, ShoppingBasket, Star, X } from 'lucide-react'
import { addItem, db, onList, toggleKind } from '../lib/db'
import { amountText, bump, defaultFor, isActive } from '../lib/amount'
import { ESSENTIALS, type Essential } from '../lib/essentials'
import { iconFor } from '../lib/icons'
import { family, VARIANTS } from '../lib/variants'
import { eur } from '../lib/units'
import { MiniStepper, Pic, Stepper, TitleSwitch } from './common'
import { dropFromBasket, flyToBasket } from './motion'
import { useSection } from './usePlan'
import ItemSheet from './ItemSheet'
import KindChips from './KindChips'
import type { Item, Section } from '../lib/types'

const SHORT: Record<string, string> = { 'Dals and pulses': 'Dals', 'Rice and flour': 'Rice & flour', 'Fruit and vegetables': 'Fruit & veg', 'Dairy and eggs': 'Dairy' }
const kindsOf = (name: string) => VARIANTS[name] ?? []

export default function ShopView({ section, setSection, openImport, openList }: { section: Section; setSection: (s: Section) => void; openImport: () => void; openList: () => void }) {
  const { ready, items, where, auto } = useSection(section)
  const count = useLiveQuery(async () => (await db.items.toArray()).filter(isActive).length) ?? 0
  const [cat, setCat] = useState('All')
  const [text, setText] = useState('')
  const [open, setOpen] = useState('')
  const [sheet, setSheet] = useState<string | null>(null)
  const tiles = useRef<HTMLDivElement>(null)
  const chips = useRef<HTMLDivElement>(null)

  const catalog = ESSENTIALS[section]
  const find = (name: string) => items.find(i => i.name.toLowerCase() === name.toLowerCase())
  const known = new Set(catalog.flatMap(([, l]) => l.flatMap(e => [e[0], ...kindsOf(e[0]).map(v => v.name)])).map(n => n.toLowerCase()))
  const asEntry = (i: Item): Essential => [i.name, i.qty, i.unit]
  const own = items.filter(i => !known.has(i.name.toLowerCase())).sort((a, b) => a.name.localeCompare(b.name)).map(asEntry)
  const all = [...catalog.flatMap(([, l]) => l), ...own]
  const starred = (e: Essential) => [e[0], ...kindsOf(e[0]).map(v => v.name)].some(n => find(n)?.fav)
  const favs = all.filter(starred)

  const q = text.trim().toLowerCase()
  const groups: [string, Essential[]][] = q
    ? [['Results', all.filter(e => [e[0], ...kindsOf(e[0]).map(v => v.name)].some(n => n.toLowerCase().includes(q)) || e[0] === family(q)?.base)]]
    : [['Favourites', favs] as [string, Essential[]], ...catalog, ['My items', own] as [string, Essential[]]].filter(([t, l]) => l.length > 0 && (cat === 'All' || cat === t))
  const cats = ['All', ...(favs.length ? ['Favourites'] : []), ...catalog.map(c => c[0]), ...(own.length ? ['My items'] : [])]
  const isNew = q.length > 1 && !all.some(e => e[0].toLowerCase() === q) && !known.has(q)

  useEffect(() => { if (cat !== 'All' && !cats.includes(cat)) setCat('All') })
  useEffect(() => { chips.current?.querySelector('[aria-pressed="true"]')?.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' }) }, [cat])
  const go = (c: string) => { setCat(c); setOpen(''); scrollTo({ top: 0 }) }

  const picOf = (el: Element | null) => el?.closest('.product')?.querySelector('.tile .pic')
  const step = (name: string, d: 1 | -1, el: Element | null) => {
    const icon = iconFor(name)
    if (d > 0) flyToBasket(picOf(el), icon); else dropFromBasket(icon, picOf(el))
    return bump(section, name, d)
  }

  /** what the tile of a product stands for right now: the product itself, one kind, or several */
  const chosen = (name: string) => [name, ...kindsOf(name).map(v => v.name)].map(find).filter(isActive)

  async function more(key: string, name: string, el: HTMLElement | null) {
    const on = chosen(name)
    if (on.length > 1) { setOpen(open === key ? '' : key); return } // several kinds: each has its own amount below
    if (!on.length && kindsOf(name).length) setOpen(key)
    await step(on[0]?.name ?? name, 1, el)
  }
  async function less(key: string, name: string, el: HTMLElement | null) {
    const on = chosen(name)
    if (on.length > 1) { setOpen(open === key ? '' : key); return }
    if (!on.length) return
    await step(on[0].name, -1, el)
    if (!isActive(await db.items.get(on[0].id))) setOpen('')
  }
  async function pickKind(base: string, name: string, el: Element) {
    const on = isActive(find(name))
    if (on) dropFromBasket(iconFor(name), el); else flyToBasket(el.querySelector('.pic'), iconFor(name))
    await toggleKind(section, base, name, defaultFor(section, base) ?? {})
  }
  async function details(name: string) {
    const item = chosen(name)[0] ?? find(name)
    setSheet(item?.id ?? await addItem(section, name, { ...defaultFor(section, name), onList: false }))
  }
  async function star(e: Essential) {
    const names = [e[0], ...kindsOf(e[0]).map(v => v.name)].map(find).filter((i): i is Item => !!i?.fav)
    if (names.length) for (const i of names) await db.items.update(i.id, { fav: false })
    else { const i = find(e[0]); if (i) await db.items.update(i.id, { fav: true }); else await addItem(section, e[0], { qty: e[1], unit: e[2], fav: true, onList: false }) }
  }

  const tile = (group: string, e: Essential, n: number) => {
    const [name, qty, unit] = e, key = `${group}/${name}`, on = chosen(name), kinds = kindsOf(name)
    const priced = on.map(i => where.get(i.id)).filter(x => !!x)
    const total = priced.reduce((s, x) => s + x.line.cost, 0), shops = [...new Set(priced.map(x => x.shop.name))]
    const labels = kinds.filter(k => on.some(i => i.name.toLowerCase() === k.name.toLowerCase())).map(k => k.label)
    const icon = iconFor(on.length === 1 ? on[0].name : name), fav = starred(e)
    const size = unit === 'pc' ? '' : amountText(qty, unit)
    return (
      <Fragment key={key}>
        <div className="product pop-in flex flex-col gap-[7px]" style={{ '--i': n } as React.CSSProperties}>
          <div className="card tile">
            <button type="button" className="open" onClick={() => details(name)} aria-label={`${name}, details`}>
              <span className="pr-7 text-[15px] leading-tight font-semibold">{name}</span>
              <span className="mute mt-0.5 max-w-[70%] truncate text-xs">{labels.length ? labels.join(', ') : size || (kinds.length ? `${kinds.length} kinds` : '1 pack')}</span>
              <span className="mt-auto max-w-[58%]">
                {priced.length > 0 ? <><span className="block text-[17px] font-bold">{eur(total)}</span><span className="mute block truncate text-xs">{shops.length === 1 ? shops[0] : `${shops.length} shops`}</span></>
                  : on.length > 0 && (on.some(i => auto.busy.includes(i.id)) ? <span className="shimmer h-4 w-14" role="status" aria-label="Looking up the price" /> : <span className="mute block text-xs">No price yet</span>)}
              </span>
              <Pic icon={icon} size={96} />
            </button>
            <button type="button" className="fav" aria-pressed={fav} aria-label={`Favourite ${name}`} onClick={() => star(e)}><Star key={String(fav)} size={17} className={fav ? 'pop-num' : ''} fill={fav ? 'currentColor' : 'none'} /></button>
          </div>
          <Buttons name={name} amount={on.length > 1 ? `${on.length} kinds` : on.length ? amountText(on[0].qty, on[0].unit) : ''} onMore={el => more(key, name, el)} onLess={el => less(key, name, el)} />
        </div>
        {open === key && on.length > 0 && kinds.length > 0 && (
          <div className="card unfold col-span-2 flex flex-col gap-3 p-4">
            <span className="flex items-center justify-between font-semibold">Which {name.toLowerCase()}?
              <button type="button" className="mute -my-2 grid h-10 w-10 place-items-center" aria-label="Close kinds" onClick={() => setOpen('')}><X size={18} /></button></span>
            <KindChips base={name} isOn={k => isActive(find(k))} onPick={(k, el) => pickKind(name, k, el)} />
            {on.length > 1 && on.map(i => (
              <div key={i.id} className="flex items-center gap-2"><Pic icon={iconFor(i.name)} size={34} /><span className="flex-1 font-semibold">{i.name}</span><MiniStepper item={i} onStep={d => bump(section, i.name, d)} /></div>
            ))}
          </div>
        )}
      </Fragment>
    )
  }

  return (
    <div className="page">
      <header className="sticky top-0 z-[5] -mx-4 bg-black/90 px-4 backdrop-blur-xl" style={{ paddingTop: 'max(10px, env(safe-area-inset-top))' }}>
        <div className="flex items-center justify-between">
          <TitleSwitch value={section} onChange={s => { setSection(s); setCat('All'); setOpen('') }} />
          <button type="button" className="round relative" data-basket onClick={openList} aria-label={`Shopping list, ${count} items`}>
            <ShoppingBasket size={22} />
            {count > 0 && <span key={count} className="count pop-num absolute -right-1 -bottom-0.5" style={{ boxShadow: '0 0 0 3px #000' }}>{count}</span>}
          </button>
        </div>
        <div className="mt-3 flex gap-2">
          <label className="relative flex-1">
            <Search size={19} className="mute absolute top-1/2 left-4 -translate-y-1/2" />
            <input className="field" style={{ minHeight: 50, borderRadius: 18, paddingLeft: 44, paddingRight: 44, background: 'var(--card)' }} placeholder="Search or add groceries" aria-label="Search or add groceries" enterKeyHint="search" autoComplete="off" value={text} onChange={e => { setText(e.target.value); setOpen('') }} />
            {text && <button type="button" className="mute absolute top-0 right-0 grid h-full w-12 place-items-center" aria-label="Clear search" onClick={() => setText('')}><X size={18} /></button>}
          </label>
          <button type="button" className="round" style={{ width: 50, height: 50, borderRadius: 18 }} onClick={openImport} aria-label="Add prices from photo"><Camera size={21} /></button>
        </div>
        {q ? <div className="h-3" /> : (
          <div className="cats" ref={chips}>
            {cats.map(c => <button key={c} type="button" aria-pressed={c === cat} onClick={() => go(c)}>{c === 'Favourites' ? '★ ' : ''}{SHORT[c] ?? c}</button>)}
          </div>
        )}
      </header>

      {ready && (
        <div ref={tiles} key={`${section}/${q ? 'search' : cat}`} className="flex flex-col gap-7 pt-2">
          {isNew && (
            <div className="product flex flex-col gap-[7px]">
              <div className="card tile" style={{ height: 112 }}>
                <span className="open"><span className="mute text-xs">New item</span><span className="mt-1 max-w-[68%] text-lg leading-tight font-semibold break-words">{text.trim()}</span><Pic icon={iconFor(q)} size={92} /></span>
              </div>
              <Buttons name={text.trim()} amount="" onMore={el => { step(text.trim(), 1, el); setText('') }} onLess={() => {}} />
            </div>
          )}
          {groups.map(([title, list]) => list.length > 0 && (
            <section key={title}>
              <h2 className="mb-3 text-[17px] font-semibold">{title} <span className="mute ml-1 text-sm font-medium">{list.length} item{list.length === 1 ? '' : 's'}</span></h2>
              <div className="tiles">{list.map((e, n) => tile(title, e, n))}</div>
            </section>
          ))}
          {q && !isNew && !groups[0][1].length && <p className="mute py-8 text-center">Type at least two letters.</p>}
        </div>
      )}
      {sheet && <ItemSheet id={sheet} onClose={() => setSheet(null)} />}
    </div>
  )
}

/** Stepper that also tells where it sits, so the right picture can fly. */
function Buttons({ name, amount, onMore, onLess }: { name: string; amount: string; onMore: (el: HTMLElement | null) => void; onLess: (el: HTMLElement | null) => void }) {
  const ref = useRef<HTMLDivElement>(null)
  return <div ref={ref}><Stepper name={name} amount={amount} onMore={() => onMore(ref.current)} onLess={() => onLess(ref.current)} /></div>
}
