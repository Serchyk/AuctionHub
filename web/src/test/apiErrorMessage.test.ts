import { describe, it, expect } from 'vitest'
import { apiErrorMessage } from '../api'

// Minimal i18n stub: returns the resolved key wrapped so we can assert mapping.
const t = (k: string) => `[[${k}]]`

describe('apiErrorMessage', () => {
  it('maps a known backend message to its i18n key', () => {
    expect(apiErrorMessage(new Error('invalid credentials'), t)).toBe('[[error.invalidCredentials]]')
  })
  it('returns the raw message for an unknown error', () => {
    expect(apiErrorMessage(new Error('weird backend error'), t)).toBe('weird backend error')
  })
  it('handles the RATE_LIMITED sentinel', () => {
    expect(apiErrorMessage(new Error('RATE_LIMITED'), t)).toBe('[[error.rateLimited]]')
  })
  it('handles the REQUEST_TOO_LARGE sentinel', () => {
    expect(apiErrorMessage(new Error('REQUEST_TOO_LARGE'), t)).toBe('[[lot.tooLarge]]')
  })
  it('extracts the minimum from a "bid too low" message', () => {
    expect(apiErrorMessage(new Error('bid too low: minimum is 12.50'), t)).toBe('[[error.bidTooLow]]')
  })
  it('accepts a plain string error', () => {
    expect(apiErrorMessage('invalid email', t)).toBe('[[error.invalidEmail]]')
  })
})
