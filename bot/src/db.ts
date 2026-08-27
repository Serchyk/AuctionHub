import { Pool } from 'pg'
import type { Lang } from './i18n'

let pool: Pool | null = null

export function getPool(): Pool {
  if (!pool) {
    const url = process.env.DATABASE_URL
    if (!url) throw new Error('DATABASE_URL is not set')
    pool = new Pool({ connectionString: url })
  }
  return pool
}

export interface LinkedUser {
  id: number
  chatId: number
}

export async function getLinkedUsers(): Promise<LinkedUser[]> {
  const res = await getPool().query(
    'SELECT id, tg_chat_id FROM users WHERE tg_chat_id IS NOT NULL',
  )
  return res.rows.map((r) => ({ id: Number(r.id), chatId: Number(r.tg_chat_id) }))
}

export interface OutbidRow {
  bidId: number
  lotId: number
  title: string
}

export async function getOutbids(userId: number): Promise<OutbidRow[]> {
  const res = await getPool().query(
    `SELECT b.id AS bid_id, l.id AS lot_id, l.title
       FROM bids b
       JOIN lots l ON l.id = b.lot_id
      WHERE l.status = 'active'
        AND b.user_id = $1
        AND b.amount < (SELECT COALESCE(MAX(amount), 0) FROM bids WHERE lot_id = l.id)
        AND NOT EXISTS (
          SELECT 1 FROM tg_notify_log n
           WHERE n.user_id = $1 AND n.lot_id = l.id AND n.bid_id = b.id AND n.kind = 'outbid'
        )`,
    [userId],
  )
  return res.rows.map((r) => ({
    bidId: Number(r.bid_id),
    lotId: Number(r.lot_id),
    title: r.title,
  }))
}

export interface WonRow {
  lotId: number
  title: string
}

export async function getWins(userId: number): Promise<WonRow[]> {
  const res = await getPool().query(
    `SELECT l.id AS lot_id, l.title
       FROM lots l
      WHERE l.status = 'sold'
        AND l.buyer_id = $1
        AND EXISTS (SELECT 1 FROM bids b WHERE b.lot_id = l.id AND b.user_id = $1)
        AND NOT EXISTS (
          SELECT 1 FROM tg_notify_log n WHERE n.user_id = $1 AND n.lot_id = l.id AND n.kind = 'won'
        )`,
    [userId],
  )
  return res.rows.map((r) => ({ lotId: Number(r.lot_id), title: r.title }))
}

export async function logNotify(
  userId: number,
  lotId: number,
  bidId: number | null,
  kind: string,
) {
  await getPool().query(
    'INSERT INTO tg_notify_log (user_id, lot_id, bid_id, kind) VALUES ($1, $2, $3, $4)',
    [userId, lotId, bidId, kind],
  )
}

export async function getUserIdByChat(chatId: number): Promise<number | null> {
  const res = await getPool().query('SELECT id FROM users WHERE tg_chat_id = $1', [chatId])
  if (res.rows.length === 0) return null
  return Number(res.rows[0].id)
}

export async function getChatLang(chatId: number): Promise<Lang> {
  const res = await getPool().query('SELECT tg_lang FROM users WHERE tg_chat_id = $1', [chatId])
  if (res.rows.length === 0) return 'ru'
  return res.rows[0].tg_lang === 'en' ? 'en' : 'ru'
}

export async function setChatLang(chatId: number, lang: Lang): Promise<void> {
  await getPool().query('UPDATE users SET tg_lang = $2 WHERE tg_chat_id = $1', [chatId, lang])
}

export interface SellerSaleRow {
  lotId: number
  title: string
  price: number
  sold: boolean
}

// Lots owned by the user that finished (sold or ended without a buyer) but were
// not yet reported to the seller.
export async function getSellerSales(userId: number): Promise<SellerSaleRow[]> {
  const res = await getPool().query(
    `SELECT l.id AS lot_id, l.title, l.current_price, (l.status = 'sold') AS sold
       FROM lots l
      WHERE l.status IN ('sold', 'expired') AND l.owner_id = $1
        AND NOT EXISTS (
          SELECT 1 FROM tg_notify_log n
           WHERE n.user_id = $1 AND n.lot_id = l.id
             AND n.kind = CASE WHEN l.status = 'sold' THEN 'sold_seller' ELSE 'ended_seller' END
        )`,
    [userId],
  )
  return res.rows.map((r) => ({
    lotId: Number(r.lot_id),
    title: r.title,
    price: Number(r.current_price),
    sold: r.sold === true || r.sold === 't' || r.sold === 'true',
  }))
}

export interface MyLotRow {
  id: number
  title: string
  status: string
  price: number
}

// Lots owned by the user, newest first (used by the /mylots bot command).
export async function getMyLots(userId: number): Promise<MyLotRow[]> {
  const res = await getPool().query(
    `SELECT id, title, status, current_price
       FROM lots
      WHERE owner_id = $1
      ORDER BY created_at DESC
      LIMIT 20`,
    [userId],
  )
  return res.rows.map((r) => ({
    id: Number(r.id),
    title: r.title,
    status: r.status,
    price: Number(r.current_price),
  }))
}

export interface BalanceInfo {
  balance: number
  reserved: number
}

export async function getUserBalance(userId: number): Promise<BalanceInfo | null> {
  const res = await getPool().query(
    'SELECT balance, reserved FROM users WHERE id = $1',
    [userId],
  )
  if (res.rows.length === 0) return null
  return {
    balance: Number(res.rows[0].balance),
    reserved: Number(res.rows[0].reserved),
  }
}

export interface MyBidRow {
  title: string
  amount: number
  currentPrice: number
  leading: boolean
}

// One row per lot the user is bidding on, with their highest bid and leading flag.
export async function getMyBids(userId: number): Promise<MyBidRow[]> {
  const res = await getPool().query(
    `SELECT l.title,
            (SELECT MAX(amount) FROM bids WHERE lot_id = l.id AND user_id = $1) AS my_amount,
            l.current_price,
            (SELECT MAX(amount) FROM bids WHERE lot_id = l.id AND user_id = $1)
              >= (SELECT COALESCE(MAX(amount), 0) FROM bids WHERE lot_id = l.id) AS leading
       FROM lots l
      WHERE l.status = 'active'
        AND EXISTS (SELECT 1 FROM bids b WHERE b.lot_id = l.id AND b.user_id = $1)
      ORDER BY l.title`,
    [userId],
  )
  return res.rows.map((r) => ({
    title: r.title,
    amount: Number(r.my_amount),
    currentPrice: Number(r.current_price),
    leading: r.leading,
  }))
}

export interface EndingSoonRow {
  lotId: number
  title: string
  endTime: Date
}

// Lots the user bid on that end within the next `minutes` minutes (not yet reminded).
export async function getEndingSoon(
  userId: number,
  minutes: number,
): Promise<EndingSoonRow[]> {
  const res = await getPool().query(
    `SELECT l.id AS lot_id, l.title, l.end_time
       FROM lots l
      WHERE l.status = 'active'
        AND l.end_time IS NOT NULL
        AND l.end_time BETWEEN NOW() AND NOW() + $2 * INTERVAL '1 minute'
        AND EXISTS (SELECT 1 FROM bids b WHERE b.lot_id = l.id AND b.user_id = $1)
        AND NOT EXISTS (
          SELECT 1 FROM tg_notify_log n WHERE n.user_id = $1 AND n.lot_id = l.id AND n.kind = 'ending'
        )`,
    [userId, minutes],
  )
  return res.rows.map((r) => ({
    lotId: Number(r.lot_id),
    title: r.title,
    endTime: r.end_time,
  }))
}

