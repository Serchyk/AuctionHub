import { Bot, Keyboard, InlineKeyboard } from 'grammy'
import {
  getPool,
  getUserIdByChat,
  getUserBalance,
  getMyBids,
  getMyLots,
  getChatLang,
  setChatLang,
} from './db'
import { runNotifications, runEndingReminders, runSellerNotifications } from './notify'
import { t, Lang } from './i18n'

const TOKEN = process.env.TG_BOT_TOKEN
const DATABASE_URL = process.env.DATABASE_URL
const INTERVAL_MS = parseInt(process.env.TG_NOTIFY_INTERVAL_SEC || '10', 10) * 1000
const ENDING_WARN_MIN = parseInt(process.env.TG_ENDING_WARN_MIN || '15', 10)

if (!TOKEN || !DATABASE_URL) {
  console.warn('TG_BOT_TOKEN or DATABASE_URL not set; Telegram bot disabled.')
  process.exit(0)
}

// Fail fast if the database is unreachable.
getPool()

const bot = new Bot(TOKEN)

// The reply menu is rebuilt per language so its labels localize.
function buildMenu(lang: Lang): Keyboard {
  const labels =
    lang === 'en'
      ? ['💰 Balance', '📋 My bids', '🔗 Status', '📦 My lots', 'ℹ️ Help', '🌐 Language']
      : ['💰 Баланс', '📋 Мои ставки', '🔗 Статус', '📦 Мои лоты', 'ℹ️ Помощь', '🌐 Язык']
  return new Keyboard()
    .text(labels[0])
    .text(labels[1])
    .row()
    .text(labels[2])
    .text(labels[3])
    .row()
    .text(labels[4])
    .text(labels[5])
    .resized()
    .persistent()
}

async function reply(ctx: any, text: string, lang: Lang) {
  await ctx.reply(text, { reply_markup: buildMenu(lang) })
}

// The /start payload is the one-time linking token minted by the backend.
bot.command('start', async (ctx) => {
  const payload = ctx.match
  const alreadyLinked = (await getUserIdByChat(ctx.chat.id)) !== null
  const lang = await getChatLang(ctx.chat.id)

  if (payload) {
    if (alreadyLinked) {
      await reply(ctx, t(lang, 'startAlready'), lang)
      return
    }
    try {
      const res = await getPool().query(
        'UPDATE users SET tg_chat_id = $1, tg_token = NULL WHERE tg_token = $2 RETURNING id',
        [ctx.chat.id, payload],
      )
      if (res.rowCount && res.rowCount > 0) {
        await reply(ctx, t(lang, 'startLinked') + '\n\n' + t(lang, 'help'), lang)
      } else {
        await reply(ctx, t(lang, 'startLinkNotFound'), lang)
      }
    } catch (e) {
      console.error('link error', e)
      await reply(ctx, t(lang, 'startLinkError'), lang)
    }
  } else if (alreadyLinked) {
    await reply(ctx, t(lang, 'startAlready'), lang)
  } else {
    await reply(ctx, t(lang, 'startPrompt') + '\n\n' + t(lang, 'help'), lang)
  }
})

async function cmdHelp(ctx: any) {
  const lang = await getChatLang(ctx.chat.id)
  await reply(ctx, t(lang, 'help'), lang)
}

async function cmdStatus(ctx: any) {
  const lang = await getChatLang(ctx.chat.id)
  const userId = await getUserIdByChat(ctx.chat.id)
  await reply(ctx, userId ? t(lang, 'statusLinked') : t(lang, 'statusNotLinked'), lang)
}

async function cmdBalance(ctx: any) {
  const lang = await getChatLang(ctx.chat.id)
  const userId = await getUserIdByChat(ctx.chat.id)
  if (!userId) {
    await reply(ctx, t(lang, 'balanceNotLinked'), lang)
    return
  }
  const info = await getUserBalance(userId)
  if (!info) {
    await reply(ctx, t(lang, 'accountNotFound'), lang)
    return
  }
  const avail = Math.max(0, info.balance - info.reserved)
  await reply(
    ctx,
    t(lang, 'balance', {
      balance: info.balance.toFixed(2),
      reserved: info.reserved.toFixed(2),
      available: avail.toFixed(2),
    }),
    lang,
  )
}

