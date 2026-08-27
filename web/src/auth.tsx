import { createContext, useContext, useEffect, useState, ReactNode } from 'react'
import { api, setAuthTokens, setTokenRefreshCallback } from './api'
import { User } from './types'

interface AuthState {
  token: string | null
  user: User | null
  login: (email: string, password: string) => Promise<void>
  register: (email: string, password: string) => Promise<void>
  logout: () => void
  updateUser: (partial: Partial<User>) => void
}

const AuthContext = createContext<AuthState | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [token, setToken] = useState<string | null>(() => localStorage.getItem('token'))
  const [refresh, setRefresh] = useState<string | null>(() => localStorage.getItem('refresh_token'))
  const [user, setUser] = useState<User | null>(() => {
    const raw = localStorage.getItem('user')
    return raw ? (JSON.parse(raw) as User) : null
  })

  // Sync the api module with localStorage on startup and on silent token refresh.
  useEffect(() => {
    setAuthTokens(localStorage.getItem('token'), localStorage.getItem('refresh_token'))
    setTokenRefreshCallback((a, r) => {
      setToken(a)
      setRefresh(r)
    })
  }, [])

  const persist = (t: string, u: User, rt: string) => {
    localStorage.setItem('token', t)
    localStorage.setItem('refresh_token', rt)
    localStorage.setItem('user', JSON.stringify(u))
    setAuthTokens(t, rt)
    setToken(t)
    setRefresh(rt)
    setUser(u)
  }

  const login = async (email: string, password: string) => {
    const r = await api.login(email, password)
    persist(r.token, r.user, r.refresh_token)
  }

  const register = async (email: string, password: string) => {
    const r = await api.register(email, password)
    persist(r.token, r.user, r.refresh_token)
  }

  const logout = async () => {
    try {
      await api.logout(refresh)
    } catch {
      /* ignore errors during logout */
    }
    localStorage.removeItem('token')
    localStorage.removeItem('refresh_token')
    localStorage.removeItem('user')
    setAuthTokens(null, null)
    setToken(null)
    setRefresh(null)
    setUser(null)
  }

  const updateUser = (partial: Partial<User>) => {
    setUser((prev) => {
      if (!prev) return prev
      const next = { ...prev, ...partial }
      localStorage.setItem('user', JSON.stringify(next))
      return next
    })
  }

  return (
    <AuthContext.Provider value={{ token, user, login, register, logout, updateUser }}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used within AuthProvider')
  return ctx
}
