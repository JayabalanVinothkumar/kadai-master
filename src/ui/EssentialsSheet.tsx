import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { addItem, db, onList } from '../lib/db'
import { ESSENTIALS, type Essential } from '../lib/essentials'
import { SectionSwitch, Sheet } from './common'
import type { Item, Section } from '../lib/types'

export default function EssentialsSheet({ section, setSection, onClose }: { section: Section; setSection: (s: Section) => void; onClose: () => void }) {
  const items = useLiveQuery(() => db.items.where('section').equals(section).toArray(), [section]) ?? []
  const [filter, setFilter] = useState('')
  const find = (name: string) => items.find(i => i.name.toLowerCase() === name.toLowerCase())
  const catalog = ESSENTIALS[section]
  const known = new Set(catalog.flatMap(([, list]) => list.map(e => e[0].toLowerCase())))
  const asEntry = (i: Item): Essential => [i.name, i.qty, i.unit]

  const favs = items.filter(i => i.fav).map(asEntry)
  const groups: [string, Essential[]][] = [
    ['★ Favourites', favs],
    ['Your own items', items.filter(i => !i.fav && !known.has(i.name.toLowerCase())).map(asEntry)],
    ...catalog.map(([title, list]): [string, Essential[]] => [title, list.filter(e => !find(e[0])?.fav)]),
  ]

  async function toggle([name, qty, unit]: Essential) {
    const item = find(name)
    if (item && onList(item) && !item.done) await db.items.update(item.id, { onList: false })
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
      <p className="mute text-sm">Tap a name to put it on the list. Tap ☆ to keep it at the top.</p>
      {groups.map(([title, list]) => {
        const shown = list.filter(e => e[0].toLowerCase().includes(filter.trim().toLowerCase()))
        if (!shown.length) return null
        return (
          <section key={title} className="flex flex-col gap-2">
            <h3 className="font-bold">{title}</h3>
            <div className="grid grid-cols-2 gap-2">
              {shown.map(entry => {
                const item = find(entry[0])
                const picked = !!item && onList(item) && !item.done
                return (
                  <div key={entry[0]} className="card flex min-w-0 items-stretch overflow-hidden" style={picked ? { background: 'var(--leaf)', color: 'var(--leaf-ink)' } : undefined}>
                    <button className="min-h-11 min-w-0 flex-1 px-3 py-2 text-left text-sm font-semibold" aria-pressed={picked} onClick={() => toggle(entry)}>{picked ? '✓ ' : ''}{entry[0]}</button>
                    <button className="w-10 shrink-0 text-lg" aria-label={`${item?.fav ? 'Remove favourite' : 'Favourite'} ${entry[0]}`} onClick={() => star(entry)}>{item?.fav ? '★' : '☆'}</button>
                  </div>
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
