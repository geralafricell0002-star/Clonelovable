import { useCallback, useEffect, useMemo, useState } from 'react'
import { Bot, CheckCircle2, ExternalLink, Eye, EyeOff, Plus, Send, Trash2 } from 'lucide-react'
import { repo, uid, nowIso } from '@/lib/repo'
import { PROVIDER_PRESETS, callLlm, chatgptLogin, chatgptLogout, chatgptStatus, fetchModels, type ChatGptStatus } from '@/lib/providers'
import type { AiProvider } from '@/lib/types'
import { cx } from '@/lib/util'
import { Button, Empty, Input, Label, Modal, Select, useToast } from '@/components/ui'

export default function Settings() {
  const [providers, setProviders] = useState<AiProvider[] | null>(null)
  const [editing, setEditing] = useState<AiProvider | null>(null)
  const toast = useToast()
  const load = useCallback(() => repo.listProviders().then(setProviders).catch((e) => toast(e.message, 'error')), [toast])
  useEffect(() => {
    load()
  }, [load])

  function addNew() {
    const p = PROVIDER_PRESETS[0]
    setEditing({ id: '', name: p.name, kind: p.kind, base_url: p.base_url, api_key: '', default_model: p.suggestedModel || '', models: [], enabled: true, created_at: nowIso() })
  }

  async function toggle(p: AiProvider) {
    await repo.saveProvider({ ...p, enabled: !p.enabled })
    load()
  }
  async function remove(p: AiProvider) {
    if (!confirm(`Remover o fornecedor "${p.name}"?`)) return
    await repo.deleteProvider(p.id)
    load()
  }

  return (
    <div className="mx-auto max-w-4xl px-4 pb-16 md:px-8">
      <h1 className="text-3xl font-semibold">Definições</h1>
      <p className="text-sm text-muted">Modelos de IA usados pelo agente.</p>

      <div className="mt-8 flex items-center justify-between">
        <div>
          <h2 className="text-lg font-semibold">Fornecedores de IA</h2>
          <p className="text-sm text-muted">Usa as tuas chaves. Há vários com nível gratuito: Groq, Gemini, OpenRouter (:free), Cerebras…</p>
        </div>
        <Button variant="primary" onClick={addNew}>
          <Plus className="size-4" /> Adicionar
        </Button>
      </div>

      <div className="mt-4 space-y-3">
        {providers && providers.length === 0 && (
          <Empty icon={<Bot className="size-8" />} title="Nenhum fornecedor configurado">
            Adiciona pelo menos um para o agente poder trabalhar. Sugestão: Google Gemini ou Groq (gratuitos).
          </Empty>
        )}
        {providers?.map((p) => (
          <div key={p.id} className={cx('flex items-center gap-4 rounded-2xl border border-line bg-panel px-5 py-4', !p.enabled && 'opacity-60')}>
            <div className="flex size-10 items-center justify-center rounded-xl bg-accent-soft text-accent">
              <Bot className="size-5" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="font-medium">{p.name}</p>
              <p className="truncate text-xs text-muted">
                {p.default_model || 'sem modelo padrão'} · {p.models.length} modelos · {p.base_url}
              </p>
            </div>
            <label className="flex items-center gap-2 text-xs text-muted">
              <input type="checkbox" checked={p.enabled} onChange={() => toggle(p)} className="accent-[var(--accent)]" /> Ativo
            </label>
            <Button size="sm" onClick={() => setEditing(p)}>
              Editar
            </Button>
            <button onClick={() => remove(p)} className="rounded-lg p-2 text-muted hover:bg-panel-2 hover:text-danger" aria-label="Remover">
              <Trash2 className="size-4" />
            </button>
          </div>
        ))}
      </div>

      <ProviderDialog provider={editing} onClose={() => setEditing(null)} onSaved={load} />
    </div>
  )
}

