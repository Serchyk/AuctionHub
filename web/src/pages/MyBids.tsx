import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../auth'
import { useI18n } from '../i18n'
import { api, apiErrorMessage } from '../api'
import { MyBid } from '../types'

function statusInfo(b: MyBid): { key: string; cls: string } {
  if (b.lot_status === 'sold') {
    return b.is_leading
      ? { key: 'myBids.won', cls: 'bg-[var(--success)]/15 text-[var(--success)]' }
      : { key: 'myBids.lost', cls: 'bg-[var(--danger)]/15 text-[var(--danger)]' }
  }
  if (b.lot_status === 'canceled' || b.lot_status === 'expired') {
    return { key: 'myBids.canceled', cls: 'bg-[var(--surface-2)] text-[var(--text-muted)]' }
  }
  return b.is_leading
    ? { key: 'myBids.leading', cls: 'bg-[var(--primary)]/15 text-[var(--primary)]' }
    : { key: 'myBids.outbid', cls: 'bg-[var(--danger)]/15 text-[var(--danger)]' }
}

export default function MyBids() {
  const { t } = useI18n()
  const { token } = useAuth()
  const [data, setData] = useState<MyBid[] | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!token) return
    let active = true
    api
      .myBids()
      .then((r) => {
        if (active) setData(r.bids)
      })
      .catch((e) => {
        if (active) setError(apiErrorMessage(e, t))
      })
    return () => {
      active = false
    }
  }, [token])

  return (
    <div className="mt-6">
      <h2 className="text-2xl font-bold mb-4 text-[var(--text)]">{t('myBids.title')}</h2>
      {error && <p className="text-[var(--danger)] text-sm mb-4">{error}</p>}
      {data && data.length === 0 ? (
        <p className="text-[var(--text-2)]">{t('myBids.empty')}</p>
      ) : (
        <div className="flex flex-col gap-3">
          {data?.map((b) => {
            const s = statusInfo(b)
            return (
              <Link
                key={b.lot_id + '-' + b.created_at}
                to={`/lot/${b.lot_id}`}
                className="block bg-[var(--surface)] rounded-xl p-4 shadow hover:shadow-lg transition"
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-semibold text-[var(--text)] truncate">{b.lot_title}</p>
                    <p className="text-xs text-[var(--text-muted)]">{t('lot.type.' + b.auction_type)}</p>
                  </div>
                  <span className={`text-xs px-2 py-1 rounded-full font-medium ${s.cls}`}>{t(s.key)}</span>
                </div>
                <div className="flex items-center gap-6 mt-3 text-sm">
                  <div>
                    <p className="text-[var(--text-muted)] text-xs">{t('myBids.amount')}</p>
                    <p className="font-bold text-[var(--text)]">{b.amount.toFixed(2)} ₽</p>
                  </div>
                  <div>
                    <p className="text-[var(--text-muted)] text-xs">{t('myBids.current')}</p>
                    <p className="text-[var(--text)]">{b.current_price.toFixed(2)} ₽</p>
                  </div>
                  <div className="ml-auto text-right">
                    <p className="text-[var(--text-muted)] text-xs">{t('myBids.placedAt')}</p>
                    <p className="text-[var(--text)]">{new Date(b.created_at).toLocaleString()}</p>
                  </div>
                </div>
              </Link>
            )
          })}
        </div>
      )}
    </div>
  )
}
