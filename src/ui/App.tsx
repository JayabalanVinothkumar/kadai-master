import { useEffect, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { getShare, syncNow } from '../lib/sync'
import { autoPrices } from '../lib/auto'
import { onList } from '../lib/db'
import { Settings, ShoppingBasket, Store, Tag } from 'lucide-react'
import { isActive } from '../lib/amount'
import ShopView from './ShopView'
import ListView from './ListView'
import PlanView from './PlanView'
import SettingsView from './SettingsView'
import ImportSheet from './ImportSheet'
import { refreshApproved, workerUrl } from '../lib/prices'
import { db } from '../lib/db'
import { ageDays } from '../lib/planner'
import { today } from '../lib/units'
import type { Section } from '../lib/types'

type Tab = 'shop' | 'list' | 'plan' | 'settings'
const TABS = [['shop', 'Shop', Store], ['list', 'List', ShoppingBasket], ['plan', 'Plan', Tag], ['settings', 'Settings', Settings]] as const

export default function App() {
  const [tab, setTab] = useState<Tab>('shop')
  const [section, setSection] = useState<Section>('indian')
  const [importing, setImporting] = useState(false)
  const count = useLiveQuery(async () => (await db.items.toArray()).filter(isActive).length) ?? 0
  const go = (t: Tab) => { setTab(t); scrollTo({ top: 0 }) }

  // shared list: sync on opening, every 20 s while open, and shortly after each change
  const changed = useLiveQuery(async () => (await db.items.toArray()).map(i => `${i.id}:${i.updatedAt}`).join())
  useEffect(() => {
    const t = setTimeout(() => syncNow(), 1000)
    return () => clearTimeout(t)
  }, [changed])
  // prices: look them up as soon as something is put on the list
  const wanted = useLiveQuery(async () => (await db.items.toArray()).filter(i => onList(i) && !i.done).map(i => [i.id, i.name, i.brand, i.brandMode, i.unit].join()).join(';'))
  useEffect(() => {
    const t = setTimeout(() => autoPrices().catch(() => {}), 600)
    return () => clearTimeout(t)
  }, [wanted, tab])

  useEffect(() => {
    const tick = () => { if (document.visibilityState === 'visible' && getShare()) syncNow() }
    const timer = setInterval(tick, 20000)
    document.addEventListener('visibilitychange', tick)
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', tick) }
  }, [])

  useEffect(() => {
    navigator.storage?.persist?.()
    // weekly price refresh, only when a Worker is set up
    db.settings.get('lastRefresh').then(last => {
      if (workerUrl() && navigator.onLine && (!last || ageDays(String(last.value), today()) >= 7)) refreshApproved(() => {}).catch(() => {})
    })
  }, [])

  return (
    <div className="mx-auto max-w-lg px-4 pb-36">
      {tab === 'shop' && <ShopView section={section} setSection={setSection} openImport={() => setImporting(true)} openList={() => go('list')} />}
      {tab === 'list' && <ListView section={section} setSection={setSection} openImport={() => setImporting(true)} openPlan={() => go('plan')} openShop={() => go('shop')} />}
      {tab === 'plan' && <PlanView />}
      {tab === 'settings' && <SettingsView />}
      {importing && <ImportSheet section={section} onClose={() => setImporting(false)} />}
      <nav className="dock" aria-label="Main">
        <span className="blob" style={{ transform: `translateX(${TABS.findIndex(t => t[0] === tab) * 100}%)` }} />
        {TABS.map(([id, label, Icon]) => (
          <button key={id} aria-current={tab === id ? 'page' : undefined} onClick={() => go(id)} {...(id === 'list' && tab !== 'shop' ? { 'data-basket': true } : {})}>
            <Icon size={21} />{label}
            {id === 'list' && count > 0 && tab !== 'shop' && <span key={count} className="count pop-num">{count}</span>}
          </button>
        ))}
      </nav>
    </div>
  )
}
