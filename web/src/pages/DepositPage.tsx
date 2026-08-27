import { FormEvent, useState } from 'react'
import { useAuth } from '../auth'
import { useI18n } from '../i18n'
import { useToast } from '../components/Toast'
import { api, apiErrorMessage } from '../api'

export default function DepositPage() {
  const { t } = useI18n()
  const { token, user, updateUser } = useAuth()
  const { push } = useToast()

  const [amount, setAmount] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const value = Number(amount)
    if (!value || value <= 0) {
      setError(t('deposit.badAmount'))
      return
    }
    setBusy(true)
    setError('')
    try {
      const r = await api.deposit(token!, value)
      updateUser({ balance: r.balance })
      const avail = Math.max(0, r.balance - (user?.reserved || 0))
      push(t('deposit.success', { amount: avail.toFixed(2) }), 'success')
      setAmount('')
    } catch (err) {
      setError(apiErrorMessage(err, t))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="max-w-md mx-auto mt-10 bg-[var(--surface)] rounded-xl p-6 shadow-lg">
      <h1 className="text-2xl font-bold mb-4 text-[var(--text)]">{t('deposit.title')}</h1>
      {user && (
        <div className="mb-4 text-[var(--text-2)] space-y-1">
          <p>
            {t('deposit.current', { amount: Math.max(0, user.balance - (user.reserved || 0)).toFixed(2) })}
          </p>
          {user.reserved > 0 && (
            <p className="text-sm text-[var(--text-muted)]">
              {t('nav.reservedShort', { amount: (user.reserved || 0).toFixed(2) })}
            </p>
          )}
        </div>
      )}

      <form onSubmit={submit} className="flex flex-col gap-3">
        <label className="text-[var(--text-2)]">{t('deposit.amount')}</label>
        <input
          type="number"
          min="1"
          step="0.01"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          className="px-3 py-2 rounded-lg bg-[var(--surface-2)] border border-[var(--border)] text-[var(--text)]"
        />

        {error && <p className="text-[var(--danger)] text-sm">{error}</p>}

        <button
          type="submit"
          disabled={busy}
          className="mt-2 px-4 py-2 rounded-lg bg-[var(--primary)] text-white font-medium disabled:opacity-60"
        >
          {busy ? t('deposit.busy') : t('deposit.submit')}
        </button>
      </form>
    </div>
  )
}
