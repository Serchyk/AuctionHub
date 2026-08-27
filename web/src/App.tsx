import { Routes, Route, Navigate } from 'react-router-dom'
import { ReactNode } from 'react'
import Navbar from './components/Navbar'
import LotsList from './pages/LotsList'
import LotDetailPage from './pages/LotDetailPage'
import CreateLot from './pages/CreateLot'
import EditLot from './pages/EditLot'
import Login from './pages/Login'
import Register from './pages/Register'
import DepositPage from './pages/DepositPage'
import MyLots from './pages/MyLots'
import PurchasedList from './pages/PurchasedList'
import MyBids from './pages/MyBids'
import BalanceHistory from './pages/BalanceHistory'
import SettingsPage from './pages/SettingsPage'
import { useAuth } from './auth'

function RequireAuth({ children }: { children: ReactNode }) {
  const { token } = useAuth()
  if (!token) return <Navigate to="/login" replace />
  return <>{children}</>
}

export default function App() {
  return (
    <div className="min-h-screen">
      <Navbar />
      <main className="max-w-5xl mx-auto p-4">
        <Routes>
          <Route path="/" element={<LotsList />} />
          <Route path="/lot/:id" element={<LotDetailPage />} />
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />
          <Route
            path="/new"
            element={
              <RequireAuth>
                <CreateLot />
              </RequireAuth>
            }
          />
          <Route
            path="/lot/:id/edit"
            element={
              <RequireAuth>
                <EditLot />
              </RequireAuth>
            }
          />
          <Route
            path="/deposit"
            element={
              <RequireAuth>
                <DepositPage />
              </RequireAuth>
            }
          />
          <Route
            path="/my-lots"
            element={
              <RequireAuth>
                <MyLots />
              </RequireAuth>
            }
          />
          <Route
            path="/purchases"
            element={
              <RequireAuth>
                <PurchasedList />
              </RequireAuth>
            }
          />
          <Route
            path="/my-bids"
            element={
              <RequireAuth>
                <MyBids />
              </RequireAuth>
            }
          />
          <Route
            path="/history"
            element={
              <RequireAuth>
                <BalanceHistory />
              </RequireAuth>
            }
          />
          <Route
            path="/settings"
            element={
              <RequireAuth>
                <SettingsPage />
              </RequireAuth>
            }
          />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
    </div>
  )
}
