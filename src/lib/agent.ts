import { callLlm, type ToolDef } from './providers'
import { sbSchemaSummary, sbSql } from './supabaseMgmt'
import type { AgentEvent, AgentRun, AiProvider, ChatMessage, EventKind, RunMode } from './types'
import { nowIso } from './util'

// Acesso aos ficheiros do projeto usado pelo agente (o editor fornece a implementação)
export interface FileStore {
  list(): { path: string; size: number }[]
  read(path: string): string | undefined
  write(path: string, content: string): Promise<void>
  remove(path: string): Promise<void>
}

const TOOLS: Record<string, ToolDef> = {
  list_files: {
    name: 'list_files',
    description: 'Lista todos os ficheiros do projeto com o tamanho em bytes.',
    parameters: { type: 'object', properties: {}, additionalProperties: false },
  },
  read_file: {
    name: 'read_file',
    description: 'Lê o conteúdo completo de um ficheiro do projeto.',
    parameters: {
      type: 'object',
      properties: { path: { type: 'string', description: 'Caminho relativo, ex.: src/App.tsx' } },
      required: ['path'],
    },
  },
  write_file: {
    name: 'write_file',
    description: 'Cria ou substitui um ficheiro. Envia SEMPRE o conteúdo completo do ficheiro, nunca excertos.',
    parameters: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'Caminho relativo, ex.: src/components/Header.tsx' },
        content: { type: 'string', description: 'Conteúdo completo do ficheiro' },
      },
      required: ['path', 'content'],
    },
  },
  delete_file: {
    name: 'delete_file',
    description: 'Apaga um ficheiro do projeto.',
    parameters: { type: 'object', properties: { path: { type: 'string' } }, required: ['path'] },
  },
  run_sql: {
    name: 'run_sql',
    description:
      'Executa SQL (Postgres) na base de dados Supabase ligada ao projeto: criar/alterar tabelas, políticas RLS, inserir dados de exemplo, consultas. Devolve as linhas em JSON.',
    parameters: { type: 'object', properties: { query: { type: 'string', description: 'SQL a executar' } }, required: ['query'] },
  },
  finish: {
    name: 'finish',
    description: 'Termina o trabalho. Usa quando o pedido estiver concluído, com um resumo curto do que foi feito (ou o plano, no modo plano).',
    parameters: { type: 'object', properties: { summary: { type: 'string' } }, required: ['summary'] },
  },
}

const toolsFor = (mode: RunMode, withDb: boolean): ToolDef[] => {
  const t = mode === 'build' || mode === 'auto' ? [TOOLS.list_files, TOOLS.read_file, TOOLS.write_file, TOOLS.delete_file] : [TOOLS.list_files, TOOLS.read_file]
  if (withDb) t.push(TOOLS.run_sql)
  return [...t, TOOLS.finish]
}

function nowContext() {
  const d = new Date()
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone
  const local = d.toLocaleString('pt-PT', { dateStyle: 'full', timeStyle: 'short' })
  return `Data e hora atuais do utilizador: ${local} (fuso horário ${tz}; UTC ${d.toISOString()}).`
}

function systemPrompt(mode: RunMode, template: string, agentsMd?: string) {
  const base = `És o agente do Forja, um engenheiro front-end experiente que trabalha dentro de um editor de sites no navegador.
O projeto atual usa o template "${template}" (${template === 'static' ? 'HTML, CSS e JavaScript puros' : 'React 18 + TypeScript + Vite, com Tailwind por CDN'}).
A pré-visualização corre automaticamente: não há terminal, não podes executar comandos nem instalar pacotes manualmente.
Responde sempre em português, de forma natural e direta.
${nowContext()}`
  const byMode: Record<RunMode, string> = {
    auto: `MODO AUTOMÁTICO: decide tu o que o utilizador quer.
- Se for uma saudação, pergunta, dúvida ou conversa (ex.: "olá", "que horas são?", "o que achas deste design?", "como funciona X?"), RESPONDE APENAS COM TEXTO, sem usar ferramentas e sem alterar ficheiros. Responde ao que foi perguntado, mesmo que não tenha a ver com o projeto.
- Só alteras ficheiros quando o utilizador pedir claramente para criar, construir, mudar, corrigir ou acrescentar algo ao projeto.
- Quando alterares ficheiros: lê antes de editar (se o conteúdo não estiver já abaixo), envia SEMPRE ficheiros completos em write_file, faz interfaces bonitas, responsivas e acessíveis, e termina com finish e um resumo curto.
- Sê eficiente: agrupa várias alterações na mesma rodada (podes chamar várias ferramentas de uma vez).`,
    build: `MODO CONSTRUIR: implementa o pedido alterando os ficheiros.
Regras:
- Antes de alterar um ficheiro existente, lê-o com read_file.
- Em write_file envia SEMPRE o ficheiro COMPLETO.
- Divide a interface em componentes pequenos quando fizer sentido.
- Sê eficiente: os ficheiros principais já vêm incluídos abaixo; não os leias de novo. Agrupa várias escritas na mesma rodada.
- Não uses dependências que não estejam no package.json; se precisares de uma, adiciona-a também ao package.json.
- Cria interfaces bonitas, modernas, responsivas e acessíveis, com conteúdo realista (nada de "lorem ipsum").
- Quando terminares, chama finish com um resumo curto (2 a 4 frases) do que mudou.`,
    plan: `MODO PLANO: não alteres ficheiros. Lê o que precisares e chama finish com um plano claro em markdown (passos numerados, ficheiros a criar/alterar, decisões).`,
    chat: `MODO CONVERSA: conversa normalmente e responde a qualquer pergunta (sobre o projeto ou não). Podes ler ficheiros se precisares, mas NUNCA os alteres. Responde diretamente em texto.`,
  }
  return `${base}\n\n${byMode[mode]}${agentsMd ? `\n\nInstruções do projeto (AGENTS.md):\n${agentsMd}` : ''}`
}

