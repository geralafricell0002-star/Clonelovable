import { HttpError } from './errors.js'
import { supabaseProxy } from './integrations.js'
import { oauthCallback, oauthLogin, oauthStatus, supabaseRefresh } from './oauth.js'
// Proxy de IA sem estado: recebe a configuração do fornecedor + mensagens e devolve
// a resposta normalizada. Usado pela Vercel (api/*.ts) e pelo servidor de dev (vite.config.ts).

export type ProviderKind = 'openai_compat' | 'anthropic' | 'chatgpt'

export interface ProviderConfig {
  kind: ProviderKind
  base_url: string
  api_key: string
}

export interface ToolCall {
  id: string
  name: string
  arguments: string // JSON
  // Campos extra que o fornecedor anexa à chamada (ex.: Gemini 3 "thought_signature")
  // e que têm de ser devolvidos tal e qual no pedido seguinte
  extra?: Record<string, unknown>
}

// Formato interno (estilo OpenAI) das mensagens
export interface ChatMessage {
  role: 'system' | 'user' | 'assistant' | 'tool'
  content: string
  tool_calls?: ToolCall[]
  tool_call_id?: string
  images?: string[] // data URLs (só em mensagens de utilizador)
}

export interface ToolDef {
  name: string
  description: string
  parameters: Record<string, unknown>
}

export interface LlmRequest {
  provider: ProviderConfig
  model: string
  messages: ChatMessage[]
  tools?: ToolDef[]
  max_tokens?: number
  temperature?: number
  reasoning_effort?: 'low' | 'medium' | 'high'
}

export interface LlmResponse {
  content: string
  tool_calls: ToolCall[]
  usage: { input: number; output: number }
  stop_reason: string
}

export { HttpError }

const trim = (u: string) => u.replace(/\/+$/, '')

function friendlyError(status: number, body: string): string {
  let detail = body
  try {
    const j = JSON.parse(body)
    detail = j?.error?.message || j?.message || j?.error || body
    if (typeof detail !== 'string') detail = JSON.stringify(detail)
  } catch {
    /* corpo não é JSON */
  }
  detail = String(detail).slice(0, 400)
  if (status === 401 || status === 403) return `Chave inválida ou sem permissão (${status}). ${detail}`
  if (status === 404) return `Modelo ou endereço não encontrado (404). ${detail}`
  if (status === 429) return `Limite de pedidos ou quota atingido (429). Espere um pouco ou troque de fornecedor. ${detail}`
  if (status === 503) return `O modelo está sobrecarregado neste momento (503). Escolhe outro modelo (ex.: gemini-3-flash-preview) ou tenta daqui a pouco.`
  if (status >= 500) return `O fornecedor está com problemas (${status}). ${detail}`
  return `Erro ${status}: ${detail}`
}

const TIMEOUT_MS = 150_000

async function post(url: string, headers: Record<string, string>, body: unknown) {
  // Tenta de novo uma vez quando o fornecedor está sobrecarregado (503/502) ou a responder com erro temporário
  for (let attempt = 0; ; attempt++) {
    let res: Response
    try {
      res = await fetch(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...headers },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      })
    } catch (e: any) {
      if (e?.name === 'TimeoutError' || e?.name === 'AbortError')
        throw new HttpError(504, `O modelo demorou mais de ${TIMEOUT_MS / 1000} s a responder. Escolhe um modelo mais rápido (ex.: gemini-3-flash-preview) ou o modo ⚡ Rápido.`)
      throw new HttpError(502, `Não foi possível contactar o fornecedor: ${e?.message || e}`)
    }
    if ((res.status === 503 || res.status === 502) && attempt === 0) {
      await new Promise((r) => setTimeout(r, 1500))
      continue
    }
    return parseResponse(res)
  }
}

async function parseResponse(res: Response) {
  const text = await res.text()
  if (!res.ok) throw new HttpError(res.status, friendlyError(res.status, text))
  try {
    return JSON.parse(text)
  } catch {
    throw new HttpError(502, 'Resposta inválida do fornecedor.')
  }
}

// ---------- OpenAI compatível ----------
function toOpenAiMessages(messages: ChatMessage[]) {
  return messages.map((m) => {
    if (m.role === 'tool') return { role: 'tool', tool_call_id: m.tool_call_id, content: m.content }
    if (m.role === 'assistant') {
      const out: Record<string, unknown> = { role: 'assistant', content: m.content || null }
      if (m.tool_calls?.length)
        out.tool_calls = m.tool_calls.map((t) => ({
          ...(t.extra || {}),
          id: t.id,
          type: 'function',
          function: { name: t.name, arguments: t.arguments || '{}' },
        }))
      return out
    }
    if (m.role === 'user' && m.images?.length) {
      return {
        role: 'user',
        content: [
          { type: 'text', text: m.content },
          ...m.images.map((url) => ({ type: 'image_url', image_url: { url } })),
        ],
      }
    }
    return { role: m.role, content: m.content }
  })
}