async function cmdMyBids(ctx: any) {
  const lang = await getChatLang(ctx.chat.id)
  const userId = await getUserIdByChat(ctx.chat.id)
  if (!userId) {
    await reply(ctx, t(lang, 'balanceNotLinked'), lang)
    return
  }
  const bids = await getMyBids(userId)
  if (bids.length === 0) {
    await reply(ctx, t(lang, 'mybidsEmpty'), lang)
    return
  }
  const text =
    t(lang, 'mybidsTitle') +
    '\n\n' +
    bids
      .map((b) =>
        t(lang, 'mybidRow', {
          mark: b.leading ? '🥇' : '🔻',
          title: b.title,
          amount: b.amount.toFixed(2),
          current: b.currentPrice.toFixed(2),
        }),
      )
      .join('\n\n')
  await reply(ctx, text, lang)
}

async function cmdLang(ctx: any) {
  const lang = await getChatLang(ctx.chat.id)
  const kb = new InlineKeyboard().text('🇷🇺 RU', 'lang:ru').text('🇬🇧 EN', 'lang:en')
  await ctx.reply(t(lang, 'langPrompt'), { reply_markup: kb })
}

async function cmdMyLots(ctx: any) {
  const lang = await getChatLang(ctx.chat.id)
  const userId = await getUserIdByChat(ctx.chat.id)
  if (!userId) {
    await reply(ctx, t(lang, 'balanceNotLinked'), lang)
    return
  }
  const lots = await getMyLots(userId)
  if (lots.length === 0) {
    await reply(ctx, t(lang, 'mylotsEmpty'), lang)
    return
  }
  const statusEmoji: Record<string, string> = {
    active: '🟢',
    sold: '✅',
    expired: '⏹',
    canceled: '⛔',
  }
  const text =
    t(lang, 'mylotsTitle') +
    '\n\n' +
    lots
      .map((l) =>
        t(lang, 'mylotRow', {
          mark: statusEmoji[l.status] || '•',
          title: l.title,
          status: t(lang, 'status' + l.status.charAt(0).toUpperCase() + l.status.slice(1)),
          price: l.price.toFixed(2),
        }),
      )
      .join('\n')
  await reply(ctx, text, lang)
}

bot.command('help', cmdHelp)
bot.hears('ℹ️ Помощь', cmdHelp)
bot.hears('ℹ️ Help', cmdHelp)
bot.command('status', cmdStatus)
bot.hears('🔗 Статус', cmdStatus)
bot.hears('🔗 Status', cmdStatus)
bot.command('balance', cmdBalance)
bot.hears('💰 Баланс', cmdBalance)
bot.hears('💰 Balance', cmdBalance)
bot.command('mybids', cmdMyBids)
bot.hears('📋 Мои ставки', cmdMyBids)
bot.hears('📋 My bids', cmdMyBids)
bot.command('lang', cmdLang)
bot.hears('🌐 Язык', cmdLang)
bot.hears('🌐 Language', cmdLang)
bot.command('mylots', cmdMyLots)
bot.hears('📦 Мои лоты', cmdMyLots)
bot.hears('📦 My lots', cmdMyLots)

bot.callbackQuery(/^lang:(ru|en)$/, async (ctx) => {
  const data = ctx.callbackQuery?.data ?? ''
  const lang: Lang = data === 'lang:en' ? 'en' : 'ru'
  await setChatLang(ctx.chat.id, lang)
  await ctx.answerCallbackQuery()
  await ctx.reply(t(lang, 'langSet', { lang: lang.toUpperCase() }), {
    reply_markup: buildMenu(lang),
  })
})

bot.catch((err) => console.error('bot error', err))

bot.start({ onStart: () => console.log('Telegram bot started') }).catch((e) => {
  console.error('bot start error', e)
})

setInterval(() => {
  runNotifications(bot).catch((e) => console.error('notify loop error', e))
  runEndingReminders(bot, ENDING_WARN_MIN).catch((e) =>
    console.error('ending reminder loop error', e),
  )
  runSellerNotifications(bot).catch((e) =>
    console.error('seller notify loop error', e),
  )
}, INTERVAL_MS)
