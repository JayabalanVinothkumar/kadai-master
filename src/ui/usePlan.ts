import { useEffect, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, getMinSaving, onList } from '../lib/db'
import { DEFAULT_MIN_SAVING, planSection } from '../lib/planner'
import { onAuto, type AutoState } from '../lib/auto'
import { today } from '../lib/units'
import type { Section } from '../lib/types'

/** Items of one section and where to buy them, by the same rule as the Plan tab. */
export function useSection(section: Section) {
  const data = useLiveQuery(async () => {
    const [items, prices, shops, min] = await Promise.all([db.items.where('section').equals(section).toArray(), db.prices.toArray(), db.shops.where('section').equals(section).toArray(), getMinSaving()])
    return { section, items, prices, shops, min }
  }, [section])
  const [auto, setAuto] = useState<AutoState>({ busy: [], errors: [] })
  useEffect(() => onAuto(setAuto), [])
  const ready = data?.section === section ? data : undefined
  const items = ready?.items ?? [], prices = ready?.prices ?? [], shops = ready?.shops ?? []
  const { plan } = planSection(items.filter(i => onList(i) && !i.done), shops, prices, today(), ready?.min ?? DEFAULT_MIN_SAVING)
  const where = new Map(plan.baskets.flatMap(b => b.lines.map(l => [l.item.id, { line: l, shop: b.shop }] as const)))
  return { ready: !!ready, items, prices, shops, plan, where, auto }
}
