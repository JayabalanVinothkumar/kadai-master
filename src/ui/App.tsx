import { useEffect, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { getShare, syncNow } from '../lib/sync'
import { autoPrices } from '../lib/auto'
import { onList } from '../lib/db'
import ListView from './ListView'
import PlanView from './PlanView'
import SettingsView from './SettingsView'
import ImportSheet from './ImportSheet'
import { refreshApproved, workerUrl } from '../lib/prices'
import { db } from '../lib/db'
import { ageDays } from '../lib/planner'
import { today } from '../lib/units'
import type { Section } from '../lib/types'

type Tab = 'list' | 'plan' | 'settings'

export default function App() {
  const [tab, setTab] = useState<Tab>('list')
  const [section, setSection] = useState<Section>('indian')
  const [importing, setImporting] = useState(false)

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
    <div className="mx-auto max-w-lg px-4 pb-24" style={{ paddingTop: 'max(12px, env(safe-area-inset-top))' }}>
      {tab === 'list' && <ListView section={section} setSection={setSection} openImport={() => setImporting(true)} openPlan={() => setTab('plan')} />}
      {tab === 'plan' && <PlanView />}
      {tab === 'settings' && <SettingsView />}
      {importing && <ImportSheet section={section} onClose={() => setImporting(false)} />}
      <nav className="fixed inset-x-0 bottom-0 z-10 border-t" style={{ background: 'var(--card)', borderColor: 'var(--line)', paddingBottom: 'env(safe-area-inset-bottom)' }}>
        <div className="mx-auto flex max-w-lg">
          {([['list', 'List'], ['plan', 'Plan'], ['settings', 'Settings']] as [Tab, string][]).map(([id, label]) => (
            <button key={id} className={`flex-1 py-4 font-semibold ${tab === id ? 'leaf' : 'mute'}`} aria-current={tab === id ? 'page' : undefined} onClick={() => setTab(id)}>{label}</button>
          ))}
        </div>
      </nav>
    </div>
  )
}
