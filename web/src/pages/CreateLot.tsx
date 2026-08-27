import { ChangeEvent, FormEvent, useMemo, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../auth'
import { useI18n } from '../i18n'
import { useToast } from '../components/Toast'
import { api, apiErrorMessage } from '../api'
import { compressImage } from '../image'

const MAX_IMAGES = 5

export default function CreateLot() {
  const { t } = useI18n()
  const { token } = useAuth()
  const { push } = useToast()
  const navigate = useNavigate()

  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [price, setPrice] = useState('')
  const [images, setImages] = useState<File[]>([])
  const [busy, setBusy] = useState(false)
  const [processing, setProcessing] = useState(false)
  const [error, setError] = useState('')
  const [auctionType, setAuctionType] = useState('fixed')
  const [floorPrice, setFloorPrice] = useState('')
  const [duration, setDuration] = useState('')

  const errText = (e: unknown) => apiErrorMessage(e, t)

  const previews = useMemo(() => images.map((f) => URL.createObjectURL(f)), [images])
  useEffect(() => () => previews.forEach((u) => URL.revokeObjectURL(u)), [previews])

  const onFiles = async (e: ChangeEvent<HTMLInputElement>) => {
    const input = e.target
    const files = Array.from(input.files || [])
    input.value = ''
    if (!files.length) return
    if (images.length + files.length > MAX_IMAGES) {
      setError(t('lot.maxImages', { n: MAX_IMAGES }))
      return
    }
    setProcessing(true)
    setError('')
    try {
      const accepted: File[] = []
      for (const f of files) {
        if (!f.type.startsWith('image/')) {
          setError(t('lot.onlyImages'))
          return
        }
        let out = f
        try {
          out = await compressImage(f)
        } catch {
          out = f
        }
        accepted.push(out)
      }
      setImages((prev) => [...prev, ...accepted])
    } catch {
      setError(t('lot.imageError'))
    } finally {
      setProcessing(false)
    }
  }

  const removeImage = (idx: number) => {
    setImages((prev) => prev.filter((_, i) => i !== idx))
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (title.length < 1 || title.length > 200) {
      setError(t('lot.badTitle'))
      return
    }
    const value = Number(price)
    if (!value || value <= 0) {
      setError(t('lot.badPrice'))
      return
    }
    let at = auctionType
    let fp = 0
    let dur = 0
    if (at === 'dutch') {
      fp = Number(floorPrice)
      dur = Number(duration)
      if (!(fp > 0 && fp < value)) {
        setError(t('lot.badFloor'))
        return
      }
      if (!(dur > 0)) {
        setError(t('lot.badDuration'))
        return
      }
    }
    if (at === 'english') {
      dur = Number(duration)
      if (!(dur > 0)) {
        setError(t('lot.badDuration'))
        return
      }
    }
    setBusy(true)
    setError('')
    try {
      await api.createLot(
        token!,
        {
          title,
          description,
          base_price: value,
          auction_type: at,
          floor_price: fp || undefined,
          duration_minutes: dur || undefined,
        },
        images,
      )
      push(t('lot.created'), 'success')
      navigate('/')
    } catch (err) {
      setError(errText(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="max-w-2xl mx-auto mt-8 bg-[var(--surface)] rounded-xl p-6 shadow-lg">
      <h1 className="text-2xl font-bold mb-4 text-[var(--text)]">{t('lot.new')}</h1>

      <form onSubmit={submit} className="flex flex-col gap-4">
        <div className="flex flex-col gap-1">
          <label className="text-[var(--text-2)]">{t('field.title')}</label>
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={t('ph.title')}
            className="px-3 py-2 rounded-lg bg-[var(--surface-2)] border border-[var(--border)] text-[var(--text)]"
          />
          <p className="text-xs text-[var(--text-muted)]">{t('hint.title')}</p>
        </div>

        <div className="flex flex-col gap-1">
          <label className="text-[var(--text-2)]">{t('field.desc')}</label>
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder={t('ph.desc')}
            rows={4}
            className="px-3 py-2 rounded-lg bg-[var(--surface-2)] border border-[var(--border)] text-[var(--text)]"
          />
          <p className="text-xs text-[var(--text-muted)]">{t('hint.desc')}</p>
        </div>

        <div className="flex flex-col gap-1">
          <label className="text-[var(--text-2)]">
            {auctionType === 'dutch'
              ? t('lot.priceDutch')
              : auctionType === 'english'
                ? t('lot.priceEnglish')
                : t('field.price')}
          </label>
          <input
            type="number"
            min="1"
            step="0.01"
            value={price}
            onChange={(e) => setPrice(e.target.value)}
            placeholder={t('ph.price')}
            className="px-3 py-2 rounded-lg bg-[var(--surface-2)] border border-[var(--border)] text-[var(--text)]"
          />
          <p className="text-xs text-[var(--text-muted)]">{t('hint.price')}</p>
        </div>

        <div className="flex flex-col gap-1">
          <label className="text-[var(--text-2)]">{t('lot.type')}</label>
          <select
            value={auctionType}
            onChange={(e) => setAuctionType(e.target.value)}
            className="px-3 py-2 rounded-lg bg-[var(--surface-2)] border border-[var(--border)] text-[var(--text)]"
          >
            <option value="fixed">{t('lot.type.fixed')}</option>
            <option value="dutch">{t('lot.type.dutch')}</option>
            <option value="english">{t('lot.type.english')}</option>
          </select>
        </div>

        {auctionType === 'dutch' && (
          <div className="flex flex-col gap-1">
            <label className="text-[var(--text-2)]">{t('lot.floor')}</label>
            <input
              type="number"
              min="0"
              step="0.01"
              value={floorPrice}
              onChange={(e) => setFloorPrice(e.target.value)}
              placeholder={t('ph.price')}
              className="px-3 py-2 rounded-lg bg-[var(--surface-2)] border border-[var(--border)] text-[var(--text)]"
            />
            <p className="text-xs text-[var(--text-muted)]">{t('lot.floorHint')}</p>
          </div>
        )}

        {(auctionType === 'dutch' || auctionType === 'english') && (
          <div className="flex flex-col gap-1">
            <label className="text-[var(--text-2)]">
              {auctionType === 'dutch' ? t('lot.durationDutch') : t('lot.durationEnglish')}
            </label>
            <input
              type="number"
              min="1"
              value={duration}
              onChange={(e) => setDuration(e.target.value)}
              placeholder="1440"
              className="px-3 py-2 rounded-lg bg-[var(--surface-2)] border border-[var(--border)] text-[var(--text)]"
            />
            <p className="text-xs text-[var(--text-muted)]">
              {auctionType === 'dutch' ? t('lot.durationHintDutch') : t('lot.durationHintEnglish')}
            </p>
          </div>
        )}

        <div className="flex flex-col gap-3">
          <label className="text-[var(--text-2)]">{t('field.images')}</label>
          {images.length < MAX_IMAGES && (
            <label className={`inline-flex items-center justify-center gap-2 w-fit px-4 py-2 rounded-lg bg-[var(--primary)] text-white font-medium cursor-pointer hover:opacity-90 ${processing ? 'opacity-60 pointer-events-none' : ''}`}>
              {processing ? t('lot.processing') : t('field.chooseFiles')}
              <input type="file" multiple accept="image/*" onChange={onFiles} disabled={processing} className="hidden" />
            </label>
          )}
          <p className="text-xs text-[var(--text-muted)]">{t('hint.images')}</p>
          <p className="text-sm text-[var(--text-2)]">{t('create.selected', { count: images.length })}</p>

          <div className="flex flex-wrap gap-6">
            {previews.map((src, i) => (
              <div key={i} className="relative w-20 h-20">
                <img src={src} alt={images[i].name} className="w-20 h-20 object-cover rounded-lg" />
                <button
                  type="button"
                  onClick={() => removeImage(i)}
                  aria-label={t('edit.removeNew')}
                  className="absolute -top-2 -right-2 w-5 h-5 grid place-items-center rounded-full bg-[var(--danger)] text-white text-xs"
                >
                  ✕
                </button>
              </div>
            ))}
          </div>
        </div>

        {error && <p className="text-[var(--danger)] text-sm">{error}</p>}

        <button
          type="submit"
          disabled={busy}
          className="px-4 py-2 rounded-lg bg-[var(--primary)] text-white font-medium disabled:opacity-60"
        >
          {busy ? t('lot.saving') : t('lot.create')}
        </button>
      </form>
    </div>
  )
}
