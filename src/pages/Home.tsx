import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowRight, ArrowUp, Check, FolderOpen, LayoutGrid, PencilLine, Sparkles, X } from 'lucide-react'
import { repo } from '@/lib/repo'
import { projectNameFromIdea, templateFiles } from '@/lib/templates'
import type { Project, Template } from '@/lib/types'
import { cx, timeAgo } from '@/lib/util'
import { useToast } from '@/components/ui'
import ProjectCard from '@/components/ProjectCard'

const DRAFT_KEY = 'forja-draft'

const SUGGESTIONS: { label: string; icon: typeof Sparkles; text: string }[] = [
  { label: 'Site criativo', icon: Sparkles, text: 'Quero um site criativo e moderno, com animações suaves, para apresentar ' },
  { label: 'Aplicativo', icon: LayoutGrid, text: 'Quero criar um aplicativo com uma interface simples e intuitiva. Vamos começar definindo a ideia e as principais telas: ' },
  { label: 'Página de vendas', icon: PencilLine, text: 'Cria uma página de vendas persuasiva, com secção de benefícios, depoimentos, preços e chamada para ação, para ' },
  { label: 'Portfólio', icon: FolderOpen, text: 'Cria um portfólio elegante com projetos em destaque, sobre mim e contacto, para ' },
]

const INSPIRATIONS: { title: string; tag: string; text: string; from: string; to: string }[] = [
  { title: 'Atelier Kianda', tag: 'Arquitetura', text: 'Site para um atelier de arquitetura em Luanda: hero com imagem grande, galeria de projetos em grelha, filosofia do estúdio e contacto. Estilo minimalista, tons de areia e preto.', from: '#d6c7b0', to: '#5b4a36' },
  { title: 'Mukua Bio', tag: 'Beleza', text: 'Loja de cosméticos naturais à base de óleo de múcua: produtos em destaque, ingredientes, ritual de cuidado e carrinho simples. Estilo orgânico, verdes e creme.', from: '#a7c4a0', to: '#2f4a32' },
  { title: 'Rota', tag: 'SaaS', text: 'Landing page de um SaaS de gestão de frotas: proposta de valor, painel de demonstração com métricas, funcionalidades, preços em 3 planos e FAQ. Estilo tecnológico escuro com azul elétrico.', from: '#3b82f6', to: '#0f172a' },
  { title: 'Muamba & Cia', tag: 'Restaurante', text: 'Site de restaurante angolano: menu por categorias com preços em Kz, reservas por WhatsApp, horário e localização. Estilo quente, vermelho e amarelo.', from: '#f59e0b', to: '#991b1b' },
  { title: 'Studio Nzila', tag: 'Portfólio', text: 'Portfólio de um designer gráfico: tipografia grande e ousada, projetos com hover animado, sobre e contacto. Estilo editorial preto e branco com um toque laranja.', from: '#fb923c', to: '#111827' },
  { title: 'Poupa', tag: 'Finanças', text: 'App de finanças pessoais: dashboard com saldo, entradas e saídas, gráfico mensal, lista de transações e metas de poupança. Estilo limpo e amigável, verde e branco.', from: '#34d399', to: '#065f46' },
]

