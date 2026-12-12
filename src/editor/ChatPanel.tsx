import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import {
  ArrowDown,
  ArrowUp,
  Bot,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CircleAlert,
  Copy,
  Eye,
  FileEdit,
  FileMinus,
  FolderTree,
  Hammer,
  Info,
  Lightbulb,
  Loader2,
  MessageSquare,
  Mic,
  MicOff,
  Paperclip,
  Play,
  RotateCcw,
  Square,
  Wand2,
  X,
} from 'lucide-react'
import type { AgentEvent, AgentRun, AiProvider, RunMode } from '@/lib/types'
import { callLlm } from '@/lib/providers'
import { cx, fmtMs, fmtTokens } from '@/lib/util'
import { useToast } from '@/components/ui'

const MODES: { id: RunMode; label: string; icon: typeof Hammer; hint: string }[] = [
  { id: 'build', label: 'Construir', icon: Hammer, hint: 'O agente altera os ficheiros' },
  { id: 'plan', label: 'Plano', icon: Lightbulb, hint: 'Propõe um plano sem alterar nada' },
  { id: 'chat', label: 'Conversa', icon: MessageSquare, hint: 'Perguntas e conselhos' },
]

export interface SendPayload {
  prompt: string
  mode: RunMode
  providerId: string
  model: string
  images: string[]
}

const EVENT_ICON: Record<AgentEvent['kind'], typeof Eye> = {
  read: Eye,
  write: FileEdit,
  delete: FileMinus,
  list: FolderTree,
  text: MessageSquare,
  error: CircleAlert,
  info: Info,
  done: CheckCircle2,
}

