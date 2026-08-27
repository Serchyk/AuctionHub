import { Component, ErrorInfo, ReactNode } from 'react'
import { useI18n } from '../i18n'

function ErrorFallback({ onReload }: { onReload: () => void }) {
  const { t } = useI18n()
  return (
    <div className="min-h-screen flex items-center justify-center p-6">
      <div className="text-center bg-[var(--surface)] rounded-xl p-8 max-w-md w-full shadow-lg">
        <h1 className="text-2xl font-bold mb-4 text-[var(--text)]">{t('error.title')}</h1>
        <button
          onClick={onReload}
          className="px-4 py-2 rounded-lg bg-[var(--primary)] text-white font-medium"
        >
          {t('error.reload')}
        </button>
      </div>
    </div>
  )
}

interface State {
  hasError: boolean
}

export default class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  constructor(props: { children: ReactNode }) {
    super(props)
    this.state = { hasError: false }
  }

  static getDerivedStateFromError(): State {
    return { hasError: true }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('ErrorBoundary caught:', error, info)
  }

  render() {
    if (this.state.hasError) {
      return <ErrorFallback onReload={() => window.location.reload()} />
    }
    return this.props.children
  }
}
