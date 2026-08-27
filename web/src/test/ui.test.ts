import { describe, it, expect } from 'vitest'
import { cx } from '../ui'

describe('cx', () => {
  it('joins truthy strings with a space', () => {
    expect(cx('a', 'b')).toBe('a b')
  })
  it('drops falsy values', () => {
    expect(cx('a', false, null, undefined, '', 'b')).toBe('a b')
  })
  it('returns empty string when nothing is truthy', () => {
    expect(cx(false, null, undefined)).toBe('')
  })
})