function ProviderDialog({ provider, onClose, onSaved }: { provider: AiProvider | null; onClose: () => void; onSaved: () => void }) {
  const [p, setP] = useState<AiProvider | null>(provider)
  const [preset, setPreset] = useState('custom')
  const [showKey, setShowKey] = useState(false)
  const [loadingModels, setLoadingModels] = useState(false)
  const [testing, setTesting] = useState(false)
  const [testOut, setTestOut] = useState('')
  const [filter, setFilter] = useState('')
  const toast = useToast()

  useEffect(() => {
    setP(provider)
    setTestOut('')
    setFilter('')
    if (provider) setPreset(PROVIDER_PRESETS.find((x) => x.base_url === provider.base_url)?.id || (provider.id ? 'custom' : PROVIDER_PRESETS[0].id))
  }, [provider])

  const presetInfo = useMemo(() => PROVIDER_PRESETS.find((x) => x.id === preset), [preset])
  if (!p) return null
  const set = (patch: Partial<AiProvider>) => setP({ ...p, ...patch })

  function choosePreset(id: string) {
    setPreset(id)
    const x = PROVIDER_PRESETS.find((y) => y.id === id)!
    set({ name: x.name, kind: x.kind, base_url: x.base_url, default_model: x.suggestedModel || '', models: [] })
  }

  async function loadModels() {
    setLoadingModels(true)
    try {
      const models = await fetchModels(p!)
      set({ models, default_model: p!.default_model && models.includes(p!.default_model) ? p!.default_model : models[0] || '' })
      toast(`${models.length} modelos carregados.`, 'ok')
    } catch (e: any) {
      toast(e.message, 'error')
    } finally {
      setLoadingModels(false)
    }
  }

  async function test() {
    if (!p!.default_model) return toast('Escolhe um modelo primeiro.', 'error')
    setTesting(true)
    setTestOut('')
    try {
      const r = await callLlm(p!, p!.default_model, [{ role: 'user', content: 'Responde apenas: "Olá! Estou pronto." em português.' }])
      setTestOut(r.content || '(resposta vazia)')
    } catch (e: any) {
      setTestOut(`Erro: ${e.message}`)
    } finally {
      setTesting(false)
    }
  }

  async function save() {
    const final = { ...p!, id: p!.id || uid() }
    if (!final.name || !final.base_url) return toast('Preenche o nome e o endereço.', 'error')
    await repo.saveProvider(final)
    toast('Fornecedor guardado.', 'ok')
    onSaved()
    onClose()
  }

  const shown = p.models.filter((m) => m.toLowerCase().includes(filter.toLowerCase())).slice(0, 300)

  return (
    <Modal
      open
      onClose={onClose}
      title={p.id ? `Editar ${p.name}` : 'Adicionar fornecedor'}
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
      <div className="space-y-4">
        <div>
          <Label>Predefinição</Label>
          <Select value={preset} onChange={(e) => choosePreset(e.target.value)}>
            {PROVIDER_PRESETS.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
              </option>
            ))}
          </Select>
          {presetInfo?.note && <p className="mt-1 text-xs text-muted">{presetInfo.note}</p>}
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label>Nome</Label>
            <Input value={p.name} onChange={(e) => set({ name: e.target.value })} />
          </div>
          <div>
            <Label>Formato da API</Label>
            <Select value={p.kind} onChange={(e) => set({ kind: e.target.value as AiProvider['kind'] })}>
              <option value="openai_compat">Compatível com OpenAI</option>
              <option value="anthropic">Anthropic Messages</option>
              <option value="chatgpt">Conta ChatGPT (login)</option>
            </Select>
          </div>
        </div>
        {p.kind === 'chatgpt' ? (
          <ChatGptConnect />
        ) : (
          <>
        <div>
          <Label>Endereço base</Label>
          <Input value={p.base_url} onChange={(e) => set({ base_url: e.target.value })} />
        </div>
        <div>
          <Label hint={presetInfo?.keyUrl && <a href={presetInfo.keyUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-accent underline">obter chave <ExternalLink className="size-3" /></a>}>
            Chave da API
          </Label>
          <div className="relative">
            <Input type={showKey ? 'text' : 'password'} value={p.api_key} onChange={(e) => set({ api_key: e.target.value })} placeholder={presetInfo?.needsKey === false ? 'Opcional' : 'Cola aqui a tua chave'} className="pr-10" />
            <button type="button" onClick={() => setShowKey((s) => !s)} className="absolute right-2 top-2.5 text-muted" aria-label={showKey ? 'Esconder chave' : 'Mostrar chave'}>
              {showKey ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
            </button>
          </div>
        </div>
          </>
        )}
        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <Label>Modelo padrão</Label>
            <Button size="sm" onClick={loadModels} loading={loadingModels}>
              Carregar modelos
            </Button>
          </div>
          {p.models.length > 0 ? (
            <>
              <Input placeholder="Filtrar modelos…" value={filter} onChange={(e) => setFilter(e.target.value)} className="mb-2 h-8 text-xs" />
              <Select value={p.default_model} onChange={(e) => set({ default_model: e.target.value })} size={6} className="h-36">
                {shown.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </Select>
            </>
          ) : (
            <Input
              value={p.default_model}
              onChange={(e) => set({ default_model: e.target.value })}
              placeholder={p.kind === 'chatgpt' ? 'ex.: gpt-6.2-sol' : 'ex.: gemini-2.5-flash'}
            />
          )}
          <p className="mt-1 text-xs text-muted">Para o agente, prefere modelos grandes com bom suporte a ferramentas (tool calling).</p>
        </div>
        <div className="rounded-xl border border-line p-3">
          <Button size="sm" onClick={test} loading={testing}>
            <Send className="size-3.5" /> Enviar mensagem de teste
          </Button>
          {testOut && (
            <p className={cx('mt-2 flex items-start gap-2 text-sm', testOut.startsWith('Erro') ? 'text-danger' : 'text-ok')}>
              {!testOut.startsWith('Erro') && <CheckCircle2 className="mt-0.5 size-4 shrink-0" />}
              {testOut}
            </p>
          )}
        </div>
      </div>
    </Modal>
  )
}

function ChatGptConnect() {
  const [st, setSt] = useState<ChatGptStatus | null>(null)
  const [busy, setBusy] = useState(false)
  const toast = useToast()
  const refresh = useCallback(() => chatgptStatus().then(setSt), [])
  useEffect(() => {
    refresh()
  }, [refresh])

  async function login() {
    setBusy(true)
    try {
      const url = await chatgptLogin()
      window.open(url, 'forja-chatgpt', 'width=520,height=720')
      // espera que o login termine (o retorno é tratado pelo servidor local)
      for (let i = 0; i < 120; i++) {
        await new Promise((r) => setTimeout(r, 2000))
        const s = await chatgptStatus()
        if (s.connected) {
          setSt(s)
          toast(`ChatGPT ligado${s.email ? ` (${s.email})` : ''}.`, 'ok')
          break
        }
      }
    } catch (e: any) {
      toast(e.message, 'error')
    } finally {
      setBusy(false)
    }
  }

  if (!st) return <p className="text-sm text-muted">A verificar…</p>
  if (!st.available)
    return (
      <div className="rounded-xl border border-accent/40 bg-accent-soft p-3 text-sm">
        {st.error || 'O login com ChatGPT só funciona com o Forja a correr no teu PC (npm run dev).'}
      </div>
    )
  return (
    <div className="rounded-xl border border-line p-3">
      {st.connected ? (
        <div className="flex items-center gap-3">
          <CheckCircle2 className="size-5 text-ok" />
          <span className="flex-1 text-sm">Ligado{st.email ? ` como ${st.email}` : ''}.</span>
          <Button
            size="sm"
            onClick={async () => {
              await chatgptLogout()
              refresh()
            }}
          >
            Sair
          </Button>
        </div>
      ) : (
        <div className="space-y-2">
          <p className="text-sm text-muted">
            Abre uma janela do ChatGPT para entrares com a tua conta e autorizares o Forja a usar o teu plano (Plus ou Pro). Depois carrega em "Carregar modelos".
          </p>
          <Button variant="primary" onClick={login} loading={busy}>
            Entrar com ChatGPT
          </Button>
        </div>
      )}
    </div>
  )
}
