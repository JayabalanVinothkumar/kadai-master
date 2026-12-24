import { useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Minus, Plus, X } from 'lucide-react'
import type { Item, Price, Section } from '../lib/types'
import { amountText } from '../lib/amount'
import { iconUrl } from '../lib/icons'
import { STALE_DAYS, ageDays } from '../lib/planner'
import { eur, today } from '../lib/units'

export const Pic = ({ icon, size, className = '' }: { icon: string; size: number; className?: string }) =>
  <img className={`pic ${className}`} src={iconUrl(icon)} alt="" width={size} height={size} style={{ width: size, height: size }} draggable={false} />

export function Seg<T extends string>({ value, options, onChange, label }: { value: T; options: [T, string][]; onChange: (v: T) => void; label: string }) {
  return (
    <div className="seg" role="group" aria-label={label}>
      {options.map(([v, text]) => <button type="button" key={v} aria-pressed={v === value} onClick={() => onChange(v)}>{text}</button>)}
    </div>
  )
}
export const SectionSwitch = ({ value, onChange }: { value: Section; onChange: (s: Section) => void }) =>
  <Seg label="Section" value={value} onChange={onChange} options={[['indian', 'Indian'], ['german', 'German']]} />

/** The page title is also the switch between the two kinds of shops. */
export const TitleSwitch = ({ value, onChange }: { value: Section; onChange: (s: Section) => void }) => (
  <h1 className="flex min-w-0 gap-4 text-[28px] font-bold tracking-tight">
    {(['indian', 'german'] as const).map(s => (
      <button key={s} type="button" aria-pressed={value === s} className="min-h-11" style={{ color: value === s ? 'var(--ink)' : '#5c5c63' }} onClick={() => onChange(s)}>{s === 'indian' ? 'Indian' : 'German'}</button>
    ))}
  </h1>
)

/** One + that splits into − and + once the item is on the list. */
export function Stepper({ name, amount, onMore, onLess }: { name: string; amount: string; onMore: () => void; onLess: () => void }) {
  const on = amount !== ''
  return (
    <div className="step" data-on={on}>
      <button type="button" className="less" aria-label={`Less ${name}`} aria-hidden={!on} tabIndex={on ? 0 : -1} disabled={!on} onClick={onLess}><Minus size={20} /></button>
      <button type="button" className="more" aria-label={on ? `More ${name}` : `Add ${name}`} onClick={onMore}>
        <Plus size={21} strokeWidth={2.4} />
        {on && <span key={amount} className="amount pop-num">{amount}</span>}
      </button>
    </div>
  )
}
export function MiniStepper({ item, onStep }: { item: Item; onStep: (d: 1 | -1) => void }) {
  const amount = amountText(item.qty, item.unit)
  return (
    <div className="mini">
      <button type="button" aria-label={`Less ${item.name}`} onClick={() => onStep(-1)}><Minus size={17} /></button>
      <span key={amount} className="pop-num">{amount}</span>
      <button type="button" aria-label={`More ${item.name}`} onClick={() => onStep(1)}><Plus size={17} /></button>
    </div>
  )
}

/** Money that counts to its new value */
export function Money({ cents, className }: { cents: number; className?: string }) {
  const [shown, setShown] = useState(cents)
  const last = useRef(cents)
  useEffect(() => {
    const from = last.current, start = performance.now()
    if (from === cents) return
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) { last.current = cents; setShown(cents); return }
    let id = requestAnimationFrame(function tick(now) {
      const p = Math.min(1, Math.max(0, (now - start) / 500)), v = Math.round(from + (cents - from) * (1 - (1 - p) ** 3))
      last.current = v; setShown(v)
      if (p < 1) id = requestAnimationFrame(tick)
    })
    return () => cancelAnimationFrame(id)
  }, [cents])
  return <span className={className} style={{ fontVariantNumeric: 'tabular-nums' }}>{eur(shown)}</span>
}

export function Sheet({ title, onClose, children, icon }: { title: string; onClose: () => void; children: ReactNode; icon?: string }) {
  const [gone, setGone] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const drag = useRef<{ y: number; t: number } | null>(null)
  const close = () => { if (gone) return; setGone(true); setTimeout(onClose, 230) }
  const pull = (y: number) => { if (box.current) { box.current.style.transition = 'none'; box.current.style.transform = `translateY(${Math.max(0, y)}px)` } }
  const release = (y: number) => {
    const d = drag.current; drag.current = null
    if (!d || !box.current) return
    const by = y - d.y, fast = by / Math.max(1, performance.now() - d.t) > .6
    box.current.style.transition = ''
    if (by > 130 || (by > 25 && fast)) close()
    else box.current.style.transform = ''
  }
  return createPortal(
    <>
      <div className="veil" data-gone={gone} onClick={close} />
      <div ref={box} className="sheet" data-gone={gone} role="dialog" aria-modal="true" aria-label={title} onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); close() } }}>
        <div className="relative flex shrink-0 touch-none items-center justify-between gap-3 px-4 pt-5 pb-2"
          onPointerDown={e => { if ((e.target as Element).closest('button')) return; drag.current = { y: e.clientY, t: performance.now() }; e.currentTarget.setPointerCapture(e.pointerId) }}
          onPointerMove={e => drag.current && pull(e.clientY - drag.current.y)} onPointerUp={e => release(e.clientY)} onPointerCancel={e => release(e.clientY)}>
          <span className="absolute top-2 left-1/2 h-1 w-10 -translate-x-1/2 rounded-full bg-[#48484d]" />
          <h2 className="min-w-0 truncate text-2xl font-bold tracking-tight">{title}</h2>
          <button className="round" style={{ background: 'var(--card2)', width: 42, height: 42 }} aria-label="Close" onClick={close}><X size={20} /></button>
        </div>
        <div className="body">
          {icon && <div key={icon} className="hero mx-auto shrink-0"><Pic icon={icon} size={128} /></div>}
          {children}
        </div>
      </div>
    </>, document.body)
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
