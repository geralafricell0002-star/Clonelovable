import Github from '@/components/GithubIcon'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Copy, Download, MoreHorizontal, Pencil, Plus, Search, Trash2 } from 'lucide-react'
import { repo } from '@/lib/repo'
import { templateFiles } from '@/lib/templates'
import type { Project, Template } from '@/lib/types'
import { timeAgo } from '@/lib/util'
import { downloadZip } from '@/lib/zip'
import { Button, Empty, Input, Label, Modal, Select, useToast } from '@/components/ui'
import ProjectCard from '@/components/ProjectCard'
import GithubImportDialog from '@/components/GithubImportDialog'

export default function Projects() {
  const [projects, setProjects] = useState<Project[] | null>(null)
  const [q, setQ] = useState('')
  const [creating, setCreating] = useState(false)
  const [importing, setImporting] = useState(false)
  const [renaming, setRenaming] = useState<Project | null>(null)
  const toast = useToast()

  const load = useCallback(() => repo.listProjects().then(setProjects).catch((e) => toast(e.message, 'error')), [toast])
  useEffect(() => {
    load()
  }, [load])

  const filtered = useMemo(() => (projects || []).filter((p) => p.name.toLowerCase().includes(q.toLowerCase())), [projects, q])

  async function duplicate(p: Project) {
    const files = await repo.listFiles(p.id)
    await repo.createProject({ name: `${p.name} (cópia)`, template: p.template }, files)
    toast('Projeto duplicado.', 'ok')
    load()
  }
  async function remove(p: Project) {
    if (!confirm(`Apagar "${p.name}"? Esta ação não pode ser desfeita.`)) return
    await repo.deleteProject(p.id)
    toast('Projeto apagado.', 'ok')
    load()
  }
  async function exportZip(p: Project) {
    downloadZip(p.name, await repo.listFiles(p.id))
  }

  return (
    <div className="mx-auto max-w-6xl px-4 pb-16 md:px-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-semibold">Projetos</h1>
          <p className="text-sm text-muted">{projects ? `${projects.length} projeto(s)` : 'A carregar…'}</p>
        </div>
        <div className="flex gap-2">
          <Button onClick={() => setImporting(true)}>
            <Github className="size-4" /> Importar do GitHub
          </Button>
          <Button variant="primary" onClick={() => setCreating(true)}>
            <Plus className="size-4" /> Novo projeto
          </Button>
        </div>
      </div>
      <div className="relative mt-6 max-w-sm">
        <Search className="pointer-events-none absolute left-3 top-3 size-4 text-muted" />
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Pesquisar projetos…" className="pl-9" />
      </div>
      <div className="mt-6">
        {projects && filtered.length === 0 ? (
          <Empty title={q ? 'Nenhum projeto encontrado.' : 'Ainda não há projetos.'}>{!q && 'Cria o primeiro com o botão "Novo projeto".'}</Empty>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {filtered.map((p) => (
              <ProjectCard
                key={p.id}
                project={p}
                subtitle={`Atualizado ${timeAgo(p.updated_at)}`}
                menu={<CardMenu onRename={() => setRenaming(p)} onDuplicate={() => duplicate(p)} onZip={() => exportZip(p)} onDelete={() => remove(p)} />}
              />
            ))}
          </div>
        )}
      </div>
      <NewProjectDialog open={creating} onClose={() => setCreating(false)} />
      <RenameDialog project={renaming} onClose={() => setRenaming(null)} onDone={load} />
      <GithubImportDialog open={importing} onClose={() => setImporting(false)} />
    </div>
  )
}

function CardMenu(props: { onRename: () => void; onDuplicate: () => void; onZip: () => void; onDelete: () => void }) {
  const [open, setOpen] = useState(false)
  const item = 'flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-sm hover:bg-panel-2'
  const run = (fn: () => void) => () => {
    setOpen(false)
    fn()
  }
  return (
    <div className="relative">
      <button
        onClick={() => setOpen((o) => !o)}
        className="flex size-8 items-center justify-center rounded-lg bg-panel/80 text-muted backdrop-blur hover:text-fg"
        aria-label="Opções do projeto"
      >
        <MoreHorizontal className="size-4" />
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-10" onClick={() => setOpen(false)} />
          <div className="absolute right-0 z-20 mt-1 w-44 rounded-xl border border-line bg-panel p-1 shadow-xl">
            <button className={item} onClick={run(props.onRename)}>
              <Pencil className="size-4" /> Renomear
            </button>
            <button className={item} onClick={run(props.onDuplicate)}>
              <Copy className="size-4" /> Duplicar
            </button>
            <button className={item} onClick={run(props.onZip)}>
              <Download className="size-4" /> Exportar ZIP
            </button>
            <button className={`${item} text-danger`} onClick={run(props.onDelete)}>
              <Trash2 className="size-4" /> Apagar
            </button>
          </div>
        </>
      )}
    </div>
  )
}

function NewProjectDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [name, setName] = useState('')
  const [template, setTemplate] = useState<Template>('vite-react-ts')
  const [busy, setBusy] = useState(false)
  const navigate = useNavigate()
  const toast = useToast()
  async function create() {
    if (!name.trim()) return
    setBusy(true)
    try {
      const p = await repo.createProject({ name: name.trim(), template }, templateFiles(template, name.trim()))
      navigate(`/projeto/${p.id}`)
    } catch (e: any) {
      toast(e.message, 'error')
      setBusy(false)
    }
  }
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Novo projeto"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button variant="primary" loading={busy} onClick={create} disabled={!name.trim()}>
            Criar
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div>
          <Label>Nome</Label>
          <Input autoFocus value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && create()} />
        </div>
        <div>
          <Label>Tipo</Label>
          <Select value={template} onChange={(e) => setTemplate(e.target.value as Template)}>
            <option value="vite-react-ts">React + Vite (TypeScript)</option>
            <option value="static">HTML / CSS / JavaScript</option>
          </Select>
        </div>
      </div>
    </Modal>
  )
}

function RenameDialog({ project, onClose, onDone }: { project: Project | null; onClose: () => void; onDone: () => void }) {
  const [name, setName] = useState('')
  useEffect(() => setName(project?.name || ''), [project])
  async function save() {
    if (!project || !name.trim()) return
    await repo.updateProject(project.id, { name: name.trim() })
    onClose()
    onDone()
  }
  return (
    <Modal
      open={!!project}
      onClose={onClose}
      title="Renomear projeto"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button variant="primary" onClick={save}>
            Guardar
          </Button>
        </>
      }
    >
      <Input autoFocus value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && save()} />
    </Modal>
  )
}
