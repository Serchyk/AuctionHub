import { Lot, LotList, PurchaseResult, User, Bid, MyBid, BalanceTxn } from './types'

const BASE = '/api'

// Centralized token storage. The short-lived access token is auto-refreshed
// via the refresh token when a 401 is received.
let _access: string | null = localStorage.getItem('token')
let _refresh: string | null = localStorage.getItem('refresh_token')
let _onRefresh: ((access: string | null, refresh: string | null) => void) | null = null

export function setAuthTokens(access: string | null, refresh?: string | null) {
  _access = access
  if (refresh !== undefined) _refresh = refresh
  if (access) localStorage.setItem('token', access)
  else localStorage.removeItem('token')
  if (refresh !== undefined) {
    if (refresh) localStorage.setItem('refresh_token', refresh)
    else localStorage.removeItem('refresh_token')
  }
}

export function setTokenRefreshCallback(cb: (access: string | null, refresh: string | null) => void) {
  _onRefresh = cb
}

function normLot(l: Lot): Lot {
  return { ...l, images: l.images ?? [] }
}

interface ReqOpts {
  token?: string | null
  body?: BodyInit
  isForm?: boolean
  headers?: Record<string, string>
  _retry?: boolean
}

// rawReq is the low-level request helper without token-refresh logic.
async function rawReq<T>(method: string, path: string, opts: ReqOpts = {}): Promise<T> {
  const headers: Record<string, string> = { ...(opts.headers || {}) }
  if (opts.token) headers['Authorization'] = `Bearer ${opts.token}`
  if (!opts.isForm && opts.body) headers['Content-Type'] = 'application/json'

  const res = await fetch(BASE + path, {
    method,
    headers,
    body: opts.body,
  })

  if (!res.ok) {
    if (res.status === 413) throw new Error('REQUEST_TOO_LARGE')
    if (res.status === 429) throw new Error('RATE_LIMITED')
    let msg = res.statusText
    try {
      const e = await res.json()
      msg = e.error || msg
    } catch {
      /* ignore */
    }
    throw new Error(msg)
  }
  if (res.status === 204) return undefined as T
  return (await res.json()) as T
}

// req wraps rawReq with automatic token refresh on 401.
async function req<T>(method: string, path: string, opts: ReqOpts = {}): Promise<T> {
  try {
    return await rawReq<T>(method, path, { ...opts, token: _access ?? opts.token })
  } catch (e) {
    const msg = (e as Error)?.message
    if (msg === 'unauthorized' && _refresh && !opts._retry) {
      try {
        const r = await rawReq<{ token: string; refresh_token: string }>('POST', '/auth/refresh', {
          body: JSON.stringify({ refresh_token: _refresh }),
        })
        _access = r.token
        _refresh = r.refresh_token
        localStorage.setItem('token', r.token)
        localStorage.setItem('refresh_token', r.refresh_token)
        _onRefresh?.(r.token, r.refresh_token)
        return await rawReq<T>(method, path, { ...opts, token: r.token, _retry: true })
      } catch (re) {
        _access = null
        _refresh = null
        localStorage.removeItem('token')
        localStorage.removeItem('refresh_token')
        _onRefresh?.(null, null)
        throw re
      }
    }
    throw e
  }
}

export const api = {
  register: (email: string, password: string) =>
    req<{ token: string; refresh_token: string; user: User }>('POST', '/auth/register', {
      body: JSON.stringify({ email, password }),
    }),

  login: (email: string, password: string) =>
    req<{ token: string; refresh_token: string; user: User }>('POST', '/auth/login', {
      body: JSON.stringify({ email, password }),
    }),

  logout: (refreshToken: string | null) =>
    req<{ ok: boolean }>('POST', '/auth/logout', {
      body: JSON.stringify({ refresh_token: refreshToken }),
    }),

  listLots: (params: { search?: string; status?: string; auctionType?: string; owner?: number; buyer?: number; page?: number; limit?: number }) => {
    const q = new URLSearchParams()
    if (params.search) q.set('search', params.search)
    if (params.status) q.set('status', params.status)
    if (params.auctionType) q.set('auction_type', params.auctionType)
    if (params.owner) q.set('owner', String(params.owner))
    if (params.buyer) q.set('buyer', String(params.buyer))
    if (params.page) q.set('page', String(params.page))
    if (params.limit) q.set('limit', String(params.limit))
    return req<LotList>('GET', '/lots?' + q.toString()).then((r) => ({
      ...r,
      lots: r.lots.map(normLot),
    }))
  },

  getLot: (id: number) => req<Lot>('GET', '/lots/' + id).then(normLot),

  me: (token: string) => req<User>('GET', '/me', { token }),

  deposit: (token: string, amount: number) =>
    req<{ balance: number }>('POST', '/me/deposit', { token, body: JSON.stringify({ amount }) }),

  createLot: (
    token: string,
    data: {
      title: string
      description: string
      base_price: number
      auction_type?: string
      floor_price?: number
      duration_minutes?: number
    },
    images: File[],
  ) => {
    const form = new FormData()
    form.set('lot', JSON.stringify(data))
    images.forEach((f) => form.append('images', f))
    return req<{ id: number; status: string }>('POST', '/lots', { token, body: form, isForm: true })
  },

  deleteLot: (token: string, id: number) => req<void>('DELETE', '/lots/' + id, { token }),

  updateLot: (
    token: string,
    id: number,
    data: {
      title: string
      description: string
      base_price: number
      auction_type?: string
      remove_images?: string[]
    },
    images?: File[],
  ) => {
    const form = new FormData()
    form.set(
      'lot',
      JSON.stringify({
        title: data.title,
        description: data.description,
        base_price: data.base_price,
        auction_type: data.auction_type,
        remove_images: data.remove_images || [],
      }),
    )
    ;(images || []).forEach((f) => form.append('images', f))
    return req<Lot>('PUT', '/lots/' + id, { token, body: form, isForm: true }).then(normLot)
  },

  placeBid: (token: string, id: number, amount: number) =>
    req<{ current_price: number; balance: number; reserved: number }>('POST', '/lots/' + id + '/bid', {
      token,
      body: JSON.stringify({ amount }),
    }),

  getBids: (id: number) => req<Bid[]>('GET', '/lots/' + id + '/bids'),

  myBids: (page = 1, limit = 50) =>
    req<{ bids: MyBid[] }>('GET', `/me/bids?page=${page}&limit=${limit}`),

  transactions: (page = 1, limit = 50) =>
    req<{ transactions: BalanceTxn[] }>('GET', `/me/transactions?page=${page}&limit=${limit}`),

  getSettings: () =>
    req<{ telegram: string | null; tg_linked: boolean }>('GET', '/me/settings'),

  saveTelegram: (telegram: string) =>
    req<{ ok: true; telegram: string }>('POST', '/me/telegram', {
      body: JSON.stringify({ telegram }),
    }),

  telegramLink: () =>
    req<{ bot_link: string }>('POST', '/me/telegram/link'),

  buyLot: (token: string, id: number, idempotencyKey: string) =>
    req<PurchaseResult>('POST', `/lots/${id}/buy`, {
      token,
      headers: { 'Idempotency-Key': idempotencyKey },
    }),
}

