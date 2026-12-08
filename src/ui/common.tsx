import type { ReactNode } from 'react'
import type { Price, Section } from '../lib/types'
import { STALE_DAYS, ageDays } from '../lib/planner'
import { today } from '../lib/units'

export function Seg<T extends string>({ value, options, onChange, label }: { value: T; options: [T, string][]; onChange: (v: T) => void; label: string }) {
  return (
    <div className="seg" role="group" aria-label={label}>
      {options.map(([v, text]) => <button type="button" key={v} aria-pressed={v === value} onClick={() => onChange(v)}>{text}</button>)}
    </div>
  )
}
export const SectionSwitch = ({ value, onChange }: { value: Section; onChange: (s: Section) => void }) =>
  <Seg label="Section" value={value} onChange={onChange} options={[['indian', 'Indian'], ['german', 'German']]} />

export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return (
    <div className="fixed inset-0 z-20 overflow-y-auto" style={{ background: 'var(--bg)' }} role="dialog" aria-label={title}>
      <div className="mx-auto max-w-lg px-4 pb-16" style={{ paddingTop: 'max(12px, env(safe-area-inset-top))' }}>
        <div className="flex items-center justify-between gap-3 py-2">
          <h2 className="text-xl font-bold">{title}</h2>
          <button className="ghost" onClick={onClose}>Close</button>
        </div>
        <div className="flex flex-col gap-3">{children}</div>
      </div>
    </div>
  )
}
const SOURCE = { manual: 'typed in', search: 'shop search', offers: 'offer page', photo: 'photo', ebon: 'eBon' }
export const shortDate = (d: string) => `${Number(d.slice(8))}.${Number(d.slice(5, 7))}.`

export function PriceTags({ p }: { p: Price }) {
  const stale = ageDays(p.date, today()) > STALE_DAYS
  return (
    <span className="flex flex-wrap gap-1">
      {p.auto && <span className="chip">auto match</span>}
      <span className="chip">{p.type === 'app' ? 'app only' : p.type}</span>
      <span className="chip">{SOURCE[p.source]} · {shortDate(p.date)}</span>
      {p.validTo && <span className="chip">until {shortDate(p.validTo)}</span>}
      {stale && <span className="chip" style={{ color: 'var(--warn-ink)', background: 'var(--warn-bg)' }}>stale</span>}
    </span>
  )
}
