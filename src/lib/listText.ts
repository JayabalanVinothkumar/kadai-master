// Plain-text list, for sending by message and pasting back in. Needs no server.
import type { Item, Section, Unit } from './types'

const amount = (i: Pick<Item, 'qty' | 'unit'>) => (i.unit === 'pc' ? (i.qty === 1 ? '' : `${i.qty} packs`) : `${i.qty} ${i.unit}`)

export function toText(items: Item[]): string {
  const open = items.filter(i => i.onList !== false && !i.done)
  const block = (section: Section, title: string) => {
    const lines = open.filter(i => i.section === section)
      .map(i => `- ${i.name}${[amount(i), i.brand].filter(Boolean).length ? ` (${[amount(i), i.brand].filter(Boolean).join(', ')})` : ''}`)
    return lines.length ? `\n${title}:\n${lines.join('\n')}` : ''
  }
  return `Shopping list${block('indian', 'Indian')}${block('german', 'German')}`
}

export interface Line { section: Section; name: string; qty?: number; unit?: Unit; brand?: string }
export function fromText(text: string, fallback: Section): Line[] {
  let section = fallback
  const out: Line[] = []
  for (const raw of text.split(/\r?\n/)) {
    let line = raw.replace(/^\s*(?:[-•*☐□]|\[[ xX]?\]|\d+[.)])\s*/, '').trim()
    if (!line || /^shopping list$/i.test(line) || /https?:\/\//i.test(line)) continue
    const head = line.match(/^(indian|german)\s*:?$/i)
    if (head) { section = head[1].toLowerCase() as Section; continue }
    const row: Line = { section, name: line }
    const extra = line.match(/^(.*?)\s*\(([^()]*)\)$/)
    if (extra) {
      row.name = extra[1].trim()
      for (const part of extra[2].split(', ')) {
        const m = part.trim().match(/^(\d+(?:[.,]\d+)?)\s*(kg|l|packs?)$/i)
        if (m) { row.qty = parseFloat(m[1].replace(',', '.')); row.unit = /pack/i.test(m[2]) ? 'pc' : (m[2].toLowerCase() as Unit) }
        else if (part.trim()) row.brand = part.trim()
      }
    }
    if (row.name) out.push(row)
  }
  return out
}
