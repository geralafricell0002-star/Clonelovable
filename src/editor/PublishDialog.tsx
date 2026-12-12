import Github from '@/components/GithubIcon'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Download, ExternalLink } from 'lucide-react'
import { repo } from '@/lib/repo'
import { ghCreateRepo, ghListRepos, ghPush, type GhRepo } from '@/lib/github'
import type { Project, ProjectFile } from '@/lib/types'
import { downloadZip, slug } from '@/lib/zip'
import { Button, Input, Label, Modal, Select, Spinner, useToast } from '@/components/ui'

export default function PublishDialog({
  open,
  onClose,
  project,
  files,
  onProjectChange,
}: {
  open: boolean
  onClose: () => void
  project: Project
  files: ProjectFile[]
  onProjectChange: (p: Partial<Project>) => void
}) {
  const [token, setToken] = useState<string | null>(null)
  const [repos, setRepos] = useState<GhRepo[] | null>(null)
  const [target, setTarget] = useState<string>(project.github_repo || '__new')
  const [newName, setNewName] = useState(slug(project.name))
  const [isPrivate, setIsPrivate] = useState(true)
  const [branch, setBranch] = useState(project.github_branch || 'main')
  const [message, setMessage] = useState('Atualização a partir do Forja')
  const [progress, setProgress] = useState('')
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<string | null>(null)
  const toast = useToast()

  useEffect(() => {
    if (!open) return
    setResult(null)
    repo.getSettings().then((s) => {
      setToken(s.github_token || '')
      if (s.github_token) ghListRepos(s.github_token).then(setRepos).catch((e) => toast(e.message, 'error'))
    })
  }, [open, toast])

  async function push() {
    if (!token) return
    setBusy(true)
    try {
      let full = target
      if (target === '__new') {
        setProgress('A criar o repositório…')
        const r = await ghCreateRepo(token, newName.trim(), isPrivate)
        full = r.full_name
      }
      const out = await ghPush(token, full, branch || 'main', files, message || 'Atualização', setProgress)
      await repo.updateProject(project.id, { github_repo: full, github_branch: branch || 'main' })
      onProjectChange({ github_repo: full, github_branch: branch || 'main' })
      setResult(out.url)
      toast('Enviado para o GitHub.', 'ok')
    } catch (e: any) {
      toast(e.message, 'error')
    } finally {
      setBusy(false)
      setProgress('')
    }
  }

  return (
    <Modal open={open} onClose={onClose} title="Publicar">
      <div className="space-y-5">
        <div className="rounded-xl border border-line p-4">
          <div className="mb-3 flex items-center gap-2 font-medium">
            <Github className="size-4" /> Enviar para o GitHub
          </div>
          {token === null ? (
            <Spinner />
          ) : !token ? (
            <p className="text-sm text-muted">
              Liga primeiro o GitHub em{' '}
              <Link to="/conexoes" className="text-accent underline">
                Conexões
              </Link>
              .
            </p>
          ) : result ? (
            <div className="space-y-2 text-sm">
              <p className="text-ok">Commit criado com sucesso.</p>
              <a href={result} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-accent underline">
                Ver no GitHub <ExternalLink className="size-3.5" />
              </a>
              <p className="text-muted">
                Para publicar o site: importa o repositório na Vercel (vercel.com/new) ou Netlify. Os próximos envios publicam automaticamente.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              <div>
                <Label>Repositório</Label>
                <Select value={target} onChange={(e) => setTarget(e.target.value)}>
                  <option value="__new">+ Criar novo repositório</option>
                  {repos?.map((r) => (
                    <option key={r.full_name} value={r.full_name}>
                      {r.full_name}
                    </option>
                  ))}
                </Select>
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
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label>Ramo</Label>
                  <Input value={branch} onChange={(e) => setBranch(e.target.value)} />
                </div>
                <div>
                  <Label>Mensagem do commit</Label>
                  <Input value={message} onChange={(e) => setMessage(e.target.value)} />
                </div>
              </div>
              {progress && <p className="text-xs text-accent">{progress}</p>}
              <Button variant="primary" onClick={push} loading={busy} disabled={target === '__new' && !newName.trim()}>
                Enviar {files.length} ficheiros
              </Button>
            </div>
          )}
        </div>
        <div className="flex items-center justify-between rounded-xl border border-line p-4">
          <div>
            <p className="font-medium">Exportar ZIP</p>
            <p className="text-xs text-muted">Descarrega o código para correr com npm install e npm run dev.</p>
          </div>
          <Button onClick={() => downloadZip(project.name, files)}>
            <Download className="size-4" /> ZIP
          </Button>
        </div>
      </div>
    </Modal>
  )
}