function RunCard({ run, onRetry, onContinue, working }: { run: AgentRun; onRetry: () => void; onContinue: () => void; working: boolean }) {
  const [open, setOpen] = useState(run.status === 'running')
  useEffect(() => {
    if (run.status === 'running') setOpen(true)
  }, [run.status])
  const steps = run.events.filter((e) => e.kind !== 'text' && e.kind !== 'done')
  const texts = run.events.filter((e) => e.kind === 'text')
  const lastText = run.summary || texts[texts.length - 1]?.title || ''
  const dur = run.finished_at ? new Date(run.finished_at).getTime() - new Date(run.created_at).getTime() : Date.now() - new Date(run.created_at).getTime()
  const mode = MODES.find((m) => m.id === run.mode)!
  const toast = useToast()

  return (
    <div className="space-y-2">
      <div className="ml-6 rounded-2xl border border-line bg-panel-2 px-4 py-3">
        <div className="mb-1 flex items-center gap-2 text-xs text-muted">
          <span className="font-medium text-accent">Tu</span>
          <span className="ml-auto flex items-center gap-1">
            <mode.icon className="size-3" /> {mode.label}
          </span>
          <span>{new Date(run.created_at).toLocaleTimeString('pt-PT', { hour: '2-digit', minute: '2-digit' })}</span>
        </div>
        <p className="whitespace-pre-wrap text-sm">{run.prompt}</p>
        {run.images?.length ? (
          <div className="mt-2 flex gap-2">
            {run.images.map((src, i) => (
              <img key={i} src={src} alt="" className="size-14 rounded-lg border border-line object-cover" />
            ))}
          </div>
        ) : null}
        <div className="mt-1 flex justify-end gap-1">
          <button
            className="rounded p-1 text-muted hover:text-fg"
            title="Copiar"
            onClick={() => {
              navigator.clipboard.writeText(run.prompt)
              toast('Copiado.', 'ok')
            }}
          >
            <Copy className="size-3.5" />
          </button>
          <button className="rounded p-1 text-muted hover:text-fg disabled:opacity-40" title="Repetir pedido" onClick={onRetry} disabled={working}>
            <RotateCcw className="size-3.5" />
          </button>
        </div>
      </div>

      <div className="rounded-2xl border border-line bg-panel px-4 py-3">
        <div className="flex items-center gap-2">
          <Bot className="size-4 text-accent" />
          <span className="text-sm font-medium">Agente</span>
          <span className="ml-auto truncate text-xs text-muted" title={`${run.provider_name} · ${run.model}`}>
            {run.model}
          </span>
        </div>

        {lastText && (
          <div className="markdown mt-2 text-sm leading-relaxed">
            <ReactMarkdown remarkPlugins={[remarkGfm]}>{lastText}</ReactMarkdown>
          </div>
        )}
        {run.status === 'failed' && run.error && (
          <div className="mt-2 rounded-xl border border-danger/40 bg-danger/10 px-3 py-2 text-sm text-danger">
            {run.error}
            {/chave|permiss|401|403/i.test(run.error) && (
              <Link to="/definicoes" className="ml-2 underline">
                Ver definições
              </Link>
            )}
          </div>
        )}
        {run.status === 'paused' && (
          <button onClick={onContinue} disabled={working} className="mt-2 flex items-center gap-2 rounded-lg bg-accent px-3 py-1.5 text-xs font-medium text-accent-fg disabled:opacity-50">
            <Play className="size-3.5" /> Continuar
          </button>
        )}

        {steps.length > 0 && (
          <div className="mt-3 border-t border-line pt-2">
            <button onClick={() => setOpen((o) => !o)} className="flex items-center gap-1 text-xs text-muted hover:text-fg">
              {steps.length} passo(s) {open ? <ChevronUp className="size-3" /> : <ChevronDown className="size-3" />}
            </button>
            {open && (
              <ul className="mt-2 space-y-1">
                {steps.map((e) => {
                  const Icon = EVENT_ICON[e.kind]
                  return (
                    <li key={e.seq} className={cx('flex items-start gap-2 text-xs', e.kind === 'error' ? 'text-danger' : 'text-muted')}>
                      <Icon className="mt-0.5 size-3.5 shrink-0" />
                      <span className="min-w-0 flex-1">
                        <span className="text-fg/90">{e.title}</span>
                        {e.detail && <span className="ml-1 break-words opacity-80">· {e.detail}</span>}
                      </span>
                    </li>
                  )
                })}
              </ul>
            )}
          </div>
        )}

        <div className="mt-3 flex items-center gap-3 border-t border-line pt-2 text-[11px] text-muted">
          {run.status === 'running' ? (
            <span className="flex items-center gap-1 text-accent">
              <Loader2 className="size-3 animate-spin" /> A trabalhar… rodada {run.step + 1}
            </span>
          ) : run.status === 'done' ? (
            <span className="flex items-center gap-1 text-ok">
              <CheckCircle2 className="size-3" /> Concluído
            </span>
          ) : run.status === 'failed' ? (
            <span className="flex items-center gap-1 text-danger">
              <CircleAlert className="size-3" /> Não concluído
            </span>
          ) : run.status === 'paused' ? (
            <span>Pausado</span>
          ) : (
            <span>Parado</span>
          )}
          <span>{fmtMs(Math.max(0, dur))}</span>
          <span>{fmtTokens(run.tokens_in + run.tokens_out)} tokens</span>
          {run.changed_files.length > 0 && <span>{run.changed_files.length} ficheiro(s)</span>}
        </div>
      </div>
    </div>
  )
}

