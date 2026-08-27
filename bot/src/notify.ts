import type { Bot } from 'grammy'
import {
  getLinkedUsers,
  getOutbids,
  getWins,
  getEndingSoon,
  getSellerSales,
  getChatLang,
  logNotify,
} from './db'
import { t, Lang } from './i18n'

// Permanent Telegram chat failures that will never succeed — we must stop
// retrying them (and stop spamming logs) by marking them as notified.
export function isPermanentChatError(e: any): boolean {
  const d = String(e?.description || e?.payload?.description || '').toLowerCase()
  return (
    d.includes('chat not found') ||
    d.includes('blocked') ||
    d.includes('kicked') ||
    d.includes('forbidden') ||
    d.includes('user is deactivated') ||
    d.includes('bot was blocked')
  )
}

// Sends a message, then records the notification so it is not sent again.
// On permanent chat failures (dead/invalid chat) we still log it to avoid
// retrying forever; on transient failures we leave it unlogged to retry.
async function safeNotify(
  bot: Bot,
  chatId: number,
  text: string,
  userId: number,
  lotId: number,
  bidId: number | null,
  kind: string,
): Promise<void> {
  try {
    await bot.api.sendMessage(chatId, text)
    await logNotify(userId, lotId, bidId, kind)
  } catch (e: any) {
    if (isPermanentChatError(e)) {
      await logNotify(userId, lotId, bidId, kind)
    } else {
      console.error('notify send failed (will retry):', userId, lotId, e?.description || e)
    }
  }
}

// Scans every Telegram-linked user and sends notifications for outbid bids
// and won auctions, de-duplicating via the tg_notify_log table.
export async function runNotifications(bot: Bot): Promise<void> {
  const users = await getLinkedUsers()
  for (const u of users) {
    try {
      const lang = await getChatLang(u.chatId)

      const outbids = await getOutbids(u.id)
      for (const o of outbids) {
        await safeNotify(
          bot,
          u.chatId,
          t(lang, 'outbid', { title: o.title }),
          u.id,
          o.lotId,
          o.bidId,
          'outbid',
        )
      }

      const wins = await getWins(u.id)
      for (const w of wins) {
        await safeNotify(
          bot,
          u.chatId,
          t(lang, 'won', { title: w.title }),
          u.id,
          w.lotId,
          null,
          'won',
        )
      }
    } catch (e) {
      console.error('notify failed for user', u.id, e)
    }
  }
}

// Reminds users about auctions they are bidding on that end within `warnMinutes`.
export async function runEndingReminders(
  bot: Bot,
  warnMinutes: number,
): Promise<void> {
  const users = await getLinkedUsers()
  for (const u of users) {
    try {
      const lang = await getChatLang(u.chatId)
      const rows = await getEndingSoon(u.id, warnMinutes)
      for (const r of rows) {
        const mins = Math.max(1, Math.round((r.endTime.getTime() - Date.now()) / 60000))
        await safeNotify(
          bot,
          u.chatId,
          t(lang, 'ending', { title: r.title, mins }),
          u.id,
          r.lotId,
          null,
          'ending',
        )
      }
    } catch (e) {
      console.error('ending reminder failed for user', u.id, e)
    }
  }
}

// Notifies sellers when their lots are sold or end without a buyer.
export async function runSellerNotifications(bot: Bot): Promise<void> {
  const users = await getLinkedUsers()
  for (const u of users) {
    try {
      const lang: Lang = await getChatLang(u.chatId)
      const sales = await getSellerSales(u.id)
      for (const s of sales) {
        if (s.sold) {
          await safeNotify(
            bot,
            u.chatId,
            t(lang, 'sellerSold', { title: s.title, price: s.price.toFixed(2) }),
            u.id,
            s.lotId,
            null,
            'sold_seller',
          )
        } else {
          await safeNotify(
            bot,
            u.chatId,
            t(lang, 'sellerEnded', { title: s.title }),
            u.id,
            s.lotId,
            null,
            'ended_seller',
          )
        }
      }
    } catch (e) {
      console.error('seller notify failed for user', u.id, e)
    }
  }
}