export default function Home() {
  const [idea, setIdea] = useState(() => localStorage.getItem(DRAFT_KEY) || '')
  const [template, setTemplate] = useState<Template>('vite-react-ts')
  const [busy, setBusy] = useState(false)
  const [projects, setProjects] = useState<Project[] | null>(null)
  const ref = useRef<HTMLTextAreaElement>(null)
  const navigate = useNavigate()
  const toast = useToast()

  useEffect(() => {
    localStorage.setItem(DRAFT_KEY, idea)
  }, [idea])

  useEffect(() => {
    repo.listProjects().then(setProjects).catch((e) => toast(e.message, 'error'))
  }, [toast])

  function fill(text: string) {
    setIdea(text)
    requestAnimationFrame(() => {
      ref.current?.focus()
      ref.current?.setSelectionRange(text.length, text.length)
    })
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  async function submit(e?: FormEvent) {
    e?.preventDefault()
    const text = idea.trim()
    if (!text || busy) return
    setBusy(true)
    try {
      const name = projectNameFromIdea(text)
      const p = await repo.createProject({ name, template }, templateFiles(template, name))
      sessionStorage.setItem(`forja-autoprompt:${p.id}`, text)
      setIdea('')
      navigate(`/projeto/${p.id}`)
    } catch (err: any) {
      toast(err.message, 'error')
      setBusy(false)
    }
  }

  return (
    <div className="bg-grid min-h-full">
      <section className="mx-auto flex max-w-3xl flex-col items-center px-4 pt-6 pb-16 text-center md:pt-12">
        <div className="orb mb-8 size-28 rounded-full bg-[radial-gradient(circle_at_30%_30%,#fed7aa,#f97316_45%,#7c2d12_80%)] shadow-[0_0_60px_rgba(249,115,22,0.45)]" aria-hidden="true" />
        <h1 className="text-4xl font-semibold tracking-tight md:text-5xl">O que vais criar hoje?</h1>
        <p className="mt-3 text-muted">Começa com uma ideia. Deixa o resto ganhar forma.</p>

        <form onSubmit={submit} className="mt-8 w-full rounded-2xl border border-line bg-panel p-3 text-left shadow-sm focus-within:border-accent">
          <label htmlFor="idea" className="sr-only">
            Descreve a tua ideia
          </label>
          <textarea
            id="idea"
            ref={ref}
            value={idea}
            maxLength={12000}
            onChange={(e) => setIdea(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) submit()
            }}
            rows={4}
            placeholder="Um site, um aplicativo, uma ideia que ainda não saiu do papel…"
            className="w-full resize-none bg-transparent px-2 py-1 text-[15px] outline-none placeholder:text-muted/70"
          />
          <div className="flex items-center gap-2 px-1">
            <span className="flex items-center gap-1.5 text-xs text-muted">
              <PencilLine className="size-3.5" /> Ctrl+Enter para enviar
            </span>
            <select
              value={template}
              onChange={(e) => setTemplate(e.target.value as Template)}
              className="ml-auto h-8 rounded-lg border border-line bg-panel-2 px-2 text-xs text-fg"
              aria-label="Tipo de projeto"
            >
              <option value="vite-react-ts">React + Vite</option>
              <option value="static">HTML/CSS/JS</option>
            </select>
            {idea && (
              <button type="button" onClick={() => setIdea('')} className="rounded-lg p-1.5 text-muted hover:bg-panel-2" aria-label="Limpar rascunho" title="Limpar rascunho">
                <X className="size-4" />
              </button>
            )}
            <button
              type="submit"
              disabled={!idea.trim() || busy}
              className="flex size-9 items-center justify-center rounded-full bg-accent text-accent-fg transition disabled:bg-panel-2 disabled:text-muted"
              aria-label="Criar projeto com esta ideia"
              title="Criar projeto com esta ideia"
            >
              <ArrowUp className="size-5" />
            </button>
          </div>
        </form>
        <div className="mt-2 flex h-5 w-full items-center px-2 text-[11px] text-muted">
          {idea && (
            <span className="flex items-center gap-1">
              <Check className="size-3" /> Rascunho guardado neste navegador
            </span>
          )}
        </div>
        <div className="mt-4 flex flex-wrap justify-center gap-2" aria-label="Ideias para começar">
          {SUGGESTIONS.map((s) => (
            <button key={s.label} onClick={() => fill(s.text)} className="flex items-center gap-2 rounded-full border border-line bg-panel px-4 py-2 text-sm text-muted hover:text-fg">
              <s.icon className="size-4" />
              {s.label}
            </button>
          ))}
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 pb-14 md:px-8">
        <div className="mb-5 flex items-end justify-between gap-4">
          <div>
            <h2 className="text-2xl font-semibold">Os teus projetos</h2>
            <p className="text-sm text-muted">Continua de onde paraste.</p>
          </div>
          <Link to="/projetos" className="flex items-center gap-1.5 rounded-full border border-line px-4 py-2 text-sm hover:bg-panel-2">
            Ver todos <ArrowRight className="size-4" />
          </Link>
        </div>
        {projects === null ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {[0, 1, 2].map((i) => (
              <div key={i} className="h-52 animate-pulse rounded-2xl bg-panel" />
            ))}
          </div>
        ) : projects.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-line px-6 py-10 text-center text-sm text-muted">
            Ainda não tens projetos. Escreve uma ideia acima para começar.
          </p>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {projects.slice(0, 6).map((p) => (
              <ProjectCard key={p.id} project={p} subtitle={`Atualizado ${timeAgo(p.updated_at)}`} />
            ))}
          </div>
        )}
      </section>

      <section className="mx-auto max-w-6xl px-4 pb-20 md:px-8" aria-labelledby="insp">
        <span className="text-xs font-medium uppercase tracking-widest text-muted">Inspirações</span>
        <h2 id="insp" className="mt-1 text-2xl font-semibold">Uma ideia puxa outra.</h2>
        <p className="mb-5 text-sm text-muted">Clica num cartão para usar como ponto de partida.</p>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {INSPIRATIONS.map((i) => (
            <button key={i.title} onClick={() => fill(i.text)} className="group overflow-hidden rounded-2xl border border-line bg-panel text-left transition hover:-translate-y-0.5 hover:shadow-lg">
              <div className="relative h-36 p-5" style={{ background: `linear-gradient(135deg, ${i.from}, ${i.to})` }}>
                <span className="text-2xl font-bold text-white/95 drop-shadow">{i.title}</span>
                <span className="absolute bottom-3 right-3 rounded-full bg-black/30 px-3 py-1 text-xs text-white opacity-0 transition group-hover:opacity-100">
                  + Usar como inspiração
                </span>
              </div>
              <div className="flex items-center justify-between px-5 py-3">
                <span className="text-sm font-medium">{i.title}</span>
                <span className={cx('text-xs text-muted')}>{i.tag}</span>
              </div>
            </button>
          ))}
        </div>
        <p className="mt-4 text-center text-xs text-muted">Conceitos para inspirar o teu pedido. Não são templates prontos.</p>
      </section>
    </div>
  )
}
