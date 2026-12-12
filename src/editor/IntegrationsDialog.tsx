import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowDownToLine, ArrowUpFromLine, Database, Download, ExternalLink, Link2, Play, Unplug } from 'lucide-react'
import { repo } from '@/lib/repo'
import { GitConflictError, ghBranches, ghCreateRepo, ghListRepos, ghPush, type GhRepo } from '@/lib/github'
import { sbListProjects, sbPublicKey, sbSql, sbTables, sbUrl, supabaseClientFiles, type SbProject } from '@/lib/supabaseMgmt'
import { pullFromGithub } from '@/lib/sync'
import type { AppSettings, Project, ProjectFile } from '@/lib/types'
import { downloadZip, slug } from '@/lib/zip'
import { cx, nowIso, timeAgo } from '@/lib/util'
import { Button, Input, Label, Modal, Select, Spinner, Textarea, useToast } from '@/components/ui'
import Github from '@/components/GithubIcon'

type Tab = 'github' | 'supabase' | 'zip'

export default function IntegrationsDialog({
  open,
  initialTab = 'github',
  onClose,
  project,
  files,
  onProjectChange,
  onReplaceFiles,
  onWriteFiles,
}: {
  open: boolean
  initialTab?: Tab
  onClose: () => void
  project: Project
  files: Record<string, string>
  onProjectChange: (p: Partial<Project>) => void
  onReplaceFiles: (files: ProjectFile[]) => void
  onWriteFiles: (files: ProjectFile[]) => Promise<void>
}) {
  const [tab, setTab] = useState<Tab>(initialTab)
  const [settings, setSettings] = useState<AppSettings | null>(null)
  useEffect(() => {
    if (!open) return
    setTab(initialTab)
    repo.getSettings().then(setSettings)
  }, [open, initialTab])

  const tabs: [Tab, string, React.ReactNode][] = [
    ['github', 'GitHub', <Github key="g" className="size-4" />],
    ['supabase', 'Supabase', <Database key="s" className="size-4" />],
    ['zip', 'Exportar', <Download key="z" className="size-4" />],
  ]

  return (
    <Modal open={open} onClose={onClose} title="Integrações" wide>
      <div className="mb-5 flex gap-1 rounded-xl bg-panel-2 p-1 text-sm">
        {tabs.map(([id, label, icon]) => (
          <button key={id} onClick={() => setTab(id)} className={cx('flex flex-1 items-center justify-center gap-2 rounded-lg py-2', tab === id ? 'bg-panel font-medium shadow-sm' : 'text-muted')}>
            {icon} {label}
            {id === 'github' && project.github_repo && <span className="size-1.5 rounded-full bg-ok" />}
            {id === 'supabase' && project.supabase_ref && <span className="size-1.5 rounded-full bg-ok" />}
          </button>
        ))}
      </div>
      {!settings ? (
        <Spinner />
      ) : tab === 'github' ? (
        <GithubTab settings={settings} project={project} files={files} onProjectChange={onProjectChange} onReplaceFiles={onReplaceFiles} />
      ) : tab === 'supabase' ? (
        <SupabaseTab settings={settings} project={project} files={files} onProjectChange={onProjectChange} onWriteFiles={onWriteFiles} />
      ) : (
        <div className="flex items-center justify-between rounded-xl border border-line p-4">
          <div>
            <p className="font-medium">Exportar ZIP</p>
            <p className="text-xs text-muted">Descarrega o código para correr com npm install e npm run dev.</p>
          </div>
          <Button onClick={() => downloadZip(project.name, Object.entries(files).map(([path, content]) => ({ path, content })))}>
            <Download className="size-4" /> ZIP
          </Button>
        </div>
      )}
    </Modal>
  )
}

const NotConnected = ({ what }: { what: string }) => (
  <p className="rounded-xl border border-line p-4 text-sm text-muted">
    Primeiro liga a tua conta {what} em{' '}
    <Link to="/conexoes" className="text-accent underline">
      Conexões
    </Link>
    .
  </p>
)

