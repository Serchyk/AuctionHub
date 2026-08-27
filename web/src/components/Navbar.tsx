import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../auth'
import { useI18n } from '../i18n'
import { useTheme } from '../theme'

export default function Navbar() {
  const { token, user, logout } = useAuth()
  const { t, lang, setLang } = useI18n()
  const { theme, toggle } = useTheme()
  const [menuOpen, setMenuOpen] = useState(false)

  const available = user ? Math.max(0, user.balance - (user.reserved || 0)).toFixed(2) : '0.00'
  const reservedAmt = user ? (user.reserved || 0).toFixed(2) : '0.00'

  return (
    <nav className="sticky top-0 z-50 bg-[var(--surface)] border-b border-[var(--border)]">
      <div className="w-full px-4 py-2 flex items-center gap-3">
        <div className="flex-1 flex items-center justify-start">
          <Link to="/" className="font-bold text-[var(--text)] hover:text-[var(--primary)]">
            AuctionHub
          </Link>
        </div>

        <div className="hidden md:flex flex-1 items-center justify-center gap-4">
          {token && (
            <>
              <Link to="/my-lots" className="text-[var(--text-2)] hover:text-[var(--primary)]">
                {t('nav.myLots')}
              </Link>
              <Link to="/purchases" className="text-[var(--text-2)] hover:text-[var(--primary)]">
                {t('nav.purchases')}
              </Link>
              <Link to="/my-bids" className="text-[var(--text-2)] hover:text-[var(--primary)]">
                {t('nav.myBids')}
              </Link>
              <Link to="/history" className="text-[var(--text-2)] hover:text-[var(--primary)]">
                {t('nav.history')}
              </Link>
              <Link to="/new" className="btn-primary">
                {t('nav.newLot')}
              </Link>
            </>
          )}
        </div>

        <div className="flex-1 flex items-center justify-end gap-2">
          {user && (
            <div className="hidden md:flex flex-col items-end leading-tight mr-1">
              <span className="text-[var(--text)] font-medium">
                {t('nav.balance', { amount: available })}
              </span>
              {user.reserved > 0 && (
                <span className="text-xs text-[var(--text-muted)]">
                  {t('nav.reservedShort', { amount: reservedAmt })}
                </span>
              )}
            </div>
          )}
          {token && (
            <div className="hidden md:block">
              <Link to="/deposit" className="btn-success">
                {t('nav.deposit')}
              </Link>
            </div>
          )}
          <button
            onClick={toggle}
            aria-label={t('theme.switch')}
            title={t('theme.switch')}
            className="w-9 h-9 grid place-items-center rounded-lg bg-[var(--surface-2)] text-[var(--text)] hover:bg-[var(--surface-hover)]"
          >
            {theme === 'dark' ? '☾' : '☀'}
          </button>
          <button
            onClick={() => setLang(lang === 'ru' ? 'en' : 'ru')}
            aria-label={t('lang.switch')}
            title={t('lang.switch')}
            className="w-9 h-9 grid place-items-center rounded-lg bg-[var(--surface-2)] text-[var(--text)] hover:bg-[var(--surface-hover)]"
          >
            {lang === 'ru' ? 'EN' : 'RU'}
          </button>
          {token && (
            <Link
              to="/settings"
              aria-label={t('nav.settings')}
              title={t('nav.settings')}
              className="w-9 h-9 grid place-items-center rounded-lg bg-[var(--surface-2)] text-[var(--text)] hover:bg-[var(--surface-hover)]"
            >
              ⚙
            </Link>
          )}

          {token ? (
            <button
              onClick={logout}
              className="px-3 py-2 rounded-lg bg-[var(--danger)] text-white font-medium"
            >
              {t('nav.logout')}
            </button>
          ) : (
            <>
              <Link to="/login" className="px-3 py-2 rounded-lg text-[var(--text-2)] hover:text-[var(--primary)]">
                {t('nav.login')}
              </Link>
              <Link to="/register" className="px-3 py-2 rounded-lg bg-[var(--primary)] text-white font-medium">
                {t('nav.register')}
              </Link>
            </>
          )}
          {token && (
            <button
              type="button"
              onClick={() => setMenuOpen((o) => !o)}
              aria-label="Menu"
              className="md:hidden w-9 h-9 grid place-items-center rounded-lg bg-[var(--surface-2)] text-[var(--text)] hover:bg-[var(--surface-hover)]"
            >
              {menuOpen ? '✕' : '☰'}
            </button>
          )}
        </div>
      </div>

      {menuOpen && (
        <div className="md:hidden border-t border-[var(--border)] px-4 py-3 flex flex-col gap-3">
          {token && (
            <>
              <Link to="/my-lots" onClick={() => setMenuOpen(false)} className="text-[var(--text-2)] hover:text-[var(--primary)] px-2 py-2 rounded-lg hover:bg-[var(--surface-2)]">
                {t('nav.myLots')}
              </Link>
              <Link to="/purchases" onClick={() => setMenuOpen(false)} className="text-[var(--text-2)] hover:text-[var(--primary)] px-2 py-2 rounded-lg hover:bg-[var(--surface-2)]">
                {t('nav.purchases')}
              </Link>
              <Link to="/my-bids" onClick={() => setMenuOpen(false)} className="text-[var(--text-2)] hover:text-[var(--primary)] px-2 py-2 rounded-lg hover:bg-[var(--surface-2)]">
                {t('nav.myBids')}
              </Link>
              <Link to="/history" onClick={() => setMenuOpen(false)} className="text-[var(--text-2)] hover:text-[var(--primary)] px-2 py-2 rounded-lg hover:bg-[var(--surface-2)]">
                {t('nav.history')}
              </Link>
              <Link to="/settings" onClick={() => setMenuOpen(false)} className="text-[var(--text-2)] hover:text-[var(--primary)] px-2 py-2 rounded-lg hover:bg-[var(--surface-2)]">
                {t('nav.settings')}
              </Link>
              <Link to="/new" onClick={() => setMenuOpen(false)} className="btn-primary w-full">
                {t('nav.newLot')}
              </Link>
              <Link to="/deposit" onClick={() => setMenuOpen(false)} className="btn-success w-full">
                {t('nav.deposit')}
              </Link>
              {user && (
                <div className="flex flex-col items-start leading-tight px-2">
                  <span className="text-[var(--text)] font-medium">
                    {t('nav.balance', { amount: available })}
                  </span>
                  {user.reserved > 0 && (
                    <span className="text-xs text-[var(--text-muted)]">
                      {t('nav.reservedShort', { amount: reservedAmt })}
                    </span>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      )}
    </nav>
  )
}