export interface RunContext {
  run: AgentRun
  provider: AiProvider
  files: FileStore
  template: string
  history: AgentRun[] // runs anteriores do projeto (contexto)
  supabase?: { ref: string; url: string; name: string; token: string }
  // Alternativas a usar se o modelo atual esgotar a quota ou estiver sobrecarregado
  fallbacks?: { provider: AiProvider; model: string }[]
  signal: AbortSignal
  onUpdate: (run: AgentRun) => void
  persist: (run: AgentRun) => Promise<void>
}

function parseArgs(raw: string): Record<string, any> {
  if (!raw) return {}
  try {
    return JSON.parse(raw)
  } catch {
    // alguns modelos devolvem JSON com quebras não escapadas; última tentativa
    try {
      return JSON.parse(raw.replace(/\n/g, '\\n'))
    } catch {
      throw new Error('Argumentos JSON inválidos.')
    }
  }
}

function initialMessages(ctx: RunContext): ChatMessage[] {
  const agentsMd = ctx.files.read('AGENTS.md')
  const list = ctx.files
    .list()
    .map((f) => `- ${f.path} (${f.size} B)`)
    .join('\n')
  const recent = ctx.history
    .filter((r) => r.id !== ctx.run.id && r.status !== 'failed')
    .slice(-4)
    .map((r) => `• Pedido: ${r.prompt.slice(0, 300)}\n  Resultado: ${(r.summary || '').slice(0, 400)}`)
    .join('\n')
  // Inclui logo o conteúdo dos ficheiros pequenos e importantes, para poupar rodadas de leitura
  let budget = 40_000
  const included: string[] = []
  const priority = (p: string) => (/^(src\/App\.tsx|index\.html|src\/main\.tsx|style\.css|script\.js|src\/index\.css)$/.test(p) ? 0 : /^src\/.*\.(tsx?|css)$/.test(p) ? 1 : 2)
  if (ctx.run.mode !== 'chat') {
    for (const f of [...ctx.files.list()].sort((a, b) => priority(a.path) - priority(b.path) || a.size - b.size)) {
      if (priority(f.path) > 1 || f.size > 12_000 || f.size > budget) continue
      const c = ctx.files.read(f.path)
      if (c === undefined) continue
      included.push(`### ${f.path}\n\`\`\`\n${c}\n\`\`\``)
      budget -= f.size
    }
  }
  const user = `${ctx.run.prompt}

---
Ficheiros atuais do projeto:
${list || '(nenhum)'}${included.length ? `\n\nConteúdo atual dos ficheiros principais (já não precisas de os ler):\n${included.join('\n\n')}` : ''}${recent ? `\n\nPedidos anteriores neste projeto:\n${recent}` : ''}`
  return [
    { role: 'system', content: systemPrompt(ctx.run.mode, ctx.template, agentsMd) },
    { role: 'user', content: user, images: ctx.run.images?.length ? ctx.run.images : undefined },
  ]
}

const fileSize = (s: string) => new Blob([s]).size