async function callOpenAi(req: LlmRequest): Promise<LlmResponse> {
  const body: Record<string, unknown> = {
    model: req.model,
    messages: toOpenAiMessages(req.messages),
    max_tokens: req.max_tokens ?? 8192,
  }
  if (req.temperature !== undefined) body.temperature = req.temperature
  if (req.reasoning_effort) body.reasoning_effort = req.reasoning_effort
  if (req.tools?.length) {
    body.tools = req.tools.map((t) => ({
      type: 'function',
      function: { name: t.name, description: t.description, parameters: t.parameters },
    }))
    body.tool_choice = 'auto'
  }
  const headers: Record<string, string> = {}
  if (req.provider.api_key) headers.authorization = `Bearer ${req.provider.api_key}`
  if (req.provider.base_url.includes('openrouter.ai')) {
    headers['HTTP-Referer'] = 'https://forja.local'
    headers['X-Title'] = 'Forja'
  }
  const j = await post(`${trim(req.provider.base_url)}/chat/completions`, headers, body)
  const choice = j?.choices?.[0]
  if (!choice) throw new HttpError(502, 'O fornecedor não devolveu nenhuma resposta.')
  const msg = choice.message || {}
  let content = ''
  if (typeof msg.content === 'string') content = msg.content
  else if (Array.isArray(msg.content)) content = msg.content.map((c: { text?: string }) => c.text || '').join('')
  const tool_calls: ToolCall[] = (msg.tool_calls || []).map((t: any, i: number) => {
    // guarda tudo o que não é id/type/function (ex.: extra_content.google.thought_signature)
    const { id, type: _type, function: fn, index: _index, ...extra } = t || {}
    return {
      id: id || `call_${Date.now()}_${i}`,
      name: fn?.name || '',
      arguments: typeof fn?.arguments === 'string' ? fn.arguments : JSON.stringify(fn?.arguments ?? {}),
      ...(Object.keys(extra).length ? { extra } : {}),
    }
  })
  return {
    content,
    tool_calls,
    usage: { input: j?.usage?.prompt_tokens ?? 0, output: j?.usage?.completion_tokens ?? 0 },
    stop_reason: choice.finish_reason || 'stop',
  }
}

// ---------- Anthropic Messages ----------
function dataUrlToAnthropic(url: string) {
  const m = /^data:([^;]+);base64,(.*)$/.exec(url)
  if (!m) return { type: 'image', source: { type: 'url', url } }
  return { type: 'image', source: { type: 'base64', media_type: m[1], data: m[2] } }
}

function toAnthropic(messages: ChatMessage[]) {
  const system = messages.filter((m) => m.role === 'system').map((m) => m.content).join('\n\n')
  const out: { role: 'user' | 'assistant'; content: any[] }[] = []
  const push = (role: 'user' | 'assistant', block: any) => {
    const last = out[out.length - 1]
    if (last && last.role === role) last.content.push(block)
    else out.push({ role, content: [block] })
  }
  for (const m of messages) {
    if (m.role === 'system') continue
    if (m.role === 'user') {
      if (m.content) push('user', { type: 'text', text: m.content })
      for (const img of m.images || []) push('user', dataUrlToAnthropic(img))
    } else if (m.role === 'assistant') {
      if (m.content) push('assistant', { type: 'text', text: m.content })
      for (const t of m.tool_calls || []) {
        let input: unknown = {}
        try {
          input = JSON.parse(t.arguments || '{}')
        } catch {
          input = {}
        }
        push('assistant', { type: 'tool_use', id: t.id, name: t.name, input })
      }
    } else if (m.role === 'tool') {
      push('user', { type: 'tool_result', tool_use_id: m.tool_call_id, content: m.content })
    }
  }
  return { system, messages: out }
}

async function callAnthropic(req: LlmRequest): Promise<LlmResponse> {
  const { system, messages } = toAnthropic(req.messages)
  const body: Record<string, unknown> = {
    model: req.model,
    max_tokens: req.max_tokens ?? 8192,
    messages,
  }
  if (system) body.system = system
  if (req.temperature !== undefined) body.temperature = req.temperature
  if (req.tools?.length)
    body.tools = req.tools.map((t) => ({ name: t.name, description: t.description, input_schema: t.parameters }))
  const j = await post(
    `${trim(req.provider.base_url)}/messages`,
    { 'x-api-key': req.provider.api_key, 'anthropic-version': '2023-06-01' },
    body,
  )
  let content = ''
  const tool_calls: ToolCall[] = []
  for (const b of j?.content || []) {
    if (b.type === 'text') content += b.text
    if (b.type === 'tool_use') tool_calls.push({ id: b.id, name: b.name, arguments: JSON.stringify(b.input ?? {}) })
  }
  return {
    content,
    tool_calls,
    usage: { input: j?.usage?.input_tokens ?? 0, output: j?.usage?.output_tokens ?? 0 },
    stop_reason: j?.stop_reason || 'end_turn',
  }
}

