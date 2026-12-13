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
  Sparkles,
  Wand2,
  X,
} from 'lucide-react'
import type { AgentEvent, AgentRun, AiProvider, Effort, RunMode } from '@/lib/types'
import { callLlm, supportsEffort } from '@/lib/providers'
import { cx, fmtMs, fmtTokens } from '@/lib/util'
import { useToast } from '@/components/ui'
import ModelPicker from '@/components/ModelPicker'

const MODES: { id: RunMode; label: string; icon: typeof Hammer; hint: string }[] = [
  { id: 'auto', label: 'Auto', icon: Sparkles, hint: 'O agente decide: responde no chat ou altera o projeto' },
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
  effort: Effort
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

function useTick(active: boolean) {
  const [, set] = useState(0)
  useEffect(() => {
    if (!active) return
    const t = setInterval(() => set((x) => x + 1), 1000)
    return () => clearInterval(t)
  }, [active])
}

function RunCard({ run, onRetry, onContinue, working }: { run: AgentRun; onRetry: () => void; onContinue: () => void; working: boolean }) {
  const [open, setOpen] = useState(run.status === 'running')
  useTick(run.status === 'running')
  useEffect(() => {
    if (run.status === 'running') setOpen(true)
  }, [run.status])
  const steps = run.events.filter((e) => e.kind !== 'text' && e.kind !== 'done')
  const texts = run.events.filter((e) => e.kind === 'text')
  const lastText = run.summary || texts[texts.length - 1]?.title || ''
  const dur = run.finished_at ? new Date(run.finished_at).getTime() - new Date(run.created_at).getTime() : Date.now() - new Date(run.created_at).getTime()
  const mode = MODES.find((m) => m.id === run.mode) || MODES[0]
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
        {(run.status === 'paused' || run.status === 'failed' || run.status === 'cancelled') && (
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <button onClick={onContinue} disabled={working} className="flex items-center gap-2 rounded-lg bg-accent px-3 py-1.5 text-xs font-medium text-accent-fg disabled:opacity-50">
              <Play className="size-3.5" /> Continuar
            </button>
            {run.status !== 'paused' && <span className="text-[11px] text-muted">com o modelo escolhido em baixo</span>}
          </div>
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
              <Loader2 className="size-3 animate-spin" /> {run.step === 0 && !run.events.length ? 'À espera do modelo…' : `A trabalhar… rodada ${run.step + 1}`}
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
          <span className={cx(run.status === 'running' && dur > 30000 && 'text-accent')}>{fmtMs(Math.max(0, dur))}</span>
          {run.status === 'running' && dur > 30000 && <span className="text-accent">· modelo lento? experimenta um mais rápido</span>}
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
  onContinue: (run: AgentRun, choice?: { providerId: string; model: string }) => void
}) {
  const [text, setText] = useState('')
  const [mode, setMode] = useState<RunMode>(() => (localStorage.getItem('forja-mode') as RunMode) || 'auto')
  const [effort, setEffort] = useState<Effort>(() => (localStorage.getItem('forja-effort') as Effort) || 'low')
  useEffect(() => localStorage.setItem('forja-mode', mode), [mode])
  useEffect(() => localStorage.setItem('forja-effort', effort), [effort])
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
    onSend({ prompt, mode, providerId: provider.id, model: model || provider.default_model, images, effort })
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
            onContinue={() => onContinue(r, provider ? { providerId: provider.id, model: model || provider.default_model } : undefined)}
            onRetry={() => provider && onSend({ prompt: r.prompt, mode: r.mode, providerId: provider.id, model: model || provider.default_model, images: r.images || [], effort })}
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
        <div className="mb-2 flex items-center gap-1">
          {MODES.map((m) => (
            <button
              key={m.id}
              onClick={() => setMode(m.id)}
              title={m.hint}
              className={cx(
                'flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] transition',
                mode === m.id ? 'border-accent bg-accent-soft font-medium text-fg' : 'border-line text-muted hover:text-fg',
              )}
            >
              <m.icon className="size-3" /> {m.label}
            </button>
          ))}
          {provider && supportsEffort(provider) && (
            <select
              value={effort}
              onChange={(e) => setEffort(e.target.value as Effort)}
              className="ml-auto h-6 rounded-full border border-line bg-panel px-1.5 text-[11px] text-muted"
              title="Esforço de raciocínio: mais baixo = mais rápido"
              aria-label="Velocidade"
            >
              <option value="low">⚡ Rápido</option>
              <option value="medium">Equilibrado</option>
              <option value="high">Profundo</option>
            </select>
          )}
        </div>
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
            placeholder={
              working
                ? 'O agente está a trabalhar…'
                : mode === 'chat'
                  ? 'Conversa com a IA… (não altera o projeto)'
                  : mode === 'auto'
                    ? 'Pergunta algo ou pede uma alteração… (Enter envia)'
                    : 'Descreve o que queres construir ou mudar… (Enter envia)'
            }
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
          {provider ? (
            <div className="min-w-0 flex-[2]">
              <ModelPicker provider={provider} value={model} onChange={setModel} compact />
            </div>
          ) : null}
        </div>
      </div>
    </div>
  )
}
