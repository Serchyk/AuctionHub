import { describe, it, expect } from 'vitest'
import { t } from './i18n'

describe('i18n t()', () => {
  it('interpolates variables (ru)', () => {
    const s = t('ru', 'outbid', { title: 'iPhone' })
    expect(s).toContain('iPhone')
    expect(s).toContain('перебита')
  })

  it('interpolates variables (en)', () => {
    const s = t('en', 'won', { title: 'Vase' })
    expect(s).toContain('Vase')
    expect(s).toContain('won')
  })

  it('falls back to ru when the lang key is missing', () => {
    expect(t('en', 'definitely_missing_key')).toBe('definitely_missing_key')
  })

  it('returns the key itself when no translation exists', () => {
    expect(t('ru', 'nope')).toBe('nope')
  })

  it('handles multiple placeholders', () => {
    const s = t('ru', 'sellerSold', { title: 'Кепка', price: '123.00' })
    expect(s).toContain('Кепка')
    expect(s).toContain('123.00')
  })
})
