import Github from '@/components/GithubIcon'
import { useEffect, useState } from 'react'
import { CheckCircle2, ExternalLink, Unplug } from 'lucide-react'
import { repo } from '@/lib/repo'
import { ghMe } from '@/lib/github'
import { Button, Input, Label, useToast } from '@/components/ui'

export default function Connections() {
  const [token, setToken] = useState('')
  const [user, setUser] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const toast = useToast()

  useEffect(() => {
    repo.getSettings().then((s) => {
      setToken(s.github_token || '')
      setUser(s.github_user || null)
    })
  }, [])

  async function connect() {
    setBusy(true)
    try {
      const me = await ghMe(token.trim())
      await repo.saveSettings({ github_token: token.trim(), github_user: me.login })
      setUser(me.login)
      toast(`Ligado como ${me.login}.`, 'ok')
    } catch (e: any) {
      toast(e.message, 'error')
    } finally {
      setBusy(false)
    }
  }
  async function disconnect() {
    await repo.saveSettings({ github_token: '', github_user: '' })
    setUser(null)
    setToken('')
  }

  return (
    <div className="mx-auto max-w-4xl px-4 pb-16 md:px-8">
      <p className="text-xs font-medium uppercase tracking-widest text-muted">Tudo no seu lugar</p>
      <h1 className="mt-1 text-3xl font-semibold">As tuas ferramentas, ligadas.</h1>
      <p className="text-sm text-muted">Liga o GitHub para guardar cópias dos projetos e importar repositórios.</p>

      <div className="mt-8 rounded-2xl border border-line bg-panel p-6">
        <div className="flex items-center gap-4">
          <div className="flex size-12 items-center justify-center rounded-xl bg-panel-2">
            <Github className="size-6" />
          </div>
          <div className="flex-1">
            <h2 className="text-lg font-semibold">GitHub</h2>
            <p className="text-sm text-muted">Uma cópia do teu trabalho, sob o teu controlo.</p>
          </div>
          {user && (
            <span className="flex items-center gap-1.5 rounded-full bg-ok/15 px-3 py-1 text-sm text-ok">
              <CheckCircle2 className="size-4" /> {user}
            </span>
          )}
        </div>

        <ol className="mt-6 grid gap-2 text-sm md:grid-cols-4">
          {['Criar token', 'Ligar conta', 'Enviar projeto (Publicar)', 'Importar repositórios'].map((s, i) => (
            <li key={s} className="flex items-center gap-2 rounded-xl border border-line px-3 py-2">
              <span className="flex size-6 items-center justify-center rounded-full bg-panel-2 text-xs">{i + 1}</span>
              {s}
            </li>
          ))}
        </ol>

        {user ? (
          <div className="mt-6 flex items-center gap-3">
            <p className="flex-1 text-sm text-muted">Usa o botão Publicar dentro do editor para enviar um projeto, ou Importar do GitHub na página Projetos.</p>
            <Button onClick={disconnect}>
              <Unplug className="size-4" /> Desligar
            </Button>
          </div>
        ) : (
          <div className="mt-6 space-y-3">
            <div>
              <Label
                hint={
                  <a
                    href="https://github.com/settings/personal-access-tokens/new"
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-accent underline"
                  >
                    criar token <ExternalLink className="size-3" />
                  </a>
                }
              >
                Personal Access Token (fine-grained, permissões: Contents e Administration em Read and write)
              </Label>
              <Input type="password" value={token} onChange={(e) => setToken(e.target.value)} placeholder="github_pat_…" />
            </div>
            <Button variant="primary" onClick={connect} loading={busy} disabled={!token.trim()}>
              Ligar GitHub
            </Button>
          </div>
        )}
      </div>

      <div className="mt-4 rounded-2xl border border-dashed border-line p-6 text-sm text-muted">
        <p className="font-medium text-fg">Publicar o site</p>
        <p className="mt-1">
          Depois de enviar um projeto para o GitHub, importa o repositório na Vercel ou na Netlify. Cada novo envio a partir do Forja publica o site
          automaticamente.
        </p>
      </div>
    </div>
  )
}