export default function ChatPanel({
  runs,
  providers,
  working,
  defaultProviderId,
  defaultModel,
  onSend,
  onStop,
  onContinue,
}: {
  runs: AgentRun[]
  providers: AiProvider[]
  working: boolean
  defaultProviderId?: string
  defaultModel?: string
  onSend: (p: SendPayload) => void
  onStop: () => void
  onContinue: (run: AgentRun) => void
}) {
  const [text, setText] = useState('')
  const [mode, setMode] = useState<RunMode>('build')
  const [providerId, setProviderId] = useState('')
  const [model, setModel] = useState('')
  const [images, setImages] = useState<string[]>([])
  const [rewriting, setRewriting] = useState(false)
  const [listening, setListening] = useState(false)
  const [atBottom, setAtBottom] = useState(true)
  const listRef = useRef<HTMLDivElement>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const recRef = useRef<any>(null)
  const toast = useToast()

  const enabled = providers.filter((p) => p.enabled)
  const provider = enabled.find((p) => p.id === providerId)

  useEffect(() => {
    if (!enabled.length) return
    const p = enabled.find((x) => x.id === (providerId || defaultProviderId)) || enabled[0]
    if (p.id !== providerId) {
      setProviderId(p.id)
      setModel(p.id === defaultProviderId && defaultModel ? defaultModel : p.default_model)
    }
  }, [enabled.length, defaultProviderId]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (atBottom) listRef.current?.scrollTo({ top: listRef.current.scrollHeight })
  }, [runs, atBottom])

  function send() {
    const prompt = text.trim()
    if (!prompt || working) return
    if (!provider) return toast('Configura um fornecedor de IA em Definições.', 'error')
    onSend({ prompt, mode, providerId: provider.id, model: model || provider.default_model, images })
    setText('')
    setImages([])
    setAtBottom(true)
  }

  async function rewrite() {
    if (!provider || !text.trim()) return
    setRewriting(true)
    try {
      const r = await callLlm(provider, model || provider.default_model, [
        {
          role: 'system',
          content:
            'Reescreve o pedido do utilizador para um agente que constrói sites, tornando-o claro, específico e completo (estrutura, secções, estilo, comportamento). Mantém a intenção e o idioma. Responde SÓ com o pedido reescrito.',
        },
        { role: 'user', content: text },
      ])
      if (r.content.trim()) setText(r.content.trim())
    } catch (e: any) {
      toast(e.message, 'error')
    } finally {
      setRewriting(false)
    }
  }

  function toggleDictation() {
    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition
    if (!SR) return toast('O ditado não é suportado neste navegador (usa Chrome ou Edge).', 'error')
    if (listening) {
      recRef.current?.stop()
      return
    }
    const rec = new SR()
    rec.lang = 'pt-PT'
    rec.interimResults = false
    rec.continuous = true
    rec.onresult = (e: any) => {
      const t = Array.from(e.results)
        .slice(e.resultIndex)
        .map((r: any) => r[0].transcript)
        .join(' ')
      setText((cur) => (cur ? `${cur} ${t}` : t))
    }
    rec.onend = () => setListening(false)
    rec.onerror = () => setListening(false)
    recRef.current = rec
    rec.start()
    setListening(true)
    setTimeout(() => rec.stop(), 90_000)
  }

  function addImages(fl: FileList | null) {
    if (!fl) return
    for (const f of Array.from(fl).slice(0, 4 - images.length)) {
      if (!f.type.startsWith('image/')) continue
      if (f.size > 4 * 1024 * 1024) {
        toast(`${f.name} tem mais de 4 MB.`, 'error')
        continue
      }
      const r = new FileReader()
      r.onload = () => setImages((cur) => [...cur, String(r.result)].slice(0, 4))
      r.readAsDataURL(f)
    }
  }

  const lastRun = runs[runs.length - 1]

  return (
    <div className="flex h-full flex-col">
      <div
        ref={listRef}
        onScroll={(e) => {
          const el = e.currentTarget
          setAtBottom(el.scrollHeight - el.scrollTop - el.clientHeight < 80)
        }}
        className="relative min-h-0 flex-1 space-y-4 overflow-auto p-3"
      >
        {runs.length === 0 && (
          <div className="mt-10 px-4 text-center text-sm text-muted">
            <Bot className="mx-auto mb-3 size-8 text-accent" />
            <p className="font-medium text-fg">Pede ao agente o que queres construir.</p>
            <p className="mt-1">Ex.: "Cria uma landing page para uma barbearia em Luanda, com serviços, preços e marcação por WhatsApp."</p>
            {!enabled.length && (
              <p className="mt-4 rounded-xl border border-accent/40 bg-accent-soft p-3 text-fg">
                Ainda não há nenhum fornecedor de IA.{' '}
                <Link to="/definicoes" className="text-accent underline">
                  Configura um em Definições
                </Link>
                .
              </p>
            )}
          </div>
        )}
        {runs.map((r) => (
          <RunCard
            key={r.id}
            run={r}
            working={working}
            onContinue={() => onContinue(r)}
            onRetry={() => provider && onSend({ prompt: r.prompt, mode: r.mode, providerId: provider.id, model: model || provider.default_model, images: r.images || [] })}
          />
        ))}
      </div>
      {!atBottom && (
        <div className="relative">
          <button
            onClick={() => {
              setAtBottom(true)
              listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: 'smooth' })
            }}
            className="absolute -top-12 left-1/2 flex -translate-x-1/2 items-center gap-1 rounded-full border border-line bg-panel px-3 py-1.5 text-xs shadow"
          >
            <ArrowDown className="size-3.5" /> Voltar ao fim
          </button>
        </div>
      )}

      <div className="shrink-0 border-t border-line p-3">
        {lastRun?.status === 'failed' && !working && <p className="mb-2 text-xs text-muted">O último pedido falhou. Podes repeti-lo ou trocar de modelo.</p>}
        <div className="rounded-2xl border border-line bg-panel focus-within:border-accent">
          {images.length > 0 && (
            <div className="flex gap-2 px-3 pt-3">
              {images.map((src, i) => (
                <div key={i} className="relative">
                  <img src={src} alt="" className="size-12 rounded-lg border border-line object-cover" />
                  <button onClick={() => setImages((cur) => cur.filter((_, j) => j !== i))} className="absolute -right-1.5 -top-1.5 rounded-full bg-panel-2 p-0.5" aria-label="Remover imagem">
                    <X className="size-3" />
                  </button>
                </div>
              ))}
            </div>
          )}
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault()
                send()
              }
            }}
            onPaste={(e) => addImages(e.clipboardData.files)}
            rows={3}
            placeholder={working ? 'O agente está a trabalhar…' : 'Responde ou pede a próxima alteração… (Enter envia, Shift+Enter nova linha)'}
            className="w-full resize-none bg-transparent px-3 pt-3 text-sm outline-none placeholder:text-muted/70"
          />
          <div className="flex items-center gap-1 px-2 pb-2">
            <input ref={fileRef} type="file" accept="image/*" multiple hidden onChange={(e) => addImages(e.target.files)} />
            <button className="rounded-lg p-1.5 text-muted hover:bg-panel-2 hover:text-fg" title="Anexar imagem (modelos com visão)" onClick={() => fileRef.current?.click()}>
              <Paperclip className="size-4" />
            </button>
            <button className="rounded-lg p-1.5 text-muted hover:bg-panel-2 hover:text-fg disabled:opacity-40" title="Melhorar o pedido" onClick={rewrite} disabled={!text.trim() || rewriting || working}>
              {rewriting ? <Loader2 className="size-4 animate-spin" /> : <Wand2 className="size-4" />}
            </button>
            <button className={cx('rounded-lg p-1.5 hover:bg-panel-2', listening ? 'text-danger' : 'text-muted hover:text-fg')} title={listening ? 'Parar ditado' : 'Ditado por voz'} onClick={toggleDictation}>
              {listening ? <MicOff className="size-4" /> : <Mic className="size-4" />}
            </button>
            <select value={mode} onChange={(e) => setMode(e.target.value as RunMode)} className="ml-1 h-7 rounded-lg border border-line bg-panel-2 px-1.5 text-xs" title={MODES.find((m) => m.id === mode)?.hint}>
              {MODES.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
            </select>
            <div className="ml-auto" />
            {working ? (
              <button onClick={onStop} className="flex size-8 items-center justify-center rounded-full bg-danger text-white" aria-label="Parar o agente" title="Parar">
                <Square className="size-3.5" />
              </button>
            ) : (
              <button onClick={send} disabled={!text.trim()} className="flex size-8 items-center justify-center rounded-full bg-accent text-accent-fg disabled:bg-panel-2 disabled:text-muted" aria-label="Enviar">
                <ArrowUp className="size-4" />
              </button>
            )}
          </div>
        </div>
        <div className="mt-2 flex gap-2">
          <select
            value={providerId}
            onChange={(e) => {
              setProviderId(e.target.value)
              setModel(enabled.find((p) => p.id === e.target.value)?.default_model || '')
            }}
            className="h-7 min-w-0 flex-1 rounded-lg border border-line bg-panel px-1.5 text-xs"
            aria-label="Fornecedor"
          >
            {!enabled.length && <option value="">Sem fornecedores</option>}
            {enabled.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
          {provider && provider.models.length > 0 ? (
            <select value={model} onChange={(e) => setModel(e.target.value)} className="h-7 min-w-0 flex-[2] rounded-lg border border-line bg-panel px-1.5 text-xs" aria-label="Modelo">
              {!provider.models.includes(model) && model && <option value={model}>{model}</option>}
              {provider.models.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          ) : (
            <input value={model} onChange={(e) => setModel(e.target.value)} placeholder="modelo" className="h-7 min-w-0 flex-[2] rounded-lg border border-line bg-panel px-2 text-xs" aria-label="Modelo" />
          )}
        </div>
      </div>
    </div>
  )
}