export function wsUrl(lotId: number): string {
  const proto = window.location.protocol === 'https:' ? 'wss' : 'ws'
  return `${proto}://${window.location.host}/api/ws/lot/${lotId}`
}

// ERROR_MAP maps exact backend messages to localized i18n keys.
const ERROR_MAP: Record<string, string> = {
  'invalid request': 'error.invalidRequest',
  'invalid email': 'error.invalidEmail',
  'password must be at least 8 characters and contain a letter and a digit':
    'error.weakPassword',
  internal: 'error.internal',
  'email already registered': 'error.emailTaken',
  'invalid credentials': 'error.invalidCredentials',
  'refresh token required': 'error.refreshRequired',
  'invalid refresh token': 'error.invalidRefresh',
  'amount must be positive': 'error.amountPositive',
  'invalid id': 'error.invalidId',
  "field 'lot' (JSON) is required": 'error.lotFieldRequired',
  'invalid lot JSON': 'error.lotInvalidJson',
  'title must be 1..200 characters': 'error.titleLength',
  'base_price must be positive': 'error.basePricePositive',
  'floor_price must be between 0 and base_price': 'error.floorRange',
  'duration_minutes must be positive for dutch auction': 'error.dutchDuration',
  'duration_minutes must be positive for english auction': 'error.englishDuration',
  'multipart form required': 'error.multipartRequired',
  'maximum 5 images': 'error.maxImages',
  'maximum 5 images per lot': 'error.maxImages',
  'each image must be <= 5 MiB': 'error.imageSize',
  'each image must be <= 5MB': 'error.imageSize',
  'only image files are allowed': 'error.onlyImages',
  'only image files allowed': 'error.onlyImages',
  'cannot create lot': 'error.createLotFailed',
  'cannot read file': 'error.fileRead',
  'cannot save file': 'error.fileSave',
  'cannot save image ref': 'error.imageRef',
  'lot not found': 'error.lotNotFound',
  unauthorized: 'error.unauthorized',
  forbidden: 'error.forbidden',
  'invalid JSON': 'error.invalidJson',
  'only active lots can be edited': 'error.onlyActiveEdit',
  'cannot edit lot price after a bid is placed': 'error.priceLockedByBid',
  'this is an english auction; place a bid instead of buying': 'error.englishNoBuy',
  'lot is not an english auction': 'error.notEnglish',
  'lot is not available for bidding': 'error.bidUnavailable',
  'cannot bid on your own lot': 'error.bidOwn',
  'auction has ended': 'error.auctionEnded',
  'insufficient available balance': 'error.insufficientAvailable',
  'lot is not available for purchase': 'error.notAvailablePurchase',
  'lot price is invalid': 'error.priceInvalid',
  'insufficient balance': 'error.insufficientBalance',
  'invalid telegram handle': 'error.invalidTelegram',
  'bot not configured': 'error.botNotConfigured',
}

export function apiErrorMessage(
  err: unknown,
  t: (k: string, v?: Record<string, string | number>) => string,
): string {
  const m = (err as Error)?.message ?? String(err)
  if (m === 'RATE_LIMITED') return t('error.rateLimited')
  if (m === 'REQUEST_TOO_LARGE') return t('lot.tooLarge')
  // Dynamic bid message: "bid too low: minimum is X.XX".
  if (m.startsWith('bid too low')) {
    const n = m.match(/[\d.,]+/)?.[0] ?? ''
    return t('error.bidTooLow', { min: n })
  }
  const key = ERROR_MAP[m]
  if (key) return t(key)
  return m
}
