import { FormEvent, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../auth'
import { useI18n } from '../i18n'
import { api, apiErrorMessage } from '../api'
import { Lot, LotList } from '../types'

const LIMIT = 12

function LotCard({ lot }: { lot: Lot }) {
  const { t } = useI18n()
  return (
    <Link
      to={`/lot/${lot.id}`}
      className="block bg-[var(--surface)] rounded-xl overflow-hidden shadow hover:shadow-lg transition"
    >
      {lot.images.length > 0 ? (
        <img src={lot.images[0]} alt={lot.title} className="w-full h-40 object-cover" />
      ) : (
        <div className="w-full h-40 grid place-items-center bg-[var(--surface-2)] text-[var(--text-muted)]">
          {t('common.noPhoto')}
        </div>
      )}
      <div className="p-3">
        <h3 className="font-semibold text-[var(--text)] truncate">{lot.title}</h3>
        <div className="flex items-center justify-between mt-2">
          <span className="text-[var(--primary)] font-bold">
            {t('lot.price', { price: lot.current_price.toFixed(2) })}
          </span>
          <span className="text-xs text-[var(--text-muted)]">{t('status.' + lot.status)}</span>
        </div>
      </div>
    </Link>
  )
}

export default function PurchasedList() {
  const { t } = useI18n()
  const { user } = useAuth()

  const [searchInput, setSearchInput] = useState('')
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('')
  const [auctionType, setAuctionType] = useState('')
  const [page, setPage] = useState(1)
  const [data, setData] = useState<LotList | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!user) return
    let active = true
    api
      .listLots({ search, status, auctionType, buyer: user.id, page, limit: LIMIT })
      .then((r) => {
        if (active) setData(r)
      })
      .catch((err) => {
        if (active) setError(apiErrorMessage(err, t))
      })
    return () => {
      active = false
    }
  }, [search, status, auctionType, page, user])

  // Autosearch: triggers from 3+ characters; an empty field resets the list.
  useEffect(() => {
    const q = searchInput.trim()
    const timer = setTimeout(() => {
      setPage(1)
      if (q.length >= 3) setSearch(q)
      else if (q.length === 0) setSearch('')
    }, 400)
    return () => clearTimeout(timer)
  }, [searchInput])

  const pages = data ? Math.max(1, Math.ceil(data.total / LIMIT)) : 1

  const onSearch = (e: FormEvent) => {
    e.preventDefault()
    setPage(1)
    setSearch(searchInput)
  }

  return (
    <div className="mt-6">
      <h2 className="text-2xl font-bold mb-4 text-[var(--text)]">{t('nav.purchases')}</h2>

      <form onSubmit={onSearch} className="flex flex-col gap-2 mb-4 sm:flex-row sm:items-center">
        <input
          value={searchInput}
          onChange={(e) => setSearchInput(e.target.value)}
          placeholder={t('purchases.search')}
          className="flex-1 min-w-0 px-3 py-2 rounded-lg bg-[var(--surface)] border border-[var(--border)] text-[var(--text)]"
        />
          <select
            value={status}
            onChange={(e) => {
              setStatus(e.target.value)
              setPage(1)
            }}
            className="px-3 py-2 rounded-lg bg-[var(--surface)] border border-[var(--border)] text-[var(--text)] sm:w-auto"
          >
            <option value="">{t('list.allStatus')}</option>
            <option value="active">{t('status.active')}</option>
            <option value="sold">{t('status.sold')}</option>
            <option value="canceled">{t('status.canceled')}</option>
          </select>
          <select
            value={auctionType}
            onChange={(e) => {
              setAuctionType(e.target.value)
              setPage(1)
            }}
            className="px-3 py-2 rounded-lg bg-[var(--surface)] border border-[var(--border)] text-[var(--text)] sm:w-auto"
          >
            <option value="">{t('list.allTypes')}</option>
            <option value="fixed">{t('lot.type.fixed')}</option>
            <option value="dutch">{t('lot.type.dutch')}</option>
            <option value="english">{t('lot.type.english')}</option>
          </select>
      </form>

      {error && <p className="text-[var(--danger)] text-sm mb-4">{error}</p>}

      {data && data.lots.length === 0 ? (
        <p className="text-[var(--text-2)]">{t('purchases.empty')}</p>
      ) : (
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
          {data?.lots.map((lot) => (
            <LotCard key={lot.id} lot={lot} />
          ))}
        </div>
      )}

      {data && data.lots.length > 0 && (
        <div className="flex items-center justify-center gap-4 mt-6">
          <button
            type="button"
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            disabled={page <= 1}
            className="px-3 py-2 rounded-lg bg-[var(--surface)] border border-[var(--border)] text-[var(--text)] disabled:opacity-40"
          >
            ← {t('list.prev')}
          </button>
          <span className="text-[var(--text-2)]">{t('list.pageOf', { page, pages })}</span>
          <button
            type="button"
            onClick={() => setPage((p) => Math.min(pages, p + 1))}
            disabled={page >= pages}
            className="px-3 py-2 rounded-lg bg-[var(--surface)] border border-[var(--border)] text-[var(--text)] disabled:opacity-40"
          >
            {t('list.next')} →
          </button>
        </div>
      )}
    </div>
  )
}