async function execTool(
  ctx: RunContext,
  name: string,
  args: Record<string, any>,
  event: (kind: EventKind, title: string, detail?: string) => void,
): Promise<{ result: string; finished?: string }> {
  const path = typeof args.path === 'string' ? args.path.replace(/^\.?\//, '').trim() : ''
  switch (name) {
    case 'list_files': {
      event('list', 'A listar ficheiros')
      return { result: ctx.files.list().map((f) => `${f.path} (${f.size} B)`).join('\n') || '(sem ficheiros)' }
    }
    case 'read_file': {
      const c = ctx.files.read(path)
      event('read', `A ler ${path}`)
      if (c === undefined) return { result: `ERRO: o ficheiro "${path}" não existe.` }
      return { result: c }
    }
    case 'write_file': {
      if (!path) return { result: 'ERRO: falta o caminho.' }
      if (typeof args.content !== 'string') return { result: 'ERRO: falta o conteúdo.' }
      const existed = ctx.files.read(path) !== undefined
      await ctx.files.write(path, args.content)
      if (!ctx.run.changed_files.includes(path)) ctx.run.changed_files.push(path)
      event('write', `${existed ? 'A editar' : 'A criar'} ${path}`, `${fileSize(args.content)} B`)
      return { result: `OK: ${path} gravado (${fileSize(args.content)} B).` }
    }
    case 'delete_file': {
      if (ctx.files.read(path) === undefined) return { result: `ERRO: "${path}" não existe.` }
      await ctx.files.remove(path)
      if (!ctx.run.changed_files.includes(path)) ctx.run.changed_files.push(path)
      event('delete', `A apagar ${path}`)
      return { result: `OK: ${path} apagado.` }
    }
    case 'run_sql': {
      if (!ctx.supabase) return { result: 'ERRO: nenhum Supabase ligado a este projeto.' }
      const q = String(args.query || '').trim()
      if (!q) return { result: 'ERRO: SQL vazio.' }
      event('info', 'A executar SQL no Supabase', q.length > 140 ? q.slice(0, 140) + '…' : q)
      try {
        const out = await sbSql(ctx.supabase.token, ctx.supabase.ref, q)
        const text = JSON.stringify(out ?? [])
        return { result: `OK. Resultado: ${text.length > 20000 ? text.slice(0, 20000) + '…(truncado)' : text}` }
      } catch (e: any) {
        event('error', 'SQL falhou', e.message)
        return { result: `ERRO SQL: ${e.message}` }
      }
    }
    case 'finish': {
      const summary = String(args.summary || '').trim() || 'Concluído.'
      return { result: 'OK', finished: summary }
    }
    default:
      return { result: `ERRO: ferramenta desconhecida "${name}".` }
  }
}

const isQuotaOrOverload = (msg: string) => /\((429|503|502|504)\)|quota|sobrecarregado|demorou mais de/i.test(msg)

// Recomeça o histórico de forma neutra (sem chamadas de ferramentas de outro modelo),
// com os ficheiros atuais e a indicação do que já foi feito.
function rebaseForNewModel(ctx: RunContext) {
  const run = ctx.run
  const fresh = initialMessages(ctx)
  const done = run.changed_files.length ? `\n\nJá alteraste nesta tarefa: ${run.changed_files.join(', ')}. Os ficheiros acima já mostram essas alterações; continua a partir daí sem repetir o que já está feito.` : ''
  fresh[1] = { ...fresh[1], content: `${fresh[1].content}${done}` }
  // mantém o contexto extra do sistema (ex.: base de dados) que foi acrescentado à mensagem inicial
  if (run.messages[0]?.role === 'system') fresh[0] = run.messages[0]
  run.messages = fresh
}

// Executa (ou continua) um run até terminar, pausar, falhar ou ser cancelado.
export async function runAgent(ctx: RunContext): Promise<AgentRun> {
  const run = ctx.run
  const tools = toolsFor(run.mode, !!ctx.supabase)
  const rebase = (run as AgentRun & { _rebase?: boolean })._rebase
  delete (run as AgentRun & { _rebase?: boolean })._rebase
  if (!run.messages.length) {
    run.messages = initialMessages(ctx)
    if (rebase && run.changed_files.length)
      run.messages[1].content += `\n\nJá alteraste nesta tarefa: ${run.changed_files.join(', ')}. Os ficheiros acima já mostram essas alterações; continua a partir daí sem repetir o que já está feito.`
    if (ctx.supabase) {
      let schema = ''
      try {
        schema = await sbSchemaSummary(ctx.supabase.token, ctx.supabase.ref)
      } catch {
        schema = '(não foi possível ler o esquema)'
      }
      const client = ctx.template === 'static' ? 'supabase.js (cliente global window.db)' : 'src/lib/supabase.ts (export const supabase)'
      run.messages[0].content += `

BASE DE DADOS: este projeto está ligado ao Supabase "${ctx.supabase.name}" (${ctx.supabase.url}). O cliente já existe em ${client}; usa-o na app.
Usa a ferramenta run_sql para criar/alterar tabelas, ativar RLS com políticas adequadas (a app usa a chave pública) e inserir dados de exemplo.
Antes de apagar tabelas ou dados (DROP, DELETE, TRUNCATE) pede confirmação ao utilizador, a não ser que ele o tenha pedido explicitamente.
Esquema atual (public):
${schema}`
    }
  }
  run.status = 'running'
  run.error = null

  const event = (kind: EventKind, title: string, detail?: string, ms?: number) => {
    const e: AgentEvent = { seq: run.events.length + 1, kind, title, detail, at: nowIso(), ms }
    run.events = [...run.events, e]
    ctx.onUpdate({ ...run })
  }
  const save = async () => {
    ctx.onUpdate({ ...run })
    await ctx.persist(run)
  }

  await save()
  let emptyRounds = 0

  try {
    while (run.step < run.rounds_cap) {
      if (ctx.signal.aborted) throw new DOMException('cancelado', 'AbortError')
      const t0 = Date.now()
      let res
      try {
        res = await callLlm(ctx.provider, run.model, run.messages, tools, ctx.signal, run.effort)
      } catch (err: any) {
        const next = ctx.fallbacks?.shift()
        if (!next || err?.name === 'AbortError' || !isQuotaOrOverload(String(err?.message || ''))) throw err
        event('info', `${run.model}: ${/429|quota/i.test(err.message) ? 'quota esgotada' : 'indisponível'}. A continuar com ${next.model} (${next.provider.name}).`)
        ctx.provider = next.provider
        run.provider_id = next.provider.id
        run.provider_name = next.provider.name
        run.model = next.model
        rebaseForNewModel(ctx)
        await save()
        continue
      }
      run.step += 1
      run.tokens_in += res.usage.input || 0
      run.tokens_out += res.usage.output || 0

      run.messages.push({ role: 'assistant', content: res.content || '', tool_calls: res.tool_calls.length ? res.tool_calls : undefined })
      if (res.content?.trim()) event('text', res.content.trim(), undefined, Date.now() - t0)

      if (!res.tool_calls.length) {
        // sem ferramentas: resposta final em texto
        if (!res.content?.trim()) {
          emptyRounds++
          if (emptyRounds >= 2) throw new Error('O modelo devolveu respostas vazias. Tenta outro modelo.')
          run.messages.push({ role: 'user', content: 'Continua. Usa as ferramentas ou chama finish.' })
          await save()
          continue
        }
        run.summary = res.content.trim()
        run.status = 'done'
        break
      }

      let finished: string | undefined
      for (const tc of res.tool_calls) {
        let out: { result: string; finished?: string }
        try {
          out = await execTool(ctx, tc.name, parseArgs(tc.arguments), (k, t, d) => event(k, t, d))
        } catch (e: any) {
          out = { result: `ERRO: ${e?.message || e}` }
          event('error', `Falha em ${tc.name}`, String(e?.message || e))
        }
        run.messages.push({ role: 'tool', tool_call_id: tc.id, content: out.result.slice(0, 60000) })
        if (out.finished) finished = out.finished
      }
      await save()
      if (finished) {
        run.summary = finished
        run.status = 'done'
        break
      }
    }
    if (run.status === 'running') {
      run.status = 'paused'
      event('info', `Pausado após ${run.step} rodadas. Carrega em "Continuar" para seguir.`)
    } else {
      event('done', run.changed_files.length ? 'Concluído' : 'Resposta pronta', run.summary || undefined)
    }
  } catch (e: any) {
    if (e?.name === 'AbortError' || ctx.signal.aborted) {
      run.status = 'cancelled'
      event('info', 'Parado por ti.')
    } else {
      run.status = 'failed'
      run.error = e?.message || String(e)
      event('error', 'Não concluído', run.error || undefined)
    }
  }
  run.finished_at = nowIso()
  await save()
  return run
}

export function continueRun(run: AgentRun, switchTo?: { provider: AiProvider; model: string }): AgentRun {
  const next: AgentRun = { ...run, rounds_cap: run.step + 16, status: 'running', error: null }
  if (switchTo && (switchTo.provider.id !== run.provider_id || switchTo.model !== run.model)) {
    // outro modelo: o histórico é refeito em runAgent (sem chamadas de ferramentas antigas)
    next.provider_id = switchTo.provider.id
    next.provider_name = switchTo.provider.name
    next.model = switchTo.model
    next.messages = []
    ;(next as AgentRun & { _rebase?: boolean })._rebase = true
    return next
  }
  // último pedido falhou a meio: remove a resposta sem resultado para não deixar chamadas pendentes
  const msgs = [...run.messages]
  const last = msgs[msgs.length - 1]
  if (last?.role === 'assistant' && last.tool_calls?.length) msgs.pop()
  next.messages = [...msgs, { role: 'user', content: 'Continua de onde paraste até concluir o pedido.' }]
  return next
}
