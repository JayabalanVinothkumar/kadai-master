import { Fragment, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { addItem, db, onList, toggleKind } from '../lib/db'
import { ESSENTIALS, type Essential } from '../lib/essentials'
import { VARIANTS } from '../lib/variants'
import KindChips from './KindChips'
import { SectionSwitch, Sheet } from './common'
import type { Item, Section } from '../lib/types'

export default function EssentialsSheet({ section, setSection, onClose }: { section: Section; setSection: (s: Section) => void; onClose: () => void }) {
  const items = useLiveQuery(() => db.items.where('section').equals(section).toArray(), [section]) ?? []
  const [filter, setFilter] = useState('')
  const find = (name: string) => items.find(i => i.name.toLowerCase() === name.toLowerCase())
  const catalog = ESSENTIALS[section]
  const [open, setOpen] = useState('')
  const kindsOf = (name: string) => VARIANTS[name] ?? []
  const known = new Set(catalog.flatMap(([, list]) => list.flatMap(e => [e[0], ...kindsOf(e[0]).map(v => v.name)])).map(n => n.toLowerCase()))
  const asEntry = (i: Item): Essential => [i.name, i.qty, i.unit]

  // a starred kind is shown inside its starred product
  const inFavProduct = new Set(catalog.flatMap(([, list]) => list.filter(e => find(e[0])?.fav).flatMap(e => kindsOf(e[0]).map(v => v.name.toLowerCase()))))
  const favs = items.filter(i => i.fav && !inFavProduct.has(i.name.toLowerCase())).map(i => catalog.flatMap(([, l]) => l).find(e => e[0].toLowerCase() === i.name.toLowerCase()) ?? asEntry(i))
  const groups: [string, Essential[]][] = [
    ['★ Favourites', favs],
    ['Your own items', items.filter(i => !i.fav && !known.has(i.name.toLowerCase())).map(asEntry)],
    ...catalog.map(([title, list]): [string, Essential[]] => [title, list.filter(e => !find(e[0])?.fav)]),
  ]

  const active = (name: string) => { const i = find(name); return !!i && onList(i) && !i.done }
  const chosen = (name: string) => kindsOf(name).filter(v => active(v.name)).map(v => v.label)

  async function toggle([name, qty, unit]: Essential) {
    if (kindsOf(name).length) {
      // first tap puts the product on the list and shows its kinds
      if (open === name) { setOpen(''); return }
      setOpen(name)
      if (!active(name) && !chosen(name).length) await toggleKind(section, name, name, { qty, unit })
      return
    }
    const item = find(name)
    if (item && active(name)) await db.items.update(item.id, { onList: false })
    else await addItem(section, name, item ? {} : { qty, unit })
  }
  async function star([name, qty, unit]: Essential) {
    const item = find(name)
    if (item) await db.items.update(item.id, { fav: !item.fav })
    else await addItem(section, name, { qty, unit, fav: true, onList: false })
  }

  return (
    <Sheet title="Essentials" onClose={onClose}>
      <SectionSwitch value={section} onChange={setSection} />
      <input className="field" placeholder="Search" aria-label="Search essentials" value={filter} onChange={e => setFilter(e.target.value)} />
      <p className="mute text-sm">Tap a name to put it on the list. ▾ then lets you choose the kind. Tap ☆ to keep it at the top.</p>
      {groups.map(([title, list]) => {
        const q = filter.trim().toLowerCase()
        const shown = list.filter(e => [e[0], ...kindsOf(e[0]).map(v => v.name)].some(n => n.toLowerCase().includes(q)))
        if (!shown.length) return null
        return (
          <section key={title} className="flex flex-col gap-2">
            <h3 className="font-bold">{title}</h3>
            <div className="grid grid-cols-2 gap-2">
              {shown.map(entry => {
                const item = find(entry[0])
                const kinds = chosen(entry[0])
                const picked = active(entry[0]) || kinds.length > 0
                const hasKinds = kindsOf(entry[0]).length > 0
                return (
                  <Fragment key={entry[0]}>
                    <div className="card flex min-w-0 items-stretch overflow-hidden" style={picked ? { background: 'var(--leaf)', color: 'var(--leaf-ink)' } : undefined}>
                      <button className="min-h-11 min-w-0 flex-1 px-3 py-2 text-left text-sm font-semibold" aria-pressed={picked} aria-expanded={hasKinds ? open === entry[0] : undefined} onClick={() => toggle(entry)}>
                        {picked ? '✓ ' : ''}{entry[0]}{hasKinds ? ' ▾' : ''}
                        {kinds.length > 0 && <span className="block text-xs font-normal">{kinds.join(', ')}</span>}
                      </button>
                      <button className="w-10 shrink-0 text-lg" aria-label={`${item?.fav ? 'Remove favourite' : 'Favourite'} ${entry[0]}`} onClick={() => star(entry)}>{item?.fav ? '★' : '☆'}</button>
                    </div>
                    {hasKinds && open === entry[0] && (
                      <div className="card col-span-2 flex flex-col gap-2 p-3">
                        <span className="mute text-xs font-semibold">WHICH {entry[0].toUpperCase()}?</span>
                        <KindChips base={entry[0]} isOn={active} onPick={name => toggleKind(section, entry[0], name, { qty: entry[1], unit: entry[2] })} />
                      </div>
                    )}
                  </Fragment>
                )
              })}
            </div>
          </section>
        )
      })}
      <button className="btn sticky bottom-4" onClick={onClose}>Done</button>
    </Sheet>
  )
}
