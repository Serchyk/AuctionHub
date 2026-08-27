import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../auth'
import { useI18n } from '../i18n'
import { api, apiErrorMessage } from '../api'
import { BalanceTxn } from '../types'

export default function BalanceHistory() {
  const { t } = useI18n()
  const { token } = useAuth()
  const [data, setData] = useState<BalanceTxn[] | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!token) return
    let active = true
    api
      .transactions()
      .then((r) => {
        if (active) setData(r.transactions)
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
      <h2 className="text-2xl font-bold mb-4 text-[var(--text)]">{t('history.title')}</h2>
      {error && <p className="text-[var(--danger)] text-sm mb-4">{error}</p>}
      {data && data.length === 0 ? (
        <p className="text-[var(--text-2)]">{t('history.empty')}</p>
      ) : (
        <div className="flex flex-col gap-2">
          {data?.map((tx) => {
            const positive = tx.delta >= 0
            const available = Math.max(0, tx.balance_after - tx.reserved_after)
            return (
              <div
                key={tx.id}
                className="flex items-center gap-4 bg-[var(--surface)] rounded-xl p-4 shadow"
              >
                <div className="min-w-0 flex-1">
                  <p className="font-medium text-[var(--text)]">{t('history.type.' + tx.kind)}</p>
                  <p className="text-xs text-[var(--text-muted)]">{new Date(tx.created_at).toLocaleString()}</p>
                  {tx.lot_id ? (
                    <Link to={`/lot/${tx.lot_id}`} className="text-xs text-[var(--primary)] hover:underline">
                      {t('history.lot')} #{tx.lot_id}
                    </Link>
                  ) : null}
                </div>
                <div className="text-right">
                  <p
                    className={`font-bold ${positive ? 'text-[var(--success)]' : 'text-[var(--danger)]'}`}
                  >
                    {positive ? '+' : ''}
                    {tx.delta.toFixed(2)} ₽
                  </p>
                  <p className="text-xs text-[var(--text-muted)]">
                    {t('history.available')}: {available.toFixed(2)} ₽
                  </p>
                  {tx.reserved_after > 0 && (
                    <p className="text-xs text-[var(--text-muted)]">
                      {t('nav.reservedShort', { amount: tx.reserved_after.toFixed(2) })}
                    </p>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
