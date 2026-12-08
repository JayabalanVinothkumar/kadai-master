// Strict matching for prices that are added without asking. Better no price than a wrong one.
import { findGroup, namesFor } from './synonyms'
import { family } from './variants'

const clean = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()

// words that turn a basic grocery into a different product
const BLOCK = ['wurst', 'salami', 'suppe', 'soup', 'sauce', 'soße', 'chips', 'kuchen', 'röst', 'lauch', 'frühling', 'zwiebelring', 'onion ring',
  'getrocknet', 'süßkartoffel', 'sweet potato', 'eingelegt', 'mariniert', 'saft', 'juice', 'sirup', 'likör', 'schoko', 'praline', 'pizza', 'kartoffelsalat', 'gurkensalat', 'tomatensalat',
  'aufstrich', 'passiert', 'stückig', 'geschält', 'tomatenmark', 'kokos', 'coconut', 'buttermilch', 'kondens', 'hafer', 'mandel', 'soja', 'erdnuss', 'peanut',
  'überraschung', 'oster', 'milchreis', 'gewürz', 'flour', 'mehl', 'powder', 'batter', 'snack', 'mix', 'paste', 'pickle', 'ready', 'namkeen', 'fried',
  'roasted', 'masala', 'chutney', 'seed', 'mysore pak', 'ladoo', 'laddu', 'biscuit', 'cookie', 'rusk', 'murukku', 'papad', 'vada', 'noodle', 'instant', 'flavour', 'soap']

const SEEDY = ['cumin', 'jeera', 'fenugreek', 'mustard']

// German puts the main word last: "Speisezwiebeln" is an onion, "Zwiebelmettwurst" is not
const named = (words: string[], name: string, compound: boolean) => {
  const parts = name.split(' ')
  if (parts.length > 1) return parts.every(p => words.includes(p))
  return words.some(w => w === name || w === `${name}s` || (compound && w.endsWith(name)))
}
// short words must stand alone ("rot", "bio"); longer ones may sit inside a compound
const says = (t: string, q: string) => (q.length >= 4 || q.includes(' ') ? ` ${t} `.includes(q.includes(' ') ? ` ${q} ` : q) : ` ${t} `.includes(` ${q} `))
const blocked = (t: string, wanted: string) => BLOCK.some(b => t.includes(b) && !wanted.includes(b) && !(b === 'seed' && SEEDY.some(s => wanted.includes(s))))

export function isMatch(title: string, itemName: string): boolean {
  const t = clean(title), words = t.split(' ')
  const fam = family(itemName), kind = fam?.kind
  if (kind?.own) {
    if (blocked(t, kind.own.join(' | '))) return false
    return kind.own.some(n => named(words, clean(n), n.length >= 5)) && !kind.not?.some(q => says(t, q))
  }
  const base = kind ? fam!.base : itemName.trim()
  const names = namesFor(base).map(clean)
  const german = new Set(findGroup(base)?.de ?? [])
  if (blocked(t, [...names, ...(kind?.has ?? [])].join(' | '))) return false
  if (!names.some(n => named(words, n, german.has(n)))) return false
  return !kind || (kind.has!.some(q => says(t, q)) && !kind.not?.some(q => says(t, q)))
}
