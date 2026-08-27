import { describe, it, expect, vi, beforeEach } from 'vitest'
import { api } from '../api'

function mockFetch(body: unknown, ok = true) {
  const fn = vi.fn().mockResolvedValue({
    ok,
    status: ok ? 200 : 400,
    statusText: ok ? 'OK' : 'Bad Request',
    json: async () => body,
  })
  vi.stubGlobal('fetch', fn)
  return fn
}

describe('api client', () => {
  beforeEach(() => vi.restoreAllMocks())

  it('listLots builds query string with all filters', async () => {
    const fetchMock = mockFetch({ lots: [], total: 0, page: 1, limit: 12 })
    await api.listLots({ search: 'x', status: 'active', owner: 5, page: 2, limit: 12 })
    const url = fetchMock.mock.calls[0][0] as string
    expect(url).toContain('search=x')
    expect(url).toContain('status=active')
    expect(url).toContain('owner=5')
    expect(url).toContain('page=2')
  })

  it('buyLot sends Idempotency-Key header', async () => {
    const fetchMock = mockFetch({ lot_id: 1, price: 10, new_balance: 0, status: 'sold' })
    await api.buyLot('tok', 1, 'key-123')
    const [url, opts] = fetchMock.mock.calls[0]
    expect(url).toContain('/lots/1/buy')
    expect((opts as any).headers['Authorization']).toBe('Bearer tok')
    expect((opts as any).headers['Idempotency-Key']).toBe('key-123')
  })

  it('deposit posts the amount', async () => {
    const fetchMock = mockFetch({ balance: 123.45 })
    await api.deposit('tok', 50)
    const [url, opts] = fetchMock.mock.calls[0]
    expect(url).toContain('/me/deposit')
    expect((opts as any).body).toBe(JSON.stringify({ amount: 50 }))
  })

  it('throws on non-ok response', async () => {
    mockFetch({ error: 'boom' }, false)
    await expect(api.me('tok')).rejects.toThrow('boom')
  })
})
