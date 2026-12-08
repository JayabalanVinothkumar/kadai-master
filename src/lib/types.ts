export type Section = 'indian' | 'german'
export type Unit = 'kg' | 'l' | 'pc'
export type PriceType = 'regular' | 'offer' | 'app'
export type PriceSource = 'manual' | 'search' | 'offers' | 'photo' | 'ebon'
export type Auto = 'ucp' | 'offers' | 'none'

export interface Shop {
  id: string; name: string; section: Section; online: boolean
  fee: number; freeFrom: number; frozenFee: number   // cents
  checked?: string; note?: string; auto: Auto
}
export interface Item {
  id: string; section: Section; name: string; brand: string
  brandMode: 'exact' | 'any'; qty: number; unit: Unit
  frozen: boolean; done: boolean
  onList?: boolean      // false = kept (with its prices) but not on the shopping list
  fav?: boolean
  updatedAt?: number    // for the shared list
}
export interface Price {
  id: string; itemId: string; shopId: string; product: string; brand: string
  packQty: number; unit: Unit; price: number          // cents per pack
  type: PriceType; source: PriceSource; date: string  // YYYY-MM-DD
  validFrom?: string; validTo?: string; url?: string
  auto?: boolean   // matched by the app, not yet confirmed by the user
}