export async function chat(req: LlmRequest): Promise<LlmResponse> {
  if (!req?.provider || (!req.provider.base_url && req.provider.kind !== 'chatgpt') || !req.model) throw new HttpError(400, 'Fornecedor ou modelo em falta.')
  return req.provider.kind === 'anthropic' ? callAnthropic(req) : callOpenAi(req)
}

export async function listModels(provider: ProviderConfig): Promise<string[]> {
  if (!provider?.base_url) throw new HttpError(400, 'Endereço do fornecedor em falta.')
  const headers: Record<string, string> =
    provider.kind === 'anthropic'
      ? { 'x-api-key': provider.api_key, 'anthropic-version': '2023-06-01' }
      : provider.api_key
        ? { authorization: `Bearer ${provider.api_key}` }
        : {}
  const res = await fetch(`${trim(provider.base_url)}/models`, { headers })
  const text = await res.text()
  if (!res.ok) throw new HttpError(res.status, friendlyError(res.status, text))
  let j: any
  try {
    j = JSON.parse(text)
  } catch {
    throw new HttpError(502, 'Resposta inválida ao listar modelos.')
  }
  const arr: any[] = j?.data || j?.models || j?.result || []
  const ids = arr
    .map((m) => (typeof m === 'string' ? m : m.id || m.name || ''))
    .filter(Boolean)
    .map((s: string) => s.replace(/^models\//, ''))
  return [...new Set(ids)].sort()
}

// Módulo opcional do "Sign in with ChatGPT" (só existe no servidor local, ver vite.config.ts)
export interface ChatGptModule {
  status(): unknown
  startLogin(returnTo: string): unknown
  logout(): void
  listModels(): Promise<string[]>
  chat(req: LlmRequest): Promise<LlmResponse>
}

const NOT_LOCAL =
  'O login com ChatGPT só funciona quando o Forja corre no teu PC (npm run dev). Na Vercel usa um fornecedor com chave de API.'

// Adaptador genérico Request -> Response (Web API), usado pela Vercel e pelo Vite
export async function handle(pathname: string, request: Request, chatgpt?: ChatGptModule): Promise<Response> {
  const json = (data: unknown, status = 200) =>
    new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } })
  // Login de um clique (redirecionamentos OAuth)
  const auth = /^\/api\/auth\/(github|supabase)\/(login|callback)$/.exec(pathname)
  if (auth && request.method === 'GET') {
    const provider = auth[1] as 'github' | 'supabase'
    return auth[2] === 'login' ? oauthLogin(provider, request) : oauthCallback(provider, request)
  }
  if (request.method !== 'POST') return json({ error: 'Use POST.' }, 405)
  try {
    const body = (await request.json().catch(() => ({}))) as any
    if (pathname === '/api/auth/status') return json(oauthStatus())
    if (pathname === '/api/auth/supabase/refresh') return json(await supabaseRefresh(String(body.refresh_token || '')))
    if (pathname === '/api/supabase') return json(await supabaseProxy(body))
    if (pathname.startsWith('/api/chatgpt/')) {
      if (!chatgpt) return json({ available: false, connected: false, error: NOT_LOCAL }, pathname.endsWith('/status') ? 200 : 400)
      if (pathname.endsWith('/status')) return json(chatgpt.status())
      if (pathname.endsWith('/login')) return json(chatgpt.startLogin(String(body.return_to || 'http://localhost:5173/definicoes')))
      if (pathname.endsWith('/logout')) {
        chatgpt.logout()
        return json({ ok: true })
      }
    }
    const isChatGpt = body?.provider?.kind === 'chatgpt'
    if (isChatGpt && !chatgpt) throw new HttpError(400, NOT_LOCAL)
    if (pathname.endsWith('/llm')) return json(isChatGpt ? await chatgpt!.chat(body) : await chat(body))
    if (pathname.endsWith('/models')) return json({ models: isChatGpt ? await chatgpt!.listModels() : await listModels(body.provider) })
    return json({ error: 'Rota desconhecida.' }, 404)
  } catch (e: any) {
    const status = e instanceof HttpError ? e.status : 500
    return json({ error: e?.message || String(e) }, status)
  }
}
