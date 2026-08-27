import { useEffect, useState, FormEvent } from 'react'
import { useAuth } from '../auth'
import { useI18n } from '../i18n'
import { useToast } from '../components/Toast'
import { api, apiErrorMessage } from '../api'

export default function SettingsPage() {
  const { t } = useI18n()
  const { updateUser } = useAuth()
  const { push } = useToast()
  const [telegram, setTelegram] = useState('')
  const [tgLinked, setTgLinked] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    api
      .getSettings()
      .then((r) => {
        setTelegram(r.telegram || '')
        setTgLinked(r.tg_linked)
      })
      .catch(() => {})
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const save = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      const r = await api.saveTelegram(telegram.trim())
      updateUser({ telegram: r.telegram })
      push(t('settings.saved'), 'success')
    } catch (err) {
      setError(apiErrorMessage(err, t))
    } finally {
      setBusy(false)
    }
  }

  const connect = async () => {
    setError('')
    try {
      const r = await api.telegramLink()
      if (r.bot_link) window.open(r.bot_link, '_blank')
    } catch (err) {
      setError(apiErrorMessage(err, t))
    }
  }

  return (
    <div className="max-w-md mx-auto mt-10 bg-[var(--surface)] rounded-xl p-6 shadow-lg">
      <h1 className="text-xl font-semibold text-[var(--text)] mb-4">{t('settings.title')}</h1>

      <form onSubmit={save} className="flex flex-col gap-3 mb-6">
        <label className="text-[var(--text-2)] text-sm">{t('settings.telegram')}</label>
        <input
          value={telegram}
          onChange={(e) => setTelegram(e.target.value)}
          placeholder={t('settings.telegramPlaceholder')}
          className="px-3 py-2 rounded-lg bg-[var(--surface-2)] border border-[var(--border)] text-[var(--text)]"
        />
        {error && <p className="text-[var(--danger)] text-sm">{error}</p>}
        <button
          type="submit"
          disabled={busy}
          className="btn-primary disabled:opacity-50"
        >
          {t('settings.save')}
        </button>
      </form>

      <div className="border-t border-[var(--border)] pt-4 flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <span className="text-[var(--text-2)] text-sm">{t('settings.telegram')}</span>
          <span className={`text-sm ${tgLinked ? 'text-[var(--success)]' : 'text-[var(--text-muted)]'}`}>
            {tgLinked ? t('settings.linked') : t('settings.notLinked')}
          </span>
        </div>
        <p className="text-[var(--text-muted)] text-sm">{t('settings.connectHint')}</p>
        <button
          type="button"
          onClick={connect}
          className="btn-success"
        >
          {t('settings.connect')}
        </button>
        <ul className="text-[var(--text-muted)] text-sm list-disc pl-5 mt-1">
          <li>{t('settings.outbidInfo')}</li>
          <li>{t('settings.wonInfo')}</li>
        </ul>
      </div>
    </div>
  )
}
