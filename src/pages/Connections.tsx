import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { CheckCircle2, ChevronDown, ChevronRight, Copy, Database, ExternalLink, FolderGit2, KeyRound, Lock, LogIn, RefreshCw, Search, Unplug } from 'lucide-react'
import { repo } from '@/lib/repo'
import { ghConfig, ghDevicePoll, ghDeviceStart, ghListRepos, ghMe, type GhRepo } from '@/lib/github'
import { sbListProjects, sbTables, type SbProject } from '@/lib/supabaseMgmt'
import { openGithubRepo } from '@/lib/sync'
import type { AppSettings, Project } from '@/lib/types'
import { cx, timeAgo } from '@/lib/util'
import { Button, Input, Label, Spinner, useToast } from '@/components/ui'
import Github from '@/components/GithubIcon'

export default function Connections() {
  const [settings, setSettings] = useState<AppSettings | null>(null)
  const reload = useCallback(() => repo.getSettings().then(setSettings), [])
  useEffect(() => {
    reload()
  }, [reload])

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
          <GithubCard settings={settings} onChange={reload} />
          <SupabaseCard settings={settings} onChange={reload} />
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

// ===================== GitHub =====================
function GithubCard({ settings, onChange }: { settings: AppSettings; onChange: () => void }) {
  const toast = useToast()
  const connected = Boolean(settings.github_token)

  async function disconnect() {
    await repo.saveSettings({ github_token: '', github_user: '' })
    onChange()
  }

  return (
    <Card
      icon={<Github className="size-6" />}
      title="GitHub"
      subtitle="Abre repositórios existentes, edita-os aqui e envia as alterações (commit) de volta."
      badge={connected ? <Connected who={settings.github_user || 'ligado'} /> : undefined}
    >
      {connected ? (
        <>
          <RepoBrowser token={settings.github_token!} />
          <div className="mt-4 flex justify-end">
            <Button size="sm" variant="ghost" onClick={disconnect}>
              <Unplug className="size-4" /> Desligar GitHub
            </Button>
          </div>
        </>
      ) : (
        <GithubConnect
          settings={settings}
          onConnected={async (token) => {
            const me = await ghMe(token)
            await repo.saveSettings({ github_token: token, github_user: me.login })
            toast(`GitHub ligado como ${me.login}.`, 'ok')
            onChange()
          }}
        />
      )}
    </Card>
  )
}

function GithubConnect({ settings, onConnected }: { settings: AppSettings; onConnected: (token: string) => Promise<void> }) {
  const [tab, setTab] = useState<'oauth' | 'pat'>('oauth')
  const [envClientId, setEnvClientId] = useState('')
  const [clientId, setClientId] = useState(settings.github_client_id || '')
  const [device, setDevice] = useState<{ user_code: string; verification_uri: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const [pat, setPat] = useState('')
  const [showSetup, setShowSetup] = useState(false)
  const cancelled = useRef(false)
  const toast = useToast()

  useEffect(() => {
    ghConfig().then((c) => setEnvClientId(c.client_id))
    return () => {
      cancelled.current = true
    }
  }, [])
  const effectiveId = clientId.trim() || envClientId

  async function startDevice() {
    if (!effectiveId) {
      setShowSetup(true)
      return toast('Primeiro cola o Client ID da tua OAuth App do GitHub (instruções abaixo).', 'error')
    }
    setBusy(true)
    cancelled.current = false
    try {
      if (clientId.trim()) await repo.saveSettings({ github_client_id: clientId.trim() })
      const d = await ghDeviceStart(effectiveId)
      setDevice({ user_code: d.user_code, verification_uri: d.verification_uri })
      navigator.clipboard?.writeText(d.user_code).catch(() => {})
      window.open(d.verification_uri, '_blank', 'noopener')
      let interval = d.interval
      const until = Date.now() + d.expires_in * 1000
      while (!cancelled.current && Date.now() < until) {
        await new Promise((r) => setTimeout(r, interval * 1000))
        const r = await ghDevicePoll(effectiveId, d.device_code)
        if (r.status === 'ok' && r.access_token) {
          await onConnected(r.access_token)
          return
        }
        if (r.status === 'slow_down') interval = (r.interval || interval) + 1
        else if (r.status === 'denied') throw new Error('Autorização cancelada no GitHub.')
        else if (r.status === 'expired') throw new Error('O código expirou. Tenta outra vez.')
        else if (r.status === 'error') throw new Error(r.error || 'Erro no login do GitHub.')
      }
    } catch (e: any) {
      toast(e.message, 'error')
    } finally {
      setBusy(false)
      setDevice(null)
    }
  }

  async function connectPat() {
    setBusy(true)
    try {
      await onConnected(pat.trim())
    } catch (e: any) {
      toast(e.message, 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div>
      <div className="mb-4 flex gap-1 rounded-xl bg-panel-2 p-1 text-sm">
        {(
          [
            ['oauth', 'Entrar com a conta GitHub', LogIn],
            ['pat', 'Usar um token pessoal', KeyRound],
          ] as const
        ).map(([id, label, Icon]) => (
          <button key={id} onClick={() => setTab(id)} className={cx('flex flex-1 items-center justify-center gap-2 rounded-lg py-2', tab === id ? 'bg-panel font-medium shadow-sm' : 'text-muted')}>
            <Icon className="size-4" /> {label}
          </button>
        ))}
      </div>

      {tab === 'oauth' ? (
        <div className="space-y-4">
          <p className="text-sm text-muted">
            Entras no próprio GitHub (com o teu e-mail ou nome de utilizador e senha) e autorizas o Forja. A tua senha nunca passa pelo Forja.
          </p>
          {device ? (
            <div className="rounded-xl border border-accent/40 bg-accent-soft p-5 text-center">
              <p className="text-sm">Na página do GitHub que abriu, introduz este código:</p>
              <p className="my-3 font-mono text-3xl font-bold tracking-widest">{device.user_code}</p>
              <div className="flex justify-center gap-2">
                <Button size="sm" onClick={() => navigator.clipboard.writeText(device.user_code)}>
                  <Copy className="size-3.5" /> Copiar código
                </Button>
                <a href={device.verification_uri} target="_blank" rel="noreferrer">
                  <Button size="sm" variant="primary">
                    Abrir github.com/login/device <ExternalLink className="size-3.5" />
                  </Button>
                </a>
              </div>
              <p className="mt-3 flex items-center justify-center gap-2 text-xs text-muted">
                <Spinner className="size-3" /> À espera da tua autorização no GitHub…
              </p>
            </div>
          ) : (
            <Button variant="primary" onClick={startDevice} loading={busy}>
              <Github className="size-4" /> Entrar com GitHub
            </Button>
          )}
          {!envClientId && (
            <div className="rounded-xl border border-line">
              <button onClick={() => setShowSetup((s) => !s)} className="flex w-full items-center gap-2 px-4 py-3 text-left text-sm font-medium">
                {showSetup ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}
                Configuração única: criar a tua OAuth App do GitHub {clientId ? '✓' : ''}
              </button>
              {showSetup && (
                <div className="space-y-3 border-t border-line px-4 py-4 text-sm">
                  <ol className="list-decimal space-y-1.5 pl-5 text-muted">
                    <li>
                      Abre{' '}
                      <a className="text-accent underline" href="https://github.com/settings/applications/new" target="_blank" rel="noreferrer">
                        github.com/settings/applications/new
                      </a>
                      .
                    </li>
                    <li>
                      <b className="text-fg">Application name:</b> Forja · <b className="text-fg">Homepage URL</b> e <b className="text-fg">Authorization callback URL:</b>{' '}
                      <code className="rounded bg-panel-2 px-1">{location.origin}</code>
                    </li>
                    <li>
                      Marca <b className="text-fg">Enable Device Flow</b> e carrega em <b className="text-fg">Register application</b>.
                    </li>
                    <li>
                      Copia o <b className="text-fg">Client ID</b> (não precisas do Client secret) e cola aqui:
                    </li>
                  </ol>
                  <Input value={clientId} onChange={(e) => setClientId(e.target.value)} placeholder="Ov23li…" />
                  <p className="text-xs text-muted">Na Vercel podes, em alternativa, definir a variável de ambiente GITHUB_CLIENT_ID.</p>
                </div>
              )}
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          <Label
            hint={
              <a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-accent underline">
                criar token <ExternalLink className="size-3" />
              </a>
            }
          >
            Fine-grained token com acesso aos repositórios · permissões Contents e Administration: Read and write
          </Label>
          <Input type="password" value={pat} onChange={(e) => setPat(e.target.value)} placeholder="github_pat_…" />
          <Button variant="primary" onClick={connectPat} loading={busy} disabled={!pat.trim()}>
            Ligar GitHub
          </Button>
        </div>
      )}
    </div>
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
function SupabaseCard({ settings, onChange }: { settings: AppSettings; onChange: () => void }) {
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
      await repo.saveSettings({ supabase_token: token.trim() })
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
    await repo.saveSettings({ supabase_token: '' })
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
      subtitle="Liga a tua conta Supabase existente para usares e alterares as tuas bases de dados nos projetos."
      badge={connected ? <Connected who={projects ? `${projects.length} projeto(s)` : 'ligado'} /> : undefined}
    >
      {connected ? (
        <>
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
        </>
      ) : (
        <div className="space-y-3">
          <Label
            hint={
              <a href="https://supabase.com/dashboard/account/tokens" target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-accent underline">
                criar token <ExternalLink className="size-3" />
              </a>
            }
          >
            Access token da tua conta Supabase (Account → Access Tokens → Generate new token)
          </Label>
          <Input type="password" value={token} onChange={(e) => setToken(e.target.value)} placeholder="sbp_…" />
          <Button variant="primary" onClick={connect} loading={busy} disabled={!token.trim()}>
            Ligar Supabase
          </Button>
          <p className="text-xs text-muted">O token permite listar os teus projetos, ler as chaves públicas e executar SQL. Fica guardado só no teu armazenamento do Forja.</p>
        </div>
      )}
    </Card>
  )
}
