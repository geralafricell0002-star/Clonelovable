import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowRight, CheckCircle2, ChevronDown, ChevronRight, Database, ExternalLink, FolderGit2, Lock, LockKeyhole, RefreshCw, Search, Unplug } from 'lucide-react'
import { repo } from '@/lib/repo'
import { ghListRepos, ghMe, type GhRepo } from '@/lib/github'
import { consumeOAuthHash, oauthStatus, startOAuth } from '@/lib/oauthClient'
import { sbListProjects, sbTables, type SbProject } from '@/lib/supabaseMgmt'
import { openGithubRepo } from '@/lib/sync'
import type { AppSettings, Project } from '@/lib/types'
import { cx, timeAgo } from '@/lib/util'
import { Button, Input, Spinner, useToast } from '@/components/ui'
import Github from '@/components/GithubIcon'

export default function Connections() {
  const [settings, setSettings] = useState<AppSettings | null>(null)
  const [configured, setConfigured] = useState({ github: true, supabase: true })
  const toast = useToast()
  const reload = useCallback(() => repo.getSettings().then(setSettings), [])
  useEffect(() => {
    ;(async () => {
      const r = await consumeOAuthHash()
      if (r) toast(r.message, r.ok ? 'ok' : 'error')
      setConfigured(await oauthStatus())
      reload()
    })()
  }, [reload, toast])

  return (
    <div className="mx-auto max-w-5xl px-4 pb-20 md:px-8">
      <p className="text-xs font-medium uppercase tracking-widest text-muted">Tudo no seu lugar</p>
      <h1 className="mt-1 text-3xl font-semibold">As tuas ferramentas, ligadas.</h1>
      <p className="text-sm text-muted">
        Liga a tua conta GitHub para abrir e alterar repositórios existentes, e o teu Supabase para usar e alterar as tuas bases de dados.
      </p>
      {!settings ? (
        <Spinner className="mt-8" />
      ) : (
        <div className="mt-8 space-y-6">
          <div className="grid gap-6 lg:grid-cols-2">
            <GithubCard settings={settings} onChange={reload} configured={configured.github} />
            <SupabaseCard settings={settings} onChange={reload} configured={configured.supabase} />
          </div>
        </div>
      )}
    </div>
  )
}

function Card({ icon, title, subtitle, badge, children }: { icon: React.ReactNode; title: string; subtitle: string; badge?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-line bg-panel p-6">
      <div className="flex items-center gap-4">
        <div className="flex size-12 items-center justify-center rounded-xl bg-panel-2">{icon}</div>
        <div className="flex-1">
          <h2 className="text-lg font-semibold">{title}</h2>
          <p className="text-sm text-muted">{subtitle}</p>
        </div>
        {badge}
      </div>
      <div className="mt-6">{children}</div>
    </section>
  )
}

const Connected = ({ who }: { who: string }) => (
  <span className="flex items-center gap-1.5 rounded-full bg-ok/15 px-3 py-1 text-sm text-ok">
    <CheckCircle2 className="size-4" /> {who}
  </span>
)

function Steps({ steps, current }: { steps: string[]; current: number }) {
  return (
    <ol className="divide-y divide-line border-y border-line">
      {steps.map((label, i) => {
        const done = i < current
        const now = i === current
        return (
          <li key={label} className="flex items-center gap-3 py-3">
            <span
              className={cx(
                'flex size-7 items-center justify-center rounded-full text-xs font-semibold',
                done ? 'bg-ok/20 text-ok' : now ? 'bg-accent text-accent-fg' : 'border border-line text-muted',
              )}
            >
              {done ? <CheckCircle2 className="size-4" /> : i + 1}
            </span>
            <span className="leading-tight">
              <span className={cx('block text-sm', now ? 'font-medium' : done ? '' : 'text-muted')}>{label}</span>
              <span className="block text-[11px] text-muted">{done ? 'Feito' : now ? 'Próximo passo' : 'Depois'}</span>
            </span>
          </li>
        )
      })}
    </ol>
  )
}

