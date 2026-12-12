import { lazy, Suspense, useEffect, useState, type ReactNode } from 'react'
import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import type { Session } from '@supabase/supabase-js'
import { supabase } from './lib/supabase'
import { ToastProvider, Spinner } from './components/ui'
import Layout from './components/Layout'
import Home from './pages/Home'
import Projects from './pages/Projects'
import Settings from './pages/Settings'
import Connections from './pages/Connections'
import About from './pages/About'
import Login from './pages/Login'
const EditorPage = lazy(() => import('./editor/EditorPage'))

function useSession() {
  const [session, setSession] = useState<Session | null | undefined>(supabase ? undefined : null)
  useEffect(() => {
    if (!supabase) return
    supabase.auth.getSession().then(({ data }) => setSession(data.session))
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s))
    return () => data.subscription.unsubscribe()
  }, [])
  return session
}

function Guard({ session, children }: { session: Session | null | undefined; children: ReactNode }) {
  const loc = useLocation()
  if (!supabase) return <>{children}</> // modo local: sem login
  if (session === undefined)
    return (
      <div className="flex h-full items-center justify-center">
        <Spinner className="size-6" />
      </div>
    )
  if (!session) return <Navigate to={`/entrar?next=${encodeURIComponent(loc.pathname + loc.search)}`} replace />
  return <>{children}</>
}

export default function App() {
  const session = useSession()
  return (
    <ToastProvider>
      <Routes>
        <Route path="/entrar" element={supabase ? <Login session={session} /> : <Navigate to="/" replace />} />
        <Route
          path="/projeto/:id"
          element={
            <Guard session={session}>
              <Suspense
                fallback={
                  <div className="flex h-full items-center justify-center">
                    <Spinner className="size-6" />
                  </div>
                }
              >
                <EditorPage />
              </Suspense>
            </Guard>
          }
        />
        <Route
          element={
            <Guard session={session}>
              <Layout session={session ?? null} />
            </Guard>
          }
        >
          <Route index element={<Home />} />
          <Route path="projetos" element={<Projects />} />
          <Route path="conexoes" element={<Connections />} />
          <Route path="definicoes" element={<Settings />} />
          <Route path="sobre" element={<About />} />
          <Route path="*" element={<NotFound />} />
        </Route>
      </Routes>
    </ToastProvider>
  )
}

function NotFound() {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-2 p-10 text-center">
      <p className="text-5xl font-bold text-muted">404</p>
      <p>Esta página não existe.</p>
    </div>
  )
}
