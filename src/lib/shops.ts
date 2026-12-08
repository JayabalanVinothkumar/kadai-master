import type { Shop } from './types'

const walk = (id: string, name: string, section: Shop['section'], auto: Shop['auto'] = 'none'): Shop =>
  ({ id, name, section, online: false, fee: 0, freeFrom: 0, frozenFee: 0, auto })

const guess = 'The delivery fee is a guess. Check at checkout and correct it in Settings.'
const online = (id: string, name: string, fee: number, freeFrom: number, note?: string): Shop =>
  ({ id, name, section: 'indian', online: true, fee, freeFrom, frozenFee: 0, checked: note ? undefined : '2026-12-08', auto: 'ucp', note })

// added 8 Dec 2026; phones that already have the app get them on update
export const MORE_SHOPS: Shop[] = [
  online('littleindia', 'Little India', 599, 3999),
  online('zora-online', 'Zora online', 500, 4900),
  online('anuhita', 'AnuHita', 499, 3999, guess),
  online('indiansupermarkt', 'IndianSupermarkt', 499, 3899, guess),
  online('nammamarkt', 'Namma Markt', 499, 4999, guess),
]

export const DEFAULT_SHOPS: Shop[] = [
  { id: 'jamoona', name: 'Jamoona', section: 'indian', online: true, fee: 499, freeFrom: 3900, frozenFee: 399, checked: '2026-12-08', auto: 'ucp', note: 'Cooling pack for frozen items does not count towards free delivery.' },
  { id: 'dookan', name: 'Dookan', section: 'indian', online: true, fee: 499, freeFrom: 3900, frozenFee: 0, checked: '2026-12-08', auto: 'ucp' },
  { id: 'spicevillage', name: 'Spice Village online', section: 'indian', online: true, fee: 415, freeFrom: 3999, frozenFee: 0, auto: 'ucp', note: 'Delivery fee not confirmed. Check at checkout.' },
  ...MORE_SHOPS,
  walk('sv-tempelhof', 'Spice Village Tempelhof', 'indian'),
  walk('zora', 'Zora', 'indian'),
  walk('rewe', 'REWE', 'german'),
  walk('lidl', 'Lidl', 'german'),
  walk('edeka', 'EDEKA', 'german'),
  walk('aldi', 'ALDI Nord', 'german', 'offers'),
  walk('kaufland', 'Kaufland', 'german', 'offers'),
  walk('penny', 'Penny', 'german', 'offers'),
  walk('netto', 'Netto Marken-Discount', 'german'),
]
