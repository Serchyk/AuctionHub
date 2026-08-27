export type Lang = 'ru' | 'en'

type Dict = Record<string, string>

const ru: Dict = {
  help:
    '🤖 Команды AuctionHub бота:\n' +
    '/start — привязать аккаунт (по ссылке из настроек)\n' +
    '/status — статус подключения\n' +
    '/balance — ваш баланс и доступные средства\n' +
    '/mybids — ваши активные ставки\n' +
    '/mylots — ваши лоты (для продавцов)\n' +
    '/lang — язык бота\n' +
    '/help — справка\n\n' +
    'Или используйте кнопки меню внизу.',
  startLinked:
    '✅ Telegram привязан к вашему аккаунту AuctionHub! Я буду уведомлять вас о перебитых ставках, победах и скором завершении аукционов.',
  startLinkNotFound:
    'Не удалось найти привязку. Откройте настройки профиля на сайте и нажмите «Подключить Telegram» заново.',
  startLinkError: 'Произошла ошибка при привязке. Попробуйте позже.',
  startPrompt:
    'Привет! Чтобы подключить уведомления, откройте настройки профиля на сайте AuctionHub и нажмите «Подключить Telegram».',
  startAlready:
    '✅ Ваш Telegram уже привязан к аккаунту AuctionHub. Можете пользоваться кнопками меню.',
  statusLinked: '✅ Ваш Telegram привязан к аккаунту AuctionHub.',
  statusNotLinked:
    'Аккаунт не привязан. Откройте настройки профиля на сайте AuctionHub и нажмите «Подключить Telegram».',
  balanceNotLinked:
    'Сначала привяжите аккаунт через /start по ссылке из настроек.',
  balance: '💰 Баланс: {balance} ₽\n🔒 Зарезервировано: {reserved} ₽\n✅ Доступно: {available} ₽',
  accountNotFound: 'Аккаунт не найден.',
  mybidsTitle: '📋 Ваши активные ставки:',
  mybidsEmpty: 'У вас пока нет активных ставок.',
  mybidRow:
    '{mark} {title}\n   ваша ставка: {amount} ₽ / текущая: {current} ₽',
  outbid: '🔨 Ваша ставка на «{title}» перебита!',
  won: '🏆 Поздравляем! Вы выиграли аукцион «{title}»!',
  ending: '⏰ Аукцион «{title}» завершится через {mins} мин!',
  sellerSold: '📦 Ваш лот «{title}» продан за {price} ₽!',
  sellerEnded: '⏹ Ваш лот «{title}» завершён без покупателя.',
  mylotsTitle: '📦 Ваши лоты:',
  mylotsEmpty: 'У вас пока нет лотов.',
  mylotRow: '{mark} {title} — {price} ₽ ({status})',
  statusActive: 'активен',
  statusSold: 'продан',
  statusExpired: 'завершён',
  statusCanceled: 'отменён',
  langPrompt: 'Выберите язык бота / Choose bot language:',
  langSet: 'Язык бота установлен: {lang}',
}

const en: Dict = {
  help:
    '🤖 AuctionHub bot commands:\n' +
    '/start — link your account (via the link from settings)\n' +
    '/status — connection status\n' +
    '/balance — your balance and available funds\n' +
    '/mybids — your active bids\n' +
    '/mylots — your lots (for sellers)\n' +
    '/lang — bot language\n' +
    '/help — this help\n\n' +
    'Or use the menu buttons below.',
  startLinked:
    '✅ Telegram linked to your AuctionHub account! I will notify you about outbid bids, wins and auctions ending soon.',
  startLinkNotFound:
    'Could not find the link. Open your profile settings on the site and click "Connect Telegram" again.',
  startLinkError: 'An error occurred while linking. Please try later.',
  startPrompt:
    'Hi! To enable notifications, open your profile settings on AuctionHub and click "Connect Telegram".',
  startAlready:
    '✅ Your Telegram is already linked to your AuctionHub account. Use the menu buttons.',
  statusLinked: '✅ Your Telegram is linked to your AuctionHub account.',
  statusNotLinked:
    'Account not linked. Open your profile settings on the site and click "Connect Telegram".',
  balanceNotLinked: 'Link your account first via /start using the link from settings.',
  balance:
    '💰 Balance: {balance} ₽\n🔒 Reserved: {reserved} ₽\n✅ Available: {available} ₽',
  accountNotFound: 'Account not found.',
  mybidsTitle: '📋 Your active bids:',
  mybidsEmpty: 'You have no active bids yet.',
  mybidRow:
    '{mark} {title}\n   your bid: {amount} ₽ / current: {current} ₽',
  outbid: '🔨 Your bid on «{title}» was outbid!',
  won: '🏆 Congratulations! You won the auction «{title}»!',
  ending: '⏰ Auction «{title}» ends in {mins} min!',
  sellerSold: '📦 Your lot «{title}» was sold for {price} ₽!',
  sellerEnded: '⏹ Your lot «{title}» ended without a buyer.',
  mylotsTitle: '📦 Your lots:',
  mylotsEmpty: 'You have no lots yet.',
  mylotRow: '{mark} {title} — {price} ₽ ({status})',
  statusActive: 'active',
  statusSold: 'sold',
  statusExpired: 'ended',
  statusCanceled: 'canceled',
  langPrompt: 'Choose bot language / Выберите язык бота:',
  langSet: 'Bot language set to: {lang}',
}

const dict: Record<Lang, Dict> = { ru, en }

export function t(
  lang: Lang,
  key: string,
  vars?: Record<string, string | number>,
): string {
  let s = dict[lang]?.[key] ?? dict.ru[key] ?? key
  if (vars) {
    for (const [k, v] of Object.entries(vars)) {
      s = s.replace(new RegExp('\\{' + k + '\\}', 'g'), String(v))
    }
  }
  return s
}