// ===================== GitHub =====================
function GithubTab({
  settings,
  project,
  files,
  onProjectChange,
  onReplaceFiles,
}: {
  settings: AppSettings
  project: Project
  files: Record<string, string>
  onProjectChange: (p: Partial<Project>) => void
  onReplaceFiles: (files: ProjectFile[]) => void
}) {
  const token = settings.github_token
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState<'' | 'push' | 'pull' | 'force'>('')
  const [progress, setProgress] = useState('')
  const [conflict, setConflict] = useState(false)
  const [result, setResult] = useState<string | null>(null)
  const toast = useToast()
  if (!token) return <NotConnected what="GitHub" />

  const list = Object.entries(files).map(([path, content]) => ({ path, content }))

  async function push(force = false) {
    setBusy(force ? 'force' : 'push')
    setResult(null)
    try {
      const r = await ghPush(token!, project.github_repo!, project.github_branch || 'main', list, message.trim() || 'Atualização a partir do Forja', {
        expectedSha: project.github_sha,
        force,
        onProgress: setProgress,
      })
      const patch = { github_sha: r.sha, github_synced_at: nowIso() }
      await repo.updateProject(project.id, patch)
      onProjectChange(patch)
      setConflict(false)
      setMessage('')
      if (r.unchanged) toast('Nada para enviar: o GitHub já está igual.', 'info')
      else {
        setResult(r.url)
        toast(`Enviado: ${r.changed} alterado(s), ${r.deleted} apagado(s).`, 'ok')
      }
    } catch (e: any) {
      if (e instanceof GitConflictError) setConflict(true)
      toast(e.message, 'error')
    } finally {
      setBusy('')
      setProgress('')
    }
  }

  async function pull() {
    if (!confirm('Substituir os ficheiros do editor pela versão atual do GitHub? A versão atual fica guardada no histórico.')) return
    setBusy('pull')
    try {
      const r = await pullFromGithub(token!, project, files, setProgress)
      onReplaceFiles(r.files)
      onProjectChange(r.patch)
      setConflict(false)
      toast(`Atualizado a partir do GitHub (${r.files.length} ficheiros).`, 'ok')
    } catch (e: any) {
      toast(e.message, 'error')
    } finally {
      setBusy('')
      setProgress('')
    }
  }

  if (!project.github_repo) return <LinkRepo token={token} project={project} files={list} onProjectChange={onProjectChange} onReplaceFiles={onReplaceFiles} />

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3 rounded-xl border border-line p-4">
        <Github className="size-5" />
        <div className="min-w-0 flex-1">
          <a href={`https://github.com/${project.github_repo}/tree/${project.github_branch || 'main'}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-medium hover:underline">
            {project.github_repo} <ExternalLink className="size-3.5" />
          </a>
          <p className="text-xs text-muted">
            ramo {project.github_branch || 'main'} · {project.github_synced_at ? `sincronizado ${timeAgo(project.github_synced_at)}` : 'ainda não sincronizado'}
          </p>
        </div>
        <Button
          size="sm"
          variant="ghost"
          onClick={async () => {
            if (!confirm('Desligar este projeto do repositório? Os ficheiros ficam no editor e no GitHub.')) return
            const patch = { github_repo: null, github_branch: null, github_sha: null, github_synced_at: null }
            await repo.updateProject(project.id, patch)
            onProjectChange(patch)
          }}
        >
          <Unplug className="size-4" /> Desligar
        </Button>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <div className="rounded-xl border border-line p-4">
          <p className="flex items-center gap-2 font-medium">
            <ArrowUpFromLine className="size-4" /> Enviar alterações
          </p>
          <p className="mt-1 text-xs text-muted">Cria um commit só com os ficheiros que mudaste. Imagens e outros ficheiros não editáveis ficam intactos.</p>
          <Input className="mt-3" value={message} onChange={(e) => setMessage(e.target.value)} placeholder="Mensagem do commit (opcional)" />
          <div className="mt-3 flex flex-wrap gap-2">
            <Button variant="primary" onClick={() => push(false)} loading={busy === 'push'} disabled={!!busy}>
              Enviar para o GitHub
            </Button>
            {conflict && (
              <Button variant="danger" onClick={() => push(true)} loading={busy === 'force'} disabled={!!busy}>
                Enviar mesmo assim
              </Button>
            )}
          </div>
        </div>
        <div className="rounded-xl border border-line p-4">
          <p className="flex items-center gap-2 font-medium">
            <ArrowDownToLine className="size-4" /> Puxar do GitHub
          </p>
          <p className="mt-1 text-xs text-muted">Traz para o editor as alterações feitas no GitHub (por ti ou por outros). A versão atual fica no histórico.</p>
          <Button className="mt-3" onClick={pull} loading={busy === 'pull'} disabled={!!busy}>
            Puxar agora
          </Button>
        </div>
      </div>
      {progress && <p className="text-xs text-accent">{progress}</p>}
      {result && (
        <a href={result} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-sm text-accent underline">
          Ver o commit no GitHub <ExternalLink className="size-3.5" />
        </a>
      )}
      <p className="text-xs text-muted">Se o repositório estiver ligado à Vercel ou Netlify, cada envio publica o site automaticamente.</p>
    </div>
  )
}

function LinkRepo({
  token,
  project,
  files,
  onProjectChange,
  onReplaceFiles,
}: {
  token: string
  project: Project
  files: ProjectFile[]
  onProjectChange: (p: Partial<Project>) => void
  onReplaceFiles: (files: ProjectFile[]) => void
}) {
  const [repos, setRepos] = useState<GhRepo[] | null>(null)
  const [target, setTarget] = useState('__new')
  const [branches, setBranches] = useState<string[]>([])
  const [branch, setBranch] = useState('main')
  const [newName, setNewName] = useState(slug(project.name))
  const [isPrivate, setIsPrivate] = useState(true)
  const [busy, setBusy] = useState('')
  const [progress, setProgress] = useState('')
  const toast = useToast()

  useEffect(() => {
    ghListRepos(token).then(setRepos).catch((e) => toast(e.message, 'error'))
  }, [token, toast])
  useEffect(() => {
    if (target === '__new') return setBranches([])
    const r = repos?.find((x) => x.full_name === target)
    setBranch(r?.default_branch || 'main')
    ghBranches(token, target).then(setBranches).catch(() => setBranches([]))
  }, [target, repos, token])

  async function link(mode: 'push' | 'pull') {
    setBusy(mode)
    try {
      let full = target
      if (target === '__new') {
        setProgress('A criar o repositório…')
        full = (await ghCreateRepo(token, newName.trim(), isPrivate)).full_name
      }
      const base = { github_repo: full, github_branch: branch || 'main' }
      const proj = { ...project, ...base, github_sha: null }
      if (mode === 'pull') {
        const r = await pullFromGithub(token, proj, Object.fromEntries(files.map((f) => [f.path, f.content])), setProgress)
        await repo.updateProject(project.id, base)
        onReplaceFiles(r.files)
        onProjectChange({ ...base, ...r.patch })
        toast(`Ligado a ${full} e ficheiros puxados.`, 'ok')
      } else {
        const r = await ghPush(token, full, branch || 'main', files, 'Projeto enviado a partir do Forja', { onProgress: setProgress, force: false })
        const patch = { ...base, github_sha: r.sha, github_synced_at: nowIso() }
        await repo.updateProject(project.id, patch)
        onProjectChange(patch)
        toast(`Ligado a ${full} e enviado.`, 'ok')
      }
    } catch (e: any) {
      toast(e.message, 'error')
    } finally {
      setBusy('')
      setProgress('')
    }
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted">Este projeto ainda não está ligado a um repositório. Escolhe um repositório existente ou cria um novo.</p>
      <div className="grid gap-3 md:grid-cols-[2fr_1fr]">
        <div>
          <Label>Repositório</Label>
          {repos === null ? (
            <Spinner />
          ) : (
            <Select value={target} onChange={(e) => setTarget(e.target.value)}>
              <option value="__new">+ Criar novo repositório</option>
              {repos.map((r) => (
                <option key={r.full_name} value={r.full_name}>
                  {r.full_name}
                  {r.private ? ' 🔒' : ''}
                </option>
              ))}
            </Select>
          )}
        </div>
        <div>
          <Label>Ramo</Label>
          {branches.length ? (
            <Select value={branch} onChange={(e) => setBranch(e.target.value)}>
              {branches.map((b) => (
                <option key={b}>{b}</option>
              ))}
            </Select>
          ) : (
            <Input value={branch} onChange={(e) => setBranch(e.target.value)} />
          )}
        </div>
      </div>
      {target === '__new' && (
        <div className="grid grid-cols-[1fr_auto] items-end gap-3">
          <div>
            <Label>Nome do novo repositório</Label>
            <Input value={newName} onChange={(e) => setNewName(e.target.value)} />
          </div>
          <label className="mb-2.5 flex items-center gap-2 text-sm">
            <input type="checkbox" checked={isPrivate} onChange={(e) => setIsPrivate(e.target.checked)} /> Privado
          </label>
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        <Button variant="primary" onClick={() => link('push')} loading={busy === 'push'} disabled={!!busy || (target === '__new' && !newName.trim())}>
          <Link2 className="size-4" /> Ligar e enviar este projeto
        </Button>
        {target !== '__new' && (
          <Button onClick={() => link('pull')} loading={busy === 'pull'} disabled={!!busy}>
            <ArrowDownToLine className="size-4" /> Ligar e trazer os ficheiros do repositório
          </Button>
        )}
      </div>
      {progress && <p className="text-xs text-accent">{progress}</p>}
      <p className="text-xs text-muted">
        Dica: para editar um repositório existente, o mais simples é ir a <b>Conexões</b> → GitHub → <b>Abrir no editor</b>.
      </p>
    </div>
  )
}

// ===================== Supabase =====================
function SupabaseTab({
  settings,
  project,
  files,
  onProjectChange,
  onWriteFiles,
}: {
  settings: AppSettings
  project: Project
  files: Record<string, string>
  onProjectChange: (p: Partial<Project>) => void
  onWriteFiles: (files: ProjectFile[]) => Promise<void>
}) {
  const token = settings.supabase_token
  const [projects, setProjects] = useState<SbProject[] | null>(null)
  const [sel, setSel] = useState('')
  const [busy, setBusy] = useState(false)
  const [tables, setTables] = useState<{ name: string; rows?: number }[] | null>(null)
  const [sql, setSql] = useState('select * from information_schema.tables where table_schema = \'public\';')
  const [sqlOut, setSqlOut] = useState<{ ok: boolean; data: unknown } | null>(null)
  const [running, setRunning] = useState(false)
  const toast = useToast()

  useEffect(() => {
    if (!token || project.supabase_ref) return
    sbListProjects(token)
      .then((p) => {
        setProjects(p)
        setSel(p[0]?.ref || '')
      })
      .catch((e) => toast(e.message, 'error'))
  }, [token, project.supabase_ref, toast])

  useEffect(() => {
    if (!token || !project.supabase_ref) return
    setTables(null)
    sbTables(token, project.supabase_ref)
      .then(setTables)
      .catch(() => setTables([]))
  }, [token, project.supabase_ref])

  if (!token) return <NotConnected what="Supabase" />

  async function link() {
    const p = projects?.find((x) => x.ref === sel)
    if (!p) return
    setBusy(true)
    try {
      const key = await sbPublicKey(token!, p.ref)
      const url = sbUrl(p.ref)
      await onWriteFiles(supabaseClientFiles(project.template, url, key, files))
      const patch = { supabase_ref: p.ref, supabase_name: p.name, supabase_url: url, supabase_anon_key: key }
      await repo.updateProject(project.id, patch)
      onProjectChange(patch)
      toast(
        project.template === 'static'
          ? 'Supabase ligado. Criei supabase.js (cliente em window.db).'
          : 'Supabase ligado. Criei src/lib/supabase.ts e adicionei @supabase/supabase-js.',
        'ok',
      )
    } catch (e: any) {
      toast(e.message, 'error')
    } finally {
      setBusy(false)
    }
  }

  async function run() {
    setRunning(true)
    setSqlOut(null)
    try {
      const data = await sbSql(token!, project.supabase_ref!, sql)
      setSqlOut({ ok: true, data })
      sbTables(token!, project.supabase_ref!).then(setTables).catch(() => {})
    } catch (e: any) {
      setSqlOut({ ok: false, data: e.message })
    } finally {
      setRunning(false)
    }
  }

  if (!project.supabase_ref)
    return (
      <div className="space-y-4">
        <p className="text-sm text-muted">Liga um projeto Supabase existente a este projeto. A app passa a ler e gravar dados nele, e o agente passa a poder criar e alterar tabelas.</p>
        {projects === null ? (
          <Spinner />
        ) : projects.length === 0 ? (
          <p className="text-sm text-muted">O teu token não tem acesso a nenhum projeto Supabase.</p>
        ) : (
          <>
            <div>
              <Label>Projeto Supabase</Label>
              <Select value={sel} onChange={(e) => setSel(e.target.value)}>
                {projects.map((p) => (
                  <option key={p.ref} value={p.ref}>
                    {p.name} ({p.ref} · {p.region})
                  </option>
                ))}
              </Select>
            </div>
            <Button variant="primary" onClick={link} loading={busy}>
              <Link2 className="size-4" /> Ligar a este projeto
            </Button>
          </>
        )}
      </div>
    )

  const rows = Array.isArray(sqlOut?.data) ? (sqlOut!.data as Record<string, unknown>[]) : null
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3 rounded-xl border border-line p-4">
        <Database className="size-5 text-[#3ecf8e]" />
        <div className="min-w-0 flex-1">
          <a href={`https://supabase.com/dashboard/project/${project.supabase_ref}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-medium hover:underline">
            {project.supabase_name || project.supabase_ref} <ExternalLink className="size-3.5" />
          </a>
          <p className="truncate text-xs text-muted">{project.supabase_url}</p>
        </div>
        <Button
          size="sm"
          variant="ghost"
          onClick={async () => {
            if (!confirm('Desligar o Supabase deste projeto? A base de dados não é alterada.')) return
            const patch = { supabase_ref: null, supabase_name: null, supabase_url: null, supabase_anon_key: null }
            await repo.updateProject(project.id, patch)
            onProjectChange(patch)
          }}
        >
          <Unplug className="size-4" /> Desligar
        </Button>
      </div>
      <div>
        <p className="mb-2 text-sm font-medium">Tabelas (schema public)</p>
        {tables === null ? (
          <Spinner />
        ) : tables.length === 0 ? (
          <p className="text-sm text-muted">Ainda não há tabelas. Pede ao agente (ex.: "cria uma tabela de produtos e mostra-os na página") ou usa o SQL abaixo.</p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {tables.map((t) => (
              <span key={t.name} className="rounded-lg bg-panel-2 px-2 py-1 text-xs">
                {t.name}
              </span>
            ))}
          </div>
        )}
      </div>
      <div>
        <Label>Executar SQL</Label>
        <Textarea rows={4} value={sql} onChange={(e) => setSql(e.target.value)} className="font-mono text-xs" />
        <Button className="mt-2" size="sm" onClick={run} loading={running}>
          <Play className="size-3.5" /> Executar
        </Button>
        {sqlOut && (
          <div className={cx('mt-3 max-h-64 overflow-auto rounded-lg border p-2 text-xs', sqlOut.ok ? 'border-line' : 'border-danger/40 text-danger')}>
            {!sqlOut.ok ? (
              String(sqlOut.data)
            ) : rows && rows.length ? (
              <table className="w-full text-left">
                <thead>
                  <tr>
                    {Object.keys(rows[0]).map((k) => (
                      <th key={k} className="border-b border-line px-2 py-1 font-medium">
                        {k}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.slice(0, 200).map((r, i) => (
                    <tr key={i}>
                      {Object.keys(rows[0]).map((k) => (
                        <td key={k} className="border-b border-line/50 px-2 py-1 font-mono">
                          {typeof r[k] === 'object' ? JSON.stringify(r[k]) : String(r[k] ?? '')}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <span className="text-ok">Executado com sucesso.</span>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
