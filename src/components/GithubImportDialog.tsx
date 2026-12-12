import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { repo } from '@/lib/repo'
import { ghListRepos, type GhRepo } from '@/lib/github'
import { openGithubRepo } from '@/lib/sync'
import { Button, Input, Label, Modal, Select, Spinner, useToast } from './ui'

export default function GithubImportDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [token, setToken] = useState<string | null>(null)
  const [repos, setRepos] = useState<GhRepo[] | null>(null)
  const [selected, setSelected] = useState('')
  const [branch, setBranch] = useState('')
  const [progress, setProgress] = useState('')
  const [busy, setBusy] = useState(false)
  const toast = useToast()
  const navigate = useNavigate()

  useEffect(() => {
    if (!open) return
    repo.getSettings().then((s) => {
      setToken(s.github_token || '')
      if (s.github_token)
        ghListRepos(s.github_token)
          .then((r) => {
            setRepos(r)
            if (r[0]) {
              setSelected(r[0].full_name)
              setBranch(r[0].default_branch)
            }
          })
          .catch((e) => toast(e.message, 'error'))
    })
  }, [open, toast])

  async function run() {
    if (!token || !selected) return
    setBusy(true)
    try {
      const res = await openGithubRepo(token, selected, branch || 'main', setProgress)
      const p = res.project
      if (res.skipped) toast(`${res.skipped} ficheiro(s) não editáveis ficaram só no GitHub.`, 'info')
      navigate(`/projeto/${p.id}`)
    } catch (e: any) {
      toast(e.message, 'error')
    } finally {
      setBusy(false)
      setProgress('')
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Importar do GitHub"
      footer={
        token ? (
          <>
            <Button variant="ghost" onClick={onClose}>
              Cancelar
            </Button>
            <Button variant="primary" loading={busy} disabled={!selected} onClick={run}>
              Importar
            </Button>
          </>
        ) : undefined
      }
    >
      {token === null ? (
        <Spinner />
      ) : !token ? (
        <p className="text-sm text-muted">
          Primeiro liga o GitHub em{' '}
          <Link to="/conexoes" className="text-accent underline" onClick={onClose}>
            Conexões
          </Link>
          .
        </p>
      ) : (
        <div className="space-y-4">
          <div>
            <Label>Repositório</Label>
            {repos === null ? (
              <Spinner />
            ) : (
              <Select
                value={selected}
                onChange={(e) => {
                  setSelected(e.target.value)
                  setBranch(repos.find((r) => r.full_name === e.target.value)?.default_branch || 'main')
                }}
              >
                {repos.map((r) => (
                  <option key={r.full_name} value={r.full_name}>
                    {r.full_name} {r.private ? '🔒' : ''}
                  </option>
                ))}
              </Select>
            )}
          </div>
          <div>
            <Label>Ramo</Label>
            <Input value={branch} onChange={(e) => setBranch(e.target.value)} />
          </div>
          <p className="text-xs text-muted">Só são importados ficheiros de texto até 500 KB (sem node_modules, dist e package-lock.json). Limite: 400 ficheiros.</p>
          {progress && <p className="text-xs text-accent">{progress}</p>}
        </div>
      )}
    </Modal>
  )
}