function ConnectBox({
  title,
  text,
  button,
  onClick,
  note,
  configured,
  advanced,
}: {
  title: string
  text: string
  button: string
  onClick: () => void
  note: string
  configured: boolean
  advanced: React.ReactNode
}) {
  const [showAdv, setShowAdv] = useState(false)
  return (
    <div className="mt-5 rounded-2xl bg-panel-2 p-5">
      <h3 className="font-semibold">{title}</h3>
      <p className="mt-1 text-sm text-muted">{text}</p>
      <Button variant="primary" className="mt-4" onClick={onClick}>
        {button} <ArrowRight className="size-4" />
      </Button>
      <p className="mt-3 flex items-start gap-2 text-xs text-muted">
        <LockKeyhole className="mt-0.5 size-3.5 shrink-0" /> {note}
      </p>
      {!configured && (
        <p className="mt-3 rounded-lg border border-accent/40 bg-accent-soft p-2 text-xs">
          Este site ainda não tem a configuração única do administrador para a ligação de um clique (ver README). Até lá, usa a opção avançada abaixo.
        </p>
      )}
      <button onClick={() => setShowAdv((v) => !v)} className="mt-3 flex items-center gap-1 text-xs text-muted hover:text-fg">
        {showAdv ? <ChevronDown className="size-3" /> : <ChevronRight className="size-3" />} Opção avançada: ligar com um token
      </button>
      {showAdv && <div className="mt-3">{advanced}</div>}
    </div>
  )
}

