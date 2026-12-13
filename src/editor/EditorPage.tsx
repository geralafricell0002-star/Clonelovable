import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, Code2, Database, Download, Eye, History, PanelLeftClose, PanelLeftOpen, Upload } from 'lucide-react'
import Github from '@/components/GithubIcon'
import { repo, uid, nowIso } from '@/lib/repo'
import { continueRun, runAgent, type FileStore } from '@/lib/agent'
import { SPEED_HINT, modelOptions } from '@/lib/providers'
import type { AgentRun, AiProvider, Project, ProjectFile, Version } from '@/lib/types'
import { downloadZip } from '@/lib/zip'
import { cx } from '@/lib/util'
import { IconButton, Spinner, useToast } from '@/components/ui'
import { ThemeToggle } from '@/components/Layout'
import Logo from '@/components/Logo'
import FileTree from './FileTree'
import CodePane from './CodePane'
import Preview from './Preview'
import ChatPanel, { type SendPayload } from './ChatPanel'
import HistoryPanel from './HistoryPanel'
import IntegrationsDialog from './IntegrationsDialog'

type View = 'preview' | 'code'

export default function EditorPage() {
  const { id = '' } = useParams()
  const navigate = useNavigate()
  const toast = useToast()

  const [project, setProject] = useState<Project | null | undefined>(undefined)
  const [files, setFiles] = useState<Record<string, string>>({})
  const filesRef = useRef(files)
  filesRef.current = files

  const [view, setView] = useState<View>('preview')
  const [tabs, setTabs] = useState<string[]>([])
  const [active, setActive] = useState<string | null>(null)
  const [dirty, setDirty] = useState<Set<string>>(new Set())
  const saveTimers = useRef<Record<string, ReturnType<typeof setTimeout>>>({})

  const [runs, setRuns] = useState<AgentRun[]>([])
  const [providers, setProviders] = useState<AiProvider[]>([])
  const [lastChoice, setLastChoice] = useState<{ provider?: string; model?: string }>({})
  const [working, setWorking] = useState(false)
  const abortRef = useRef<AbortController | null>(null)

  const [chatOpen, setChatOpen] = useState(true)
  const [chatWidth, setChatWidth] = useState(() => Number(localStorage.getItem('forja-chat-w')) || 400)
  const [historyOpen, setHistoryOpen] = useState(false)
  const [versions, setVersions] = useState<Version[] | null>(null)
  const [previewVersion, setPreviewVersion] = useState<Version | null>(null)
  const [integrations, setIntegrations] = useState<null | 'github' | 'supabase' | 'zip'>(null)
  const [previewKey, setPreviewKey] = useState(0)
  const [editingName, setEditingName] = useState(false)

  // ---------- carregar ----------
  useEffect(() => {
    let alive = true
    ;(async () => {
      try {
        const p = await repo.getProject(id)
        if (!alive) return
        if (!p) return setProject(null)
        const [fl, rs, pv, st] = await Promise.all([repo.listFiles(id), repo.listRuns(id), repo.listProviders(), repo.getSettings()])
        if (!alive) return
        const map = Object.fromEntries(fl.map((f) => [f.path, f.content]))
        setFiles(map)
        setRuns(rs.map((r) => (r.status === 'running' ? { ...r, status: 'cancelled' } : r)))
        setProviders(pv)
        setLastChoice({ provider: st.last_provider_id, model: st.last_model })
        const first = ['src/App.tsx', 'index.html'].find((x) => x in map) || Object.keys(map)[0] || null
        if (first) {
          setTabs([first])
          setActive(first)
        }
        setProject(p)
      } catch (e: any) {
        toast(e.message, 'error')
        setProject(null)
      }
    })()
    return () => {
      alive = false
    }
  }, [id, toast])

  const loadVersions = useCallback(() => repo.listVersions(id).then(setVersions), [id])
  useEffect(() => {
    if (historyOpen) loadVersions()
  }, [historyOpen, loadVersions])

  // ---------- ficheiros ----------
  const persistFile = useCallback(
    (path: string, content: string) => {
      clearTimeout(saveTimers.current[path])
      saveTimers.current[path] = setTimeout(async () => {
        try {
          await repo.putFile(id, path, content)
          setDirty((d) => {
            const n = new Set(d)
            n.delete(path)
            return n
          })
        } catch (e: any) {
          toast(`Erro ao guardar ${path}: ${e.message}`, 'error')
        }
      }, 800)
    },
    [id, toast],
  )

  function editFile(path: string, content: string) {
    setFiles((f) => ({ ...f, [path]: content }))
    setDirty((d) => new Set(d).add(path))
    persistFile(path, content)
  }

  function openFile(path: string) {
    setTabs((t) => (t.includes(path) ? t : [...t, path]))
    setActive(path)
    setView('code')
  }

  function closeTab(path: string) {
    setTabs((t) => {
      const next = t.filter((x) => x !== path)
      if (active === path) setActive(next[next.length - 1] ?? null)
      return next
    })
  }

  async function createFile(path: string) {
    if (path in filesRef.current) return openFile(path)
    setFiles((f) => ({ ...f, [path]: '' }))
    await repo.putFile(id, path, '')
    openFile(path)
  }

  async function renameFile(from: string, to: string) {
    if (to in filesRef.current) return toast('Já existe um ficheiro com esse nome.', 'error')
    const content = filesRef.current[from] ?? ''
    setFiles((f) => {
      const n = { ...f, [to]: content }
      delete n[from]
      return n
    })
    setTabs((t) => t.map((x) => (x === from ? to : x)))
    if (active === from) setActive(to)
    await repo.putFile(id, to, content)
    await repo.deleteFile(id, from)
  }

  async function deleteFile(path: string) {
    setFiles((f) => {
      const n = { ...f }
      delete n[path]
      return n
    })
    closeTab(path)
    await repo.deleteFile(id, path)
  }

  // Ctrl+S grava já
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 's') {
        e.preventDefault()
        for (const p of dirty) {
          clearTimeout(saveTimers.current[p])
          repo.putFile(id, p, filesRef.current[p] ?? '').then(() =>
            setDirty((d) => {
              const n = new Set(d)
              n.delete(p)
              return n
            }),
          )
        }
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [dirty, id])

  // ---------- agente ----------
  const store: FileStore = useMemo(
    () => ({
      list: () => Object.entries(filesRef.current).map(([path, c]) => ({ path, size: new Blob([c]).size })),
      read: (p) => filesRef.current[p],
      write: async (p, content) => {
        filesRef.current = { ...filesRef.current, [p]: content }
        setFiles(filesRef.current)
        await repo.putFile(id, p, content)
      },
      remove: async (p) => {
        const n = { ...filesRef.current }
        delete n[p]
        filesRef.current = n
        setFiles(n)
        await repo.deleteFile(id, p)
      },
    }),
    [id],
  )

  const updateRun = useCallback((r: AgentRun) => setRuns((rs) => (rs.some((x) => x.id === r.id) ? rs.map((x) => (x.id === r.id ? r : x)) : [...rs, r])), [])

  async function supabaseContext() {
    if (!project?.supabase_ref) return undefined
    const st = await repo.getSettings()
    if (!st.supabase_token) return undefined
    return { ref: project.supabase_ref, url: project.supabase_url || '', name: project.supabase_name || '', token: st.supabase_token }
  }

  // Alternativas automáticas: outros modelos rápidos do mesmo fornecedor (as quotas gratuitas são por modelo)
  // e depois os modelos padrão dos outros fornecedores ativos.
  function buildFallbacks(provider: AiProvider, model: string) {
    const out: { provider: AiProvider; model: string }[] = []
    const same = modelOptions(provider).recommended.filter((m) => m !== model && !/lento/.test(SPEED_HINT[m] || ''))
    for (const m of same.slice(0, 3)) out.push({ provider, model: m })
    for (const p of providers) if (p.enabled && p.id !== provider.id && p.default_model) out.push({ provider: p, model: p.default_model })
    return out
  }

  async function execute(run: AgentRun, provider: AiProvider) {
    setWorking(true)
    const ctrl = new AbortController()
    abortRef.current = ctrl
    const before = { ...filesRef.current }
    try {
      const done = await runAgent({
        run,
        provider,
        files: store,
        template: project?.template || 'vite-react-ts',
        supabase: await supabaseContext(),
        fallbacks: buildFallbacks(provider, run.model),
        history: runs,
        signal: ctrl.signal,
        onUpdate: updateRun,
        persist: (r) => repo.saveRun(r),
      })
      // Versões só quando o pedido mudou ficheiros (uma "antes" e uma "depois")
      if (done.changed_files.length) {
        await repo.createVersion(id, `Antes: ${done.prompt.slice(0, 80)}`, before).catch(() => {})
        await repo.createVersion(id, done.summary?.slice(0, 160) || `Depois: ${done.prompt.slice(0, 80)}`, { ...filesRef.current })
        if (historyOpen) loadVersions()
      }
      if (done.status === 'done' && done.changed_files.length) setView('preview')
    } finally {
      setWorking(false)
      abortRef.current = null
    }
  }

  async function send(p: SendPayload) {
    const provider = providers.find((x) => x.id === p.providerId)
    if (!provider) return toast('Fornecedor não encontrado.', 'error')
    repo.saveSettings({ last_provider_id: provider.id, last_model: p.model }).catch(() => {})
    setLastChoice({ provider: provider.id, model: p.model })
    const run: AgentRun = {
      id: uid(),
      project_id: id,
      prompt: p.prompt,
      images: p.images,
      mode: p.mode,
      effort: p.effort,
      provider_id: provider.id,
      provider_name: provider.name,
      model: p.model,
      status: 'running',
      step: 0,
      rounds_cap: 16,
      tokens_in: 0,
      tokens_out: 0,
      error: null,
      summary: null,
      messages: [],
      events: [],
      changed_files: [],
      created_at: nowIso(),
      updated_at: nowIso(),
    }
    updateRun(run)
    await execute(run, provider)
  }

  async function resume(r: AgentRun, choice?: { providerId: string; model: string }) {
    const chosen = choice && providers.find((x) => x.id === choice.providerId)
    const provider = chosen || providers.find((x) => x.id === r.provider_id)
    if (!provider) return toast('O fornecedor deste pedido já não existe.', 'error')
    const next = continueRun(r, chosen ? { provider: chosen, model: choice!.model } : undefined)
    updateRun(next)
    await execute(next, provider)
  }

  // pedido automático vindo da página Início
  const autoSent = useRef(false)
  useEffect(() => {
    if (!project || autoSent.current || !providers.length) return
    const key = `forja-autoprompt:${project.id}`
    const prompt = sessionStorage.getItem(key)
    if (!prompt) return
    autoSent.current = true
    sessionStorage.removeItem(key)
    const prov = providers.find((x) => x.id === lastChoice.provider && x.enabled) || providers.find((x) => x.enabled)
    if (!prov) return
    send({ prompt, mode: 'build', providerId: prov.id, model: prov.id === lastChoice.provider && lastChoice.model ? lastChoice.model : prov.default_model, images: [], effort: (localStorage.getItem('forja-effort') as 'low') || 'low' })
  }, [project, providers]) // eslint-disable-line react-hooks/exhaustive-deps

  // ---------- versões ----------
  async function saveVersion() {
    await repo.createVersion(id, 'Guardado manualmente', { ...filesRef.current })
    toast('Versão guardada.', 'ok')
    loadVersions()
  }
  async function restore(v: Version) {
    await repo.createVersion(id, `Antes de restaurar v${v.number}`, { ...filesRef.current })
    const list: ProjectFile[] = Object.entries(v.files).map(([path, content]) => ({ path, content }))
    await repo.replaceAllFiles(id, list)
    setFiles({ ...v.files })
    setTabs((t) => t.filter((x) => x in v.files))
    if (active && !(active in v.files)) setActive(null)
    setPreviewVersion(null)
    setPreviewKey((k) => k + 1)
    toast(`Versão v${v.number} restaurada.`, 'ok')
    loadVersions()
  }

  // ---------- divisória do chat ----------
  function startDrag(e: React.MouseEvent) {
    e.preventDefault()
    const startX = e.clientX
    const startW = chatWidth
    const move = (ev: MouseEvent) => setChatWidth(Math.min(700, Math.max(300, startW + ev.clientX - startX)))
    const up = () => {
      window.removeEventListener('mousemove', move)
      window.removeEventListener('mouseup', up)
      document.body.style.cursor = ''
      setChatWidth((w) => {
        localStorage.setItem('forja-chat-w', String(w))
        return w
      })
    }
    document.body.style.cursor = 'col-resize'
    window.addEventListener('mousemove', move)
    window.addEventListener('mouseup', up)
  }

  const fileList = useMemo(() => Object.keys(files).sort(), [files])
  const filesArray = useMemo(() => Object.entries(files).map(([path, content]) => ({ path, content })), [files])
  const totalTokens = runs.reduce((a, r) => a + r.tokens_in + r.tokens_out, 0)

  if (project === undefined)
    return (
      <div className="flex h-full items-center justify-center">
        <Spinner className="size-6" />
      </div>
    )
  if (project === null)
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3">
        <p>Projeto não encontrado.</p>
        <Link to="/projetos" className="text-accent underline">
          Voltar aos projetos
        </Link>
      </div>
    )

  const shownFiles = previewVersion ? previewVersion.files : files

  return (
    <div className="flex h-full flex-col">
      {/* barra superior */}
      <header className="flex h-12 shrink-0 items-center gap-2 border-b border-line bg-panel px-2">
        <Link to="/" title="Início" className="px-1">
          <Logo size={26} />
        </Link>
        <IconButton label="Voltar aos projetos" onClick={() => navigate('/projetos')}>
          <ArrowLeft className="size-4" />
        </IconButton>
        <IconButton label={chatOpen ? 'Esconder chat' : 'Mostrar chat'} onClick={() => setChatOpen((o) => !o)}>
          {chatOpen ? <PanelLeftClose className="size-4" /> : <PanelLeftOpen className="size-4" />}
        </IconButton>
        {editingName ? (
          <input
            autoFocus
            defaultValue={project.name}
            onBlur={async (e) => {
              const name = e.target.value.trim()
              setEditingName(false)
              if (name && name !== project.name) {
                await repo.updateProject(project.id, { name })
                setProject({ ...project, name })
              }
            }}
            onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
            className="h-8 rounded-md border border-accent bg-panel px-2 text-sm outline-none"
          />
        ) : (
          <button onClick={() => setEditingName(true)} className="max-w-64 truncate rounded-md px-2 py-1 text-sm font-medium hover:bg-panel-2" title="Renomear">
            {project.name}
          </button>
        )}
        <span className="hidden text-xs text-muted lg:inline">{totalTokens ? `${totalTokens.toLocaleString('pt-PT')} tokens usados` : ''}</span>

        <div className="mx-auto flex rounded-lg border border-line p-0.5">
          <button onClick={() => setView('preview')} className={cx('flex items-center gap-1.5 rounded-md px-3 py-1 text-xs', view === 'preview' ? 'bg-panel-2 font-medium' : 'text-muted')}>
            <Eye className="size-3.5" /> Prévia
          </button>
          <button onClick={() => setView('code')} className={cx('flex items-center gap-1.5 rounded-md px-3 py-1 text-xs', view === 'code' ? 'bg-panel-2 font-medium' : 'text-muted')}>
            <Code2 className="size-3.5" /> Código
          </button>
        </div>

        <IconButton label="Histórico de versões" active={historyOpen} onClick={() => setHistoryOpen((o) => !o)}>
          <History className="size-4" />
        </IconButton>
        <IconButton label="Exportar ZIP" onClick={() => downloadZip(project.name, filesArray)}>
          <Download className="size-4" />
        </IconButton>
        <ThemeToggle />
        <button
          onClick={() => setIntegrations('supabase')}
          className={cx('flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs', project.supabase_ref ? 'border-ok/40 text-ok' : 'border-line text-muted hover:text-fg')}
          title={project.supabase_ref ? `Supabase: ${project.supabase_name}` : 'Ligar Supabase'}
        >
          <Database className="size-3.5" /> <span className="hidden xl:inline">{project.supabase_ref ? project.supabase_name : 'Supabase'}</span>
        </button>
        <button
          onClick={() => setIntegrations('github')}
          className={cx('flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs', project.github_repo ? 'border-ok/40 text-ok' : 'border-line text-muted hover:text-fg')}
          title={project.github_repo ? `GitHub: ${project.github_repo}` : 'Ligar GitHub'}
        >
          <Github className="size-3.5" /> <span className="hidden max-w-40 truncate xl:inline">{project.github_repo ? project.github_repo.split('/')[1] : 'GitHub'}</span>
        </button>
        <button onClick={() => setIntegrations('github')} className="ml-1 flex h-8 items-center gap-1.5 rounded-lg bg-accent px-3 text-xs font-medium text-accent-fg">
          <Upload className="size-3.5" /> {project.github_repo ? 'Enviar' : 'Publicar'}
        </button>
      </header>

      <div className="flex min-h-0 flex-1">
        {chatOpen && (
          <>
            <div className="shrink-0 border-r border-line bg-bg max-md:fixed max-md:inset-0 max-md:top-12 max-md:z-30 max-md:!w-full" style={{ width: chatWidth }}>
              <ChatPanel
                runs={runs}
                providers={providers}
                working={working}
                defaultProviderId={lastChoice.provider}
                defaultModel={lastChoice.model}
                onSend={send}
                onStop={() => abortRef.current?.abort()}
                onContinue={resume}
              />
            </div>
            <div onMouseDown={startDrag} className="w-1 shrink-0 cursor-col-resize bg-transparent hover:bg-accent/40 max-md:hidden" role="separator" aria-label="Redimensionar chat" />
          </>
        )}

        <div className="flex min-w-0 flex-1">
          {view === 'code' ? (
            <div className="flex min-w-0 flex-1">
              <div className="w-56 shrink-0 border-r border-line bg-panel">
                <FileTree paths={fileList} active={active} dirty={dirty} onOpen={openFile} onCreate={createFile} onRename={renameFile} onDelete={deleteFile} />
              </div>
              <div className="min-w-0 flex-1 bg-panel">
                <CodePane
                  tabs={tabs}
                  active={active}
                  dirty={dirty}
                  value={active ? files[active] ?? '' : ''}
                  onSelect={setActive}
                  onClose={closeTab}
                  onChange={(v) => active && editFile(active, v)}
                  readOnly={working}
                />
              </div>
            </div>
          ) : (
            <div className="relative min-w-0 flex-1">
              {previewVersion && (
                <div className="absolute inset-x-0 top-10 z-10 flex items-center justify-center gap-3 bg-accent px-3 py-1.5 text-xs text-accent-fg">
                  A ver a versão v{previewVersion.number}
                  <button className="underline" onClick={() => restore(previewVersion)}>
                    Restaurar
                  </button>
                  <button className="underline" onClick={() => setPreviewVersion(null)}>
                    Voltar à atual
                  </button>
                </div>
              )}
              <Preview files={shownFiles} template={project.template} version={previewKey + (previewVersion ? 10000 + previewVersion.number : 0)} />
            </div>
          )}
          {historyOpen && (
            <HistoryPanel
              versions={versions}
              current={files}
              onClose={() => setHistoryOpen(false)}
              onSave={saveVersion}
              onRestore={restore}
              onPreview={(v) => {
                setPreviewVersion(v)
                setView('preview')
              }}
            />
          )}
        </div>
      </div>

      <IntegrationsDialog
        open={!!integrations}
        initialTab={integrations || 'github'}
        onClose={() => setIntegrations(null)}
        project={project}
        files={files}
        onProjectChange={(patch) => setProject((cur) => (cur ? { ...cur, ...patch } : cur))}
        onReplaceFiles={(list) => {
          const map = Object.fromEntries(list.map((f) => [f.path, f.content]))
          filesRef.current = map
          setFiles(map)
          setTabs((t) => t.filter((x) => x in map))
          setPreviewKey((k) => k + 1)
        }}
        onWriteFiles={async (list) => {
          for (const f of list) await store.write(f.path, f.content)
          setPreviewKey((k) => k + 1)
        }}
      />
    </div>
  )
}
