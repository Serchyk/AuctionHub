import { ChangeEvent, FormEvent, useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useAuth } from '../auth'
import { useI18n } from '../i18n'
import { useToast } from '../components/Toast'
import { api, apiErrorMessage } from '../api'
import { Lot } from '../types'
import { compressImage } from '../image'

const MAX_IMAGES = 5

export default function EditLot() {
  const { id } = useParams()
  const { t } = useI18n()
  const { token } = useAuth()
  const { push } = useToast()
  const navigate = useNavigate()

  const [lot, setLot] = useState<Lot | null>(null)
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [price, setPrice] = useState('')
  const [existingImages, setExistingImages] = useState<string[]>([])
  const [removedImages, setRemovedImages] = useState<string[]>([])
  const [newImages, setNewImages] = useState<File[]>([])
  const [busy, setBusy] = useState(false)
  const [processing, setProcessing] = useState(false)
  const [error, setError] = useState('')
  const [hasBids, setHasBids] = useState(false)

  const errText = (e: unknown) => apiErrorMessage(e, t)

  useEffect(() => {
    if (!id) return
    api
      .getLot(Number(id))
      .then((l) => {
        setLot(l)
        setTitle(l.title)
        setDescription(l.description)
        setPrice(String(l.base_price))
        setExistingImages(l.images)
      })
      .catch((err) => setError(apiErrorMessage(err, t)))
    api
      .getBids(Number(id))
      .then((b) => setHasBids(b.length > 0))
      .catch(() => {})
  }, [id])

  const newPreviews = useMemo(() => newImages.map((f) => URL.createObjectURL(f)), [newImages])
  useEffect(() => () => newPreviews.forEach((u) => URL.revokeObjectURL(u)), [newPreviews])

  const totalCount = existingImages.length - removedImages.length + newImages.length

  const onFiles = async (e: ChangeEvent<HTMLInputElement>) => {
    const input = e.target
    const files = Array.from(input.files || [])
    input.value = ''
    if (!files.length) return
    if (totalCount + files.length > MAX_IMAGES) {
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
      setNewImages((prev) => [...prev, ...accepted])
    } catch {
      setError(t('lot.imageError'))
    } finally {
      setProcessing(false)
    }
  }

  const toggleRemoveExisting = (img: string) => {
    setRemovedImages((prev) =>
      prev.includes(img) ? prev.filter((x) => x !== img) : [...prev, img],
    )
  }

  const removeNew = (idx: number) => {
    setNewImages((prev) => prev.filter((_, i) => i !== idx))
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!id || !token || !lot) return
    if (title.length < 1 || title.length > 200) {
      setError(t('lot.badTitle'))
      return
    }
    const value = Number(price)
    if (!value || value <= 0) {
      setError(t('lot.badPrice'))
      return
    }
    setBusy(true)
    setError('')
    try {
      const updated = await api.updateLot(
        token,
        Number(id),
        { title, description, base_price: value, auction_type: lot.auction_type, remove_images: removedImages },
        newImages,
      )
      setLot(updated)
      push(t('lot.updated'), 'success')
      navigate('/lot/' + id)
    } catch (err) {
      setError(errText(err))
    } finally {
      setBusy(false)
    }
  }

  const cancelLot = async () => {
    if (!id || !token) return
    setBusy(true)
    setError('')
    try {
      await api.deleteLot(token, Number(id))
      push(t('lot.canceled'), 'success')
      navigate('/my-lots')
    } catch (err) {
      setError(errText(err))
    } finally {
      setBusy(false)
    }
  }

  if (!lot) {
    return <p className="text-center mt-10 text-[var(--text-2)]">{t('common.loading')}</p>
  }

  return (
    <div className="max-w-2xl mx-auto mt-8 bg-[var(--surface)] rounded-xl p-6 shadow-lg">
      <h1 className="text-2xl font-bold mb-4 text-[var(--text)]">{t('lot.edit')}</h1>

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
          <label className="text-[var(--text-2)]">{t('field.price')}</label>
          <input
            type="number"
            min="1"
            step="0.01"
            value={price}
            onChange={(e) => setPrice(e.target.value)}
            disabled={hasBids}
            placeholder={t('ph.price')}
            className="px-3 py-2 rounded-lg bg-[var(--surface-2)] border border-[var(--border)] text-[var(--text)] disabled:opacity-50 disabled:cursor-not-allowed"
          />
          {hasBids ? (
            <p className="text-xs text-[var(--text-muted)]">{t('edit.priceLocked')}</p>
          ) : (
            <p className="text-xs text-[var(--text-muted)]">{t('hint.price')}</p>
          )}
        </div>

        <div className="flex flex-col gap-3">
          <label className="text-[var(--text-2)]">{t('field.images')}</label>
          {totalCount < MAX_IMAGES && (
            <label className={`inline-flex items-center justify-center gap-2 w-fit px-4 py-2 rounded-lg bg-[var(--primary)] text-white font-medium cursor-pointer hover:opacity-90 ${processing ? 'opacity-60 pointer-events-none' : ''}`}>
              {processing ? t('lot.processing') : t('field.chooseFiles')}
              <input type="file" multiple accept="image/*" onChange={onFiles} disabled={processing} className="hidden" />
            </label>
          )}
          <p className="text-xs text-[var(--text-muted)]">{t('hint.imagesEdit')}</p>
          <p className="text-sm text-[var(--text-2)]">{t('edit.total', { count: totalCount, max: MAX_IMAGES })}</p>

          <div className="flex flex-wrap gap-6">
            {existingImages.map((img) => {
              const removed = removedImages.includes(img)
              return (
                <div key={img} className="relative w-20 h-20">
                  <img
                    src={img}
                    alt=""
                    className={`w-20 h-20 object-cover rounded-lg ${removed ? 'opacity-30' : ''}`}
                  />
                  {removed && (
                    <span className="absolute inset-0 grid place-items-center text-[var(--danger)] text-xs">
                      {t('edit.removed')}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => toggleRemoveExisting(img)}
                    aria-label={t('edit.remove')}
                    className="absolute -top-2 -right-2 w-5 h-5 grid place-items-center rounded-full bg-[var(--danger)] text-white text-xs"
                  >
                    ✕
                  </button>
                </div>
              )
            })}
            {newPreviews.map((src, i) => (
              <div key={src} className="relative w-20 h-20">
                <img src={src} alt={newImages[i].name} className="w-20 h-20 object-cover rounded-lg" />
                <button
                  type="button"
                  onClick={() => removeNew(i)}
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

        <div className="flex gap-2">
          <button
            type="submit"
            disabled={busy}
            className="px-4 py-2 rounded-lg bg-[var(--primary)] text-white font-medium disabled:opacity-60"
          >
            {busy ? t('lot.saving') : t('lot.save')}
          </button>
          <button
            type="button"
            onClick={cancelLot}
            disabled={busy}
            className="px-4 py-2 rounded-lg bg-[var(--danger)] text-white font-medium disabled:opacity-60"
          >
            {t('lot.cancel')}
          </button>
        </div>
      </form>
    </div>
  )
}
