import { VARIANTS } from '../lib/variants'
import { iconFor } from '../lib/icons'
import { Pic } from './common'

export default function KindChips({ base, isOn, onPick }: { base: string; isOn: (name: string) => boolean; onPick: (name: string, el: HTMLElement) => void }) {
  const choices = [{ label: 'Any', name: base }, ...(VARIANTS[base] ?? [])]
  return (
    <div className="flex flex-wrap gap-2">
      {choices.map((c, i) => (
        <button key={c.name} type="button" aria-pressed={isOn(c.name)} className="kind pop-in" style={{ '--i': i } as React.CSSProperties} onClick={e => onPick(c.name, e.currentTarget)}>
          <Pic icon={iconFor(c.name)} size={26} />{c.label}
        </button>
      ))}
    </div>
  )
}
