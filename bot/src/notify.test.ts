import { describe, it, expect } from 'vitest'
import { isPermanentChatError } from './notify'

describe('isPermanentChatError', () => {
  it('detects "chat not found"', () => {
    expect(isPermanentChatError({ description: 'Bad Request: chat not found' })).toBe(true)
  })

  it('detects a blocked bot', () => {
    expect(isPermanentChatError({ description: 'Forbidden: bot was blocked by the user' })).toBe(true)
  })

  it('detects deactivated/kicked users', () => {
    expect(isPermanentChatError({ description: 'Forbidden: user is deactivated' })).toBe(true)
  })

  it('reads the description from a nested payload', () => {
    expect(isPermanentChatError({ payload: { description: 'chat not found' } })).toBe(true)
  })

  it('returns false for transient / unknown errors', () => {
    expect(isPermanentChatError({ description: 'Bad Request: some other issue' })).toBe(false)
    expect(isPermanentChatError({})).toBe(false)
    expect(isPermanentChatError(null)).toBe(false)
  })
})
