import { createContext, useContext, useState, ReactNode } from 'react'

interface ToastItem {
  id: number
  message: string
  type: 'success' | 'error'
}

interface ToastState {
  push: (message: string, type?: 'success' | 'error') => void
}

const ToastContext = createContext<ToastState | null>(null)

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([])

  const push = (message: string, type: 'success' | 'error' = 'success') => {
    const id = Date.now() + Math.random()
    setToasts((t) => [...t, { id, message, type }])
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 3500)
  }

  return (
    <ToastContext.Provider value={{ push }}>
      {children}
      <div className="fixed z-[1000] flex flex-col gap-2
        bottom-4 left-1/2 -translate-x-1/2 w-[calc(100%-2rem)] max-w-sm
        sm:top-20 sm:bottom-auto sm:right-4 sm:left-auto sm:translate-x-0 sm:w-auto">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`px-3.5 py-2.5 rounded-lg text-white text-sm shadow-lg break-words ${
              t.type === 'success' ? 'bg-[#22a06b]' : 'bg-[#e0524f]'
            }`}
          >
            {t.message}
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  )
}

export function useToast(): ToastState {
  const ctx = useContext(ToastContext)
  if (!ctx) throw new Error('useToast must be used within ToastProvider')
  return ctx
}
