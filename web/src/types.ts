export interface User {
  id: number
  email: string
  role: string
  balance: number
  reserved: number
  telegram?: string | null
  created_at: string
}

export interface Lot {
  id: number
  title: string
  description: string
  base_price: number
  current_price: number
  status: string
  owner_id: number
  created_at: string
  updated_at: string
  images: string[]
  auction_type: string
  floor_price: number
  duration_minutes: number
  end_time?: string | null
  buyer_id?: number | null
}

export interface Bid {
  id: number
  lot_id: number
  user_id: number
  amount: number
  created_at: string
}

export interface LotList {
  lots: Lot[]
  total: number
  page: number
  limit: number
}

export interface PurchaseResult {
  lot_id: number
  price: number
  new_balance: number
  status: string
}

export interface MyBid {
  lot_id: number
  lot_title: string
  lot_status: string
  auction_type: string
  current_price: number
  amount: number
  is_leading: boolean
  created_at: string
}

export interface BalanceTxn {
  id: number
  user_id: number
  kind: string
  delta: number
  balance_after: number
  reserved_after: number
  lot_id?: number | null
  created_at: string
}
