import { useEffect, useRef, useState } from 'react'
import { Link, useParams, useNavigate } from 'react-router-dom'
import { useAuth } from '../auth'
import { useI18n } from '../i18n'
import { useToast } from '../components/Toast'
import { api, wsUrl, apiErrorMessage } from '../api'
import { Lot, Bid } from '../types'

function formatRemaining(ms: number): string {
  if (ms <= 0) return '0:00'
  const totalSec = Math.floor(ms / 1000)
  const d = Math.floor(totalSec / 86400)
  const h = Math.floor((totalSec % 86400) / 3600)
  const m = Math.floor((totalSec % 3600) / 60)
  const s = totalSec % 60
  if (d > 0) return `${d}д ${h}ч ${m}м`
  if (h > 0) return `${h}ч ${m}м`
  return `${m}м ${s}с`
}

function bidIncrement(base: number): number {
  const inc = base * 0.05
  return Math.round((inc < 1 ? 1 : inc) * 100) / 100
}

export default function LotDetailPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { t } = useI18n()
  const { token, user, updateUser } = useAuth()
  const { push } = useToast()

  const [lot, setLot] = useState<Lot | null>(null)
  const [bids, setBids] = useState<Bid[]>([])
  const [photo, setPhoto] = useState(0)
  const [busy, setBusy] = useState(false)
  const [bidAmount, setBidAmount] = useState('')
  const [error, setError] = useState('')
  const [wsState, setWsState] = useState<'live' | 'reconnect'>('live')
  const [zoom, setZoom] = useState(false)
  const [now, setNow] = useState(Date.now())
  const wsRef = useRef<WebSocket | null>(null)
  const idempotency = useRef(
    typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : String(Date.now()),
  )

  const localize = (e: unknown): string => apiErrorMessage(e, t)

  useEffect(() => {
    if (!id) return
    api
      .getLot(Number(id))
      .then(setLot)
      .catch((err) => setError(apiErrorMessage(err, t)))
  }, [id])

  useEffect(() => {
    if (!id) return
    const ws = new WebSocket(wsUrl(Number(id)))
    wsRef.current = ws
    ws.onmessage = (ev) => {
      try {
        const data = JSON.parse(ev.data)
        const price = data.current_price != null ? data.current_price : data.new_price
        if (price != null) {
          setLot((prev) => (prev ? { ...prev, current_price: price } : prev))
        }
        if (data.event === 'bid_placed') {
          api.getBids(Number(id)).then(setBids).catch(() => {})
        }
        if (data.event === 'lot_sold') {
          setLot((prev) => (prev ? { ...prev, status: 'sold' } : prev))
          if (token) {
            api
              .me(token)
              .then((u) => updateUser({ balance: u.balance, reserved: u.reserved }))
              .catch(() => {})
          }
        }
      } catch {
        /* ignore malformed messages */
      }
    }
    ws.onopen = () => setWsState('live')
    ws.onclose = () => setWsState('reconnect')
    return () => {
      ws.close()
    }
  }, [id])

  useEffect(() => {
    if (!lot || (lot.auction_type !== 'dutch' && lot.auction_type !== 'english')) return
    if (!lot.end_time) return
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [lot?.id, lot?.auction_type, lot?.end_time])

  useEffect(() => {
    if (!id || lot?.auction_type !== 'english') return
    api.getBids(Number(id)).then(setBids).catch(() => {})
  }, [id, lot?.auction_type])

  useEffect(() => {
    if (!zoom) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setZoom(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [zoom])

  const buy = async () => {
    if (!id || !token) return
    setBusy(true)
    setError('')
    try {
      const r = await api.buyLot(token, Number(id), idempotency.current)
      setLot((prev) => (prev ? { ...prev, status: r.status, current_price: r.price } : prev))
      updateUser({ balance: r.new_balance })
      const avail = Math.max(0, r.new_balance - (user?.reserved || 0))
      push(t('lot.bought', { price: r.price.toFixed(2), balance: avail.toFixed(2) }), 'success')
    } catch (err) {
      setError(localize(err))
    } finally {
      setBusy(false)
    }
  }

  const placeBid = async () => {
    if (!id || !token) return
    const amount = Number(bidAmount)
    if (!amount || amount <= 0) {
      setError(t('lot.bidLow'))
      return
    }
    setBusy(true)
    setError('')
    try {
      const r = await api.placeBid(token, Number(id), amount)
      setLot((prev) => (prev ? { ...prev, current_price: r.current_price } : prev))
      setBidAmount('')
      push(t('lot.bidPlaced', { price: amount.toFixed(2) }), 'success')
      api.getBids(Number(id)).then(setBids).catch(() => {})
      updateUser({ balance: r.balance, reserved: r.reserved })
    } catch (err) {
      setError(localize(err))
    } finally {
      setBusy(false)
    }
  }

  if (error && !lot) {
    return <p className="text-center mt-10 text-[var(--danger)]">{error}</p>
  }
  if (!lot) {
    return <p className="text-center mt-10 text-[var(--text-2)]">{t('common.loading')}</p>
  }

  const images = lot.images
  const isOwner = user?.id === lot.owner_id
  const canBuy = lot.auction_type !== 'english' && lot.status === 'active' && !isOwner && !!user
  const hasImages = images.length > 0

  const endTs = lot.end_time ? new Date(lot.end_time).getTime() : null
  const remaining = endTs != null ? endTs - now : null
  const ended = endTs != null && remaining != null && remaining <= 0

  const isEnglish = lot.auction_type === 'english'
  const canBid = isEnglish && lot.status === 'active' && !isOwner && !!user && !ended
  const minNext = isEnglish ? (bids.length > 0 ? lot.current_price + bidIncrement(lot.base_price) : lot.base_price) : 0

  const prev = () => setPhoto((p) => (p - 1 + images.length) % images.length)
  const next = () => setPhoto((p) => (p + 1) % images.length)

  return (
    <div className="max-w-3xl mx-auto mt-8 bg-[var(--surface)] rounded-xl p-6 shadow-lg">
      <button
        type="button"
        onClick={() => navigate(-1)}
        className="mb-4 inline-flex items-center gap-1.5 text-[var(--text-2)] hover:text-[var(--primary)]"
      >
        <span aria-hidden="true">←</span>
        {t('common.back')}
      </button>
      <div className="grid md:grid-cols-2 gap-6">
        <div className="relative min-w-0">
          {hasImages ? (
            <img
              src={images[photo]}
              alt={t('gallery.photo', { n: photo + 1 })}
              onClick={() => setZoom(true)}
              className="w-full h-64 object-cover rounded-lg cursor-zoom-in"
            />
          ) : (
            <div className="w-full h-64 grid place-items-center rounded-lg bg-[var(--surface-2)] text-[var(--text-muted)]">
              {t('common.noPhoto')}
            </div>
          )}

          {hasImages && images.length > 1 && (
            <div className="flex justify-between mt-2">
              <button
                type="button"
                onClick={prev}
                aria-label={t('gallery.prev')}
                className="w-10 h-10 grid place-items-center rounded-lg bg-[var(--surface-2)] text-[var(--text)] hover:bg-[var(--surface-hover)]"
              >
                ‹
              </button>
              <button
                type="button"
                onClick={next}
                aria-label={t('gallery.next')}
                className="w-10 h-10 grid place-items-center rounded-lg bg-[var(--surface-2)] text-[var(--text)] hover:bg-[var(--surface-hover)]"
              >
                ›
              </button>
            </div>
          )}
        </div>

        <div className="flex flex-col gap-3 min-w-0">
          <h1 className="text-2xl font-bold text-[var(--text)]">{lot.title}</h1>
          <span className="self-start text-xs px-2 py-1 rounded-full bg-[var(--surface-2)] text-[var(--text-2)]">
            {t('lot.type.' + lot.auction_type)}
          </span>
          <p className="text-sm text-[var(--text-muted)]">{t('status.' + lot.status)}</p>
          <p className="text-[var(--text-2)] whitespace-pre-wrap break-words">
            {lot.description || t('common.noDesc')}
          </p>


          {isEnglish ? (
            <p className="text-2xl font-bold text-[var(--primary)]">
              {t('lot.currentBid')}: {t('lot.price', { price: lot.current_price.toFixed(2) })}
            </p>
          ) : (
            <p className="text-2xl font-bold text-[var(--primary)]">
              {t('lot.price', { price: lot.current_price.toFixed(2) })}
            </p>
          )}

          {/* timer for auctions that have an end date */}
          {endTs != null && (
            <p className="text-sm text-[var(--text-muted)]">
              {ended ? t('lot.ended') : t('lot.endsIn', { time: formatRemaining(remaining!) })}
            </p>
          )}

          <p className="text-xs text-[var(--text-muted)]">
            {wsState === 'live' ? t('ws.live') : t('ws.reconnect')}
          </p>


          {canBuy && (
            <button
              type="button"
              onClick={buy}
              disabled={busy}
              className="px-4 py-2 rounded-lg bg-[var(--primary)] text-white font-medium disabled:opacity-60"
            >
              {busy ? t('lot.buying') : t('lot.buyFor', { price: lot.current_price.toFixed(2) })}
            </button>
          )}

          {canBid && (
            <div className="flex flex-col gap-2">
              <p className="text-xs text-[var(--text-muted)]">{t('lot.minBid', { price: minNext.toFixed(2) })}</p>
              <div className="flex gap-2">
                <input
                  type="number"
                  min={minNext}
                  step="0.01"
                  value={bidAmount}
                  onChange={(e) => setBidAmount(e.target.value)}
                  placeholder={t('lot.bidAmount')}
                  className="flex-1 px-3 py-2 rounded-lg bg-[var(--surface-2)] border border-[var(--border)] text-[var(--text)] min-w-0"
                />
                <button
                  type="button"
                  onClick={placeBid}
                  disabled={busy}
                  className="px-4 py-2 rounded-lg bg-[var(--primary)] text-white font-medium disabled:opacity-60"
                >
                  {busy ? t('lot.buying') : t('lot.makeBid')}
                </button>
              </div>
            </div>
          )}

          {isEnglish && isOwner && (
            <p className="text-sm text-[var(--text-2)]">{t('lot.seller')}</p>
          )}

          {isOwner && lot.status === 'active' && (
            <div className="flex gap-2">
              <Link
                to={`/lot/${lot.id}/edit`}
                className="px-4 py-2 rounded-lg bg-[var(--surface-2)] text-[var(--text)] font-medium"
              >
                {t('lot.editBtn')}
              </Link>
            </div>
          )}

          {/* bid history (English auction) */}
          {isEnglish && bids.length > 0 && (
            <div className="flex flex-col gap-1 mt-2">
              <p className="text-sm text-[var(--text-2)]">{t('lot.currentBid')}</p>
              <ul className="text-sm text-[var(--text)]">
                {bids.map((b) => (
                  <li key={b.id} className="flex justify-between border-b border-[var(--border)] py-1">
                    <span>{b.amount.toFixed(2)} ₽</span>
                    <span className="text-[var(--text-muted)]">
                      {user?.id === b.user_id ? t('lot.youBid') : ''}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>

      {error && <p className="text-[var(--danger)] text-sm mt-4">{error}</p>}

      {zoom && hasImages && (
        <div
          className="fixed inset-0 z-[1000] bg-black/90 flex items-center justify-center p-4"
          onClick={() => setZoom(false)}
        >
          <button
            type="button"
            onClick={() => setZoom(false)}
            aria-label={t('common.close')}
            className="absolute top-4 right-4 w-10 h-10 grid place-items-center rounded-full bg-white/10 text-white text-xl hover:bg-white/20"
          >
            ✕
          </button>

          {images.length > 1 && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                prev()
              }}
              aria-label={t('gallery.prev')}
              className="absolute left-4 top-1/2 -translate-y-1/2 w-12 h-12 grid place-items-center rounded-full bg-white/10 text-white text-2xl hover:bg-white/20"
            >
              ‹
            </button>
          )}

          <img
            src={images[photo]}
            alt={t('gallery.photo', { n: photo + 1 })}
            className="max-h-[88vh] max-w-[92vw] object-contain rounded-lg"
            onClick={(e) => e.stopPropagation()}
          />

          {images.length > 1 && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                next()
              }}
              aria-label={t('gallery.next')}
              className="absolute right-4 top-1/2 -translate-y-1/2 w-12 h-12 grid place-items-center rounded-full bg-white/10 text-white text-2xl hover:bg-white/20"
            >
              ›
            </button>
          )}

          {images.length > 1 && (
            <div className="absolute bottom-6 left-1/2 -translate-x-1/2 flex items-center gap-2 px-3 py-1.5 rounded-full bg-white/10">
              <span className="text-white text-sm">
                {photo + 1} / {images.length}
              </span>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
