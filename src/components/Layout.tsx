import { useEffect, useState } from 'react'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import type { Session } from '@supabase/supabase-js'
import { CircleHelp, FolderOpen, House, Link2, LogOut, Menu, Moon, PanelLeftClose, PanelLeftOpen, Settings, Sun, X } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { repo } from '@/lib/repo'
import { getTheme, setTheme, type Theme } from '@/lib/theme'
import { cx } from '@/lib/util'
import { IconButton } from './ui'
import Logo from './Logo'

const NAV = [
  { to: '/', label: 'Início', icon: House, end: true },
  { to: '/projetos', label: 'Projetos', icon: FolderOpen },
  { to: '/conexoes', label: 'Conexões', icon: Link2 },
  { to: '/definicoes', label: 'Definições', icon: Settings },
]

export function ThemeToggle() {
  const [theme, set] = useState<Theme>(getTheme())
  const next = theme === 'dark' ? 'light' : 'dark'
  return (
    <IconButton
      label={next === 'light' ? 'Ativar tema claro' : 'Ativar tema escuro'}
      onClick={() => {
        setTheme(next)
        set(next)
      }}
    >
      {theme === 'dark' ? <Sun className="size-4" /> : <Moon className="size-4" />}
    </IconButton>
  )
}

export default function Layout({ session }: { session: Session | null }) {
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem('forja-sidebar') === '1')
  const [mobileOpen, setMobileOpen] = useState(false)
  const loc = useLocation()
  const navigate = useNavigate()
  const email = session?.user?.email
  const name = email ? email.split('@')[0] : 'Local'

  useEffect(() => setMobileOpen(false), [loc.pathname])
  useEffect(() => localStorage.setItem('forja-sidebar', collapsed ? '1' : '0'), [collapsed])

  const wide = !collapsed || mobileOpen
  return (
    <div className="flex h-full">
      {mobileOpen && <div className="fixed inset-0 z-30 bg-black/50 md:hidden" onClick={() => setMobileOpen(false)} />}
      <aside
        className={cx(
          'fixed inset-y-0 left-0 z-40 flex flex-col border-r border-line bg-panel transition-all md:static',
          wide ? 'w-60' : 'w-16',
          mobileOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0',
        )}
        aria-label="Menu principal"
      >
        <div className={cx('flex h-16 items-center px-4', wide ? 'justify-between' : 'justify-center')}>
          <button onClick={() => navigate('/')} className="flex items-center gap-2" aria-label="Forja — início">
            <Logo />
            {wide && (
              <span className="leading-none">
                <span className="block text-lg font-bold tracking-tight">Forja</span>
                <span className="block text-[10px] tracking-[0.2em] text-muted">EDITOR IA</span>
              </span>
            )}
          </button>
          {mobileOpen && (
            <IconButton label="Fechar menu" onClick={() => setMobileOpen(false)}>
              <X className="size-4" />
            </IconButton>
          )}
        </div>
        <nav className="flex flex-1 flex-col gap-1 px-2 py-2">
          {NAV.map((n) => (
            <NavLink
              key={n.to}
              to={n.to}
              end={n.end}
              title={n.label}
              className={({ isActive }) =>
                cx(
                  'flex h-10 items-center gap-3 rounded-lg px-3 text-sm transition-colors',
                  isActive ? 'bg-panel-2 font-medium text-fg' : 'text-muted hover:bg-panel-2 hover:text-fg',
                  !wide && 'justify-center px-0',
                )
              }
            >
              <n.icon className="size-[18px] shrink-0" />
              {wide && n.label}
            </NavLink>
          ))}
        </nav>
        <div className="flex flex-col gap-1 border-t border-line px-2 py-3">
          <NavLink
            to="/sobre"
            title="Sobre"
            className={cx('flex h-10 items-center gap-3 rounded-lg px-3 text-sm text-muted hover:bg-panel-2 hover:text-fg', !wide && 'justify-center px-0')}
          >
            <CircleHelp className="size-[18px]" />
            {wide && 'Sobre o Forja'}
          </NavLink>
          <div className={cx('flex items-center gap-2 px-2 py-1', !wide && 'flex-col')}>
            <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-accent text-sm font-semibold text-accent-fg">
              {name.charAt(0).toUpperCase()}
            </span>
            {wide && (
              <span className="min-w-0 flex-1 leading-tight">
                <span className="block truncate text-sm">{name}</span>
                <span className="block text-[11px] text-muted">{repo.mode === 'local' ? 'Modo local' : 'Supabase'}</span>
              </span>
            )}
            {supabase && (
              <IconButton label="Sair" onClick={() => supabase!.auth.signOut()}>
                <LogOut className="size-4" />
              </IconButton>
            )}
          </div>
          <button
            onClick={() => setCollapsed((c) => !c)}
            className="hidden h-9 items-center justify-center rounded-lg text-muted hover:bg-panel-2 hover:text-fg md:flex"
            aria-label={collapsed ? 'Expandir menu' : 'Recolher menu'}
            title={collapsed ? 'Expandir menu' : 'Recolher menu'}
          >
            {collapsed ? <PanelLeftOpen className="size-4" /> : <PanelLeftClose className="size-4" />}
          </button>
        </div>
      </aside>
      <div className="relative flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 shrink-0 items-center justify-between px-4 md:px-6">
          <IconButton label="Abrir menu" className="md:hidden" onClick={() => setMobileOpen(true)}>
            <Menu className="size-5" />
          </IconButton>
          <div className="ml-auto flex items-center gap-1">
            <ThemeToggle />
          </div>
        </header>
        <main className="min-h-0 flex-1 overflow-auto">
          <Outlet />
        </main>
      </div>
    </div>
  )
}
