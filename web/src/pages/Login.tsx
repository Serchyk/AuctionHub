import { FormEvent, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../auth'
import { useI18n } from '../i18n'
import { useToast } from '../components/Toast'
import { apiErrorMessage } from '../api'

export default function Login() {
  const { t } = useI18n()
  const { login } = useAuth()
  const { push } = useToast()
  const navigate = useNavigate()

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
      setError(t('login.badEmail'))
      return
    }
    if (!password) {
      setError(t('login.badPassword'))
      return
    }
    setError('')
    try {
      await login(email, password)
      push(t('login.title'), 'success')
      navigate('/')
    } catch (err) {
      setError(apiErrorMessage(err, t))
    }
  }

  return (
    <div className="max-w-md mx-auto mt-10 bg-[var(--surface)] rounded-xl p-6 shadow-lg">
      <h1 className="text-2xl font-bold mb-4 text-[var(--text)]">{t('login.title')}</h1>
      <form onSubmit={submit} className="flex flex-col gap-3">
        <label className="text-[var(--text-2)]">{t('login.email')}</label>
        <input
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className="px-3 py-2 rounded-lg bg-[var(--surface-2)] border border-[var(--border)] text-[var(--text)]"
        />

        <label className="text-[var(--text-2)]">{t('login.password')}</label>
        <input
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          className="px-3 py-2 rounded-lg bg-[var(--surface-2)] border border-[var(--border)] text-[var(--text)]"
        />

        {error && <p className="text-[var(--danger)] text-sm">{error}</p>}

        <button
          type="submit"
          className="mt-2 px-4 py-2 rounded-lg bg-[var(--primary)] text-white font-medium"
        >
          {t('login.submit')}
        </button>
      </form>

      <p className="mt-4 text-[var(--text-2)]">
        {t('login.noAccount')}
        <Link to="/register" className="text-[var(--primary)]">
          {t('login.registerLink')}
        </Link>
      </p>
    </div>
  )
}