// ===================== GitHub =====================
function GithubCard({ settings, onChange, configured }: { settings: AppSettings; onChange: () => void; configured: boolean }) {
  const toast = useToast()
  const connected = Boolean(settings.github_token)
  const [pat, setPat] = useState('')
  const [busy, setBusy] = useState(false)

  async function disconnect() {
    await repo.saveSettings({ github_token: '', github_user: '' })
    onChange()
  }
  async function connectPat() {
    setBusy(true)
    try {
      const me = await ghMe(pat.trim())
      await repo.saveSettings({ github_token: pat.trim(), github_user: me.login })
      toast(`GitHub ligado como ${me.login}.`, 'ok')
      onChange()
    } catch (e: any) {
      toast(e.message, 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card
      icon={<Github className="size-6" />}
      title="GitHub"
      subtitle="Uma cópia do teu trabalho, sob o teu controlo."
      badge={connected ? <Connected who={settings.github_user || 'ligado'} /> : undefined}
    >
      <Steps steps={['Conectar conta', 'Escolher repositório', 'Abrir no editor', 'Enviar e receber']} current={connected ? 1 : 0} />
      {connected ? (
        <div className="mt-5">
          <RepoBrowser token={settings.github_token!} />
          <div className="mt-4 flex justify-end">
            <Button size="sm" variant="ghost" onClick={disconnect}>
              <Unplug className="size-4" /> Desligar GitHub
            </Button>
          </div>
        </div>
      ) : (
        <ConnectBox
          title="Começa por ligar a tua conta"
          text="Abre o GitHub, entras com a tua conta (e-mail, Google ou Apple) e voltas aqui já ligado, com acesso aos teus repositórios."
          button="Conectar GitHub"
          onClick={() => startOAuth('github')}
          note="Autorizas a ligação no GitHub e voltas a esta página. A tua senha não é partilhada com o Forja."
          configured={configured}
          advanced={
            <div className="space-y-2">
              <Input type="password" value={pat} onChange={(e) => setPat(e.target.value)} placeholder="github_pat_… (Contents e Administration: Read and write)" />
              <div className="flex items-center gap-3">
                <Button size="sm" onClick={connectPat} loading={busy} disabled={!pat.trim()}>
                  Ligar com token
                </Button>
                <a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs text-accent underline">
                  criar token <ExternalLink className="size-3" />
                </a>
              </div>
            </div>
          }
        />
      )}
    </Card>
  )
}

function RepoBrowser({ token }: { token: string }) {
  const [repos, setRepos] = useState<GhRepo[] | null>(null)
  const [projects, setProjects] = useState<Project[]>([])
  const [q, setQ] = useState('')
  const [opening, setOpening] = useState<string | null>(null)
  const [progress, setProgress] = useState('')
  const navigate = useNavigate()
  const toast = useToast()

  const load = useCallback(() => {
    setRepos(null)
    ghListRepos(token).then(setRepos).catch((e) => {
      toast(e.message, 'error')
      setRepos([])
    })
    repo.listProjects().then(setProjects)
  }, [token, toast])
  useEffect(() => {
    load()
  }, [load])

  const list = useMemo(() => (repos || []).filter((r) => r.full_name.toLowerCase().includes(q.toLowerCase())), [repos, q])

  async function open(r: GhRepo) {
    setOpening(r.full_name)
    try {
      const res = await openGithubRepo(token, r.full_name, r.default_branch, setProgress)
      if (!res.existed && res.skipped) toast(`${res.skipped} ficheiro(s) não editáveis (imagens, binários…) ficaram só no GitHub e não serão alterados.`, 'info')
      navigate(`/projeto/${res.project.id}`)
    } catch (e: any) {
      toast(e.message, 'error')
    } finally {
      setOpening(null)
      setProgress('')
    }
  }

  return (
    <div>
      <div className="mb-3 flex items-center gap-2">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-3 size-4 text-muted" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Pesquisar nos teus repositórios…" className="pl-9" />
        </div>
        <Button onClick={load} title="Atualizar lista">
          <RefreshCw className="size-4" />
        </Button>
      </div>
      {progress && <p className="mb-2 text-xs text-accent">{progress}</p>}
      {repos === null ? (
        <Spinner />
      ) : (
        <div className="max-h-96 divide-y divide-line overflow-auto rounded-xl border border-line">
          {list.length === 0 && <p className="p-4 text-sm text-muted">Nenhum repositório encontrado.</p>}
          {list.map((r) => {
            const linked = projects.find((p) => p.github_repo === r.full_name)
            return (
              <div key={r.full_name} className="flex items-center gap-3 px-4 py-2.5">
                <FolderGit2 className="size-4 shrink-0 text-muted" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">
                    {r.full_name} {r.private && <Lock className="ml-1 inline size-3 text-muted" />}
                  </p>
                  <p className="text-xs text-muted">
                    ramo {r.default_branch} · atualizado {timeAgo(r.updated_at)}
                    {linked && ' · já aberto no Forja'}
                  </p>
                </div>
                <Button size="sm" variant={linked ? 'secondary' : 'primary'} loading={opening === r.full_name} disabled={!!opening} onClick={() => (linked ? navigate(`/projeto/${linked.id}`) : open(r))}>
                  {linked ? 'Abrir' : 'Abrir no editor'}
                </Button>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

// ===================== Supabase =====================
function SupabaseCard({ settings, onChange, configured }: { settings: AppSettings; onChange: () => void; configured: boolean }) {
  const [token, setToken] = useState('')
  const [busy, setBusy] = useState(false)
  const [projects, setProjects] = useState<SbProject[] | null>(null)
  const [open, setOpen] = useState<string | null>(null)
  const [tables, setTables] = useState<Record<string, { name: string; rows?: number }[] | 'loading' | string>>({})
  const toast = useToast()
  const connected = Boolean(settings.supabase_token)

  useEffect(() => {
    if (!settings.supabase_token) return setProjects(null)
    sbListProjects(settings.supabase_token)
      .then(setProjects)
      .catch((e) => {
        toast(e.message, 'error')
        setProjects([])
      })
  }, [settings.supabase_token, toast])

  async function connect() {
    setBusy(true)
    try {
      const list = await sbListProjects(token.trim())
      await repo.saveSettings({ supabase_token: token.trim(), supabase_refresh_token: '', supabase_expires_at: 0 })
      toast(`Supabase ligado: ${list.length} projeto(s) encontrados.`, 'ok')
      setToken('')
      onChange()
    } catch (e: any) {
      toast(e.message, 'error')
    } finally {
      setBusy(false)
    }
  }
  async function disconnect() {
    await repo.saveSettings({ supabase_token: '', supabase_refresh_token: '', supabase_expires_at: 0 })
    onChange()
  }
  async function toggle(p: SbProject) {
    if (open === p.ref) return setOpen(null)
    setOpen(p.ref)
    if (tables[p.ref]) return
    setTables((t) => ({ ...t, [p.ref]: 'loading' }))
    try {
      const list = await sbTables(settings.supabase_token!, p.ref)
      setTables((t) => ({ ...t, [p.ref]: list }))
    } catch (e: any) {
      setTables((t) => ({ ...t, [p.ref]: e.message }))
    }
  }

  return (
    <Card
      icon={<Database className="size-6 text-[#3ecf8e]" />}
      title="Supabase"
      subtitle="Escolhe a base de dados que acompanha o teu projeto."
      badge={connected ? <Connected who={projects ? `${projects.length} projeto(s)` : 'ligado'} /> : undefined}
    >
      <Steps steps={['Conectar conta', 'Escolher organização e projeto', 'Ligar ao editor']} current={connected ? 1 : 0} />
      {connected ? (
        <div className="mt-5">
          {projects === null ? (
            <Spinner />
          ) : (
            <div className="divide-y divide-line rounded-xl border border-line">
              {projects.length === 0 && <p className="p-4 text-sm text-muted">Este token não tem acesso a nenhum projeto.</p>}
              {projects.map((p) => {
                const t = tables[p.ref]
                return (
                  <div key={p.ref}>
                    <button onClick={() => toggle(p)} className="flex w-full items-center gap-3 px-4 py-2.5 text-left">
                      {open === p.ref ? <ChevronDown className="size-4 text-muted" /> : <ChevronRight className="size-4 text-muted" />}
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium">{p.name}</p>
                        <p className="text-xs text-muted">
                          {p.ref} · {p.region} · {p.status === 'ACTIVE_HEALTHY' ? 'ativo' : p.status?.toLowerCase()}
                        </p>
                      </div>
                    </button>
                    {open === p.ref && (
                      <div className="px-11 pb-3 text-sm">
                        {t === 'loading' ? (
                          <Spinner />
                        ) : typeof t === 'string' ? (
                          <p className="text-danger">{t}</p>
                        ) : t && t.length ? (
                          <div className="flex flex-wrap gap-2">
                            {t.map((x) => (
                              <span key={x.name} className="rounded-lg bg-panel-2 px-2 py-1 text-xs">
                                {x.name}
                                {x.rows !== undefined && x.rows !== null && Number(x.rows) >= 0 ? <span className="text-muted"> · ~{x.rows}</span> : null}
                              </span>
                            ))}
                          </div>
                        ) : (
                          <p className="text-muted">Sem tabelas no schema public.</p>
                        )}
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          )}
          <p className="mt-3 text-xs text-muted">
            Para usar um destes projetos numa app: abre o projeto no editor → <b>Integrações</b> → Supabase → Ligar. O agente passa a poder criar tabelas e
            ler/escrever dados.
          </p>
          <div className="mt-4 flex justify-end">
            <Button size="sm" variant="ghost" onClick={disconnect}>
              <Unplug className="size-4" /> Desligar Supabase
            </Button>
          </div>
        </div>
      ) : (
        <ConnectBox
          title="Começa por ligar a tua conta"
          text="Vais ao Supabase, entras com a tua conta (GitHub, e-mail…) e autorizas o Forja a ver as tuas organizações e projetos."
          button="Conectar Supabase"
          onClick={() => startOAuth('supabase')}
          note="O vínculo identifica o projeto escolhido. Nada é alterado na tua base de dados sem pedires."
          configured={configured}
          advanced={
            <div className="space-y-2">
              <Input type="password" value={token} onChange={(e) => setToken(e.target.value)} placeholder="sbp_… (Account → Access Tokens)" />
              <div className="flex items-center gap-3">
                <Button size="sm" onClick={connect} loading={busy} disabled={!token.trim()}>
                  Ligar com token
                </Button>
                <a href="https://supabase.com/dashboard/account/tokens" target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs text-accent underline">
                  criar token <ExternalLink className="size-3" />
                </a>
              </div>
            </div>
          }
        />
      )}
    </Card>
  )
}
