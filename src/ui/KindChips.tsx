import { VARIANTS } from '../lib/variants'

export default function KindChips({ base, isOn, onPick }: { base: string; isOn: (name: string) => boolean; onPick: (name: string) => void }) {
  const choices = [{ label: 'Any', name: base }, ...(VARIANTS[base] ?? [])]
  return (
    <div className="flex flex-wrap gap-2">
      {choices.map(c => {
        const on = isOn(c.name)
        return (
          <button key={c.name} type="button" aria-pressed={on} className="ghost text-sm"
            style={on ? { background: 'var(--leaf)', color: 'var(--leaf-ink)' } : undefined} onClick={() => onPick(c.name)}>{c.label}</button>
        )
      })}
    </div>
  )
}
