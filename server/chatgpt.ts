// "Sign in with ChatGPT" (fluxo oficial para apps open-source / alojadas localmente).
// Só funciona com o servidor local (npm run dev): o retorno do login tem de ir para
// http://127.0.0.1:1455/auth/callback. Os tokens ficam no ficheiro .forja-chatgpt.json
// (na pasta do projeto, ignorado pelo git) e nunca são enviados ao navegador.
import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import type { ChatMessage, LlmRequest, LlmResponse, ToolCall } from './llm'
import { HttpError } from './errors.js'

const AUTHORIZE = 'https://auth.openai.com/api/accounts/authorize'
const TOKEN = 'https://auth.openai.com/api/accounts/oauth/token'
const ISSUER = 'https://auth.openai.com'
const RESOURCE = 'https://api.openai.com/v1'
const SCOPE = 'openid profile email offline_access resource.invoke chatgpt.tokens.use.direct'
const CALLBACK_PORT = 1455
const REDIRECT_URI = `http://127.0.0.1:${CALLBACK_PORT}/auth/callback`
const APP_NAME = 'Forja'

interface Store {
  host_id: string
  client_id?: string
  email?: string
  access_token?: string
  refresh_token?: string
  id_token?: string
  expires_at?: number
  scopes?: string
  pending?: { state: string; nonce: string; verifier: string; return_to: string; created: number }
}

const FILE = path.resolve(process.cwd(), '.forja-chatgpt.json')

function load(): Store {
  if (existsSync(FILE)) {
    try {
      return JSON.parse(readFileSync(FILE, 'utf8'))
    } catch {
      /* ficheiro corrompido: recomeça */
    }
  }
  const s: Store = { host_id: `urn:uuid:${randomUUID()}` }
  save(s)
  return s
}
function save(s: Store) {
  writeFileSync(FILE, JSON.stringify(s, null, 2))
}

const b64url = (buf: Buffer) => buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')

function decodeJwt(token: string): Record<string, any> {
  try {
    return JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString('utf8'))
  } catch {
    return {}
  }
}

export function status() {
  const s = load()
  return { available: true, connected: Boolean(s.access_token && s.refresh_token), email: s.email || null }
}

export function logout() {
  const s = load()
  delete s.access_token
  delete s.refresh_token
  delete s.expires_at
  delete s.scopes
  delete s.pending
  save(s) // mantém host_id, client_id, email e id_token para a próxima autorização
}

export function startLogin(returnTo: string) {
  ensureCallbackServer()
  const s = load()
  const state = b64url(randomBytes(24))
  const nonce = b64url(randomBytes(24))
  const verifier = b64url(randomBytes(48))
  const challenge = b64url(createHash('sha256').update(verifier).digest())
  s.pending = { state, nonce, verifier, return_to: returnTo, created: Date.now() }
  save(s)
  const p = new URLSearchParams({
    client_id: s.client_id || 'dynamic_agent_client',
    ext_agent_host_id: s.host_id,
    response_type: 'code',
    redirect_uri: REDIRECT_URI,
    scope: SCOPE,
    resource: RESOURCE,
    state,
    nonce,
    code_challenge_method: 'S256',
    code_challenge: challenge,
  })
  if (!s.client_id) p.set('agent_name_hint', APP_NAME)
  else {
    if (s.id_token) p.set('id_token_hint', s.id_token)
    if (s.email) p.set('login_hint', s.email)
  }
  return { url: `${AUTHORIZE}?${p.toString()}` }
}

async function exchange(code: string, clientId: string, verifier: string) {
  const body = new URLSearchParams({
    grant_type: 'authorization_code',
    client_id: clientId,
    code,
    code_verifier: verifier,
    redirect_uri: REDIRECT_URI,
    resource: RESOURCE,
  })
  const res = await fetch(TOKEN, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body })
  const j: any = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(j.error_description || j.error || `Erro ${res.status} ao trocar o código.`)
  return j
}

async function handleCallback(url: URL): Promise<{ ok: boolean; message: string; returnTo: string }> {
  const s = load()
  const pending = s.pending
  const returnTo = pending?.return_to || 'http://localhost:5173/definicoes'
  if (!pending || url.searchParams.get('state') !== pending.state) return { ok: false, message: 'Pedido de login inválido ou expirado. Tenta outra vez.', returnTo }
  if (url.searchParams.get('error')) return { ok: false, message: `Autorização recusada (${url.searchParams.get('error')}).`, returnTo }
  const code = url.searchParams.get('code')
  const issued = url.searchParams.get('client_id')
  if (!code) return { ok: false, message: 'Não chegou nenhum código de autorização.', returnTo }
  if (s.client_id && issued && issued !== s.client_id) return { ok: false, message: 'O ChatGPT devolveu um cliente diferente do registado.', returnTo }
  const clientId = s.client_id || issued
  if (!clientId) return { ok: false, message: 'Registo incompleto: o ChatGPT não devolveu um client_id.', returnTo }
  try {
    const t = await exchange(code, clientId, pending.verifier)
    const claims = decodeJwt(t.id_token || '')
    if (claims.iss && claims.iss !== ISSUER) throw new Error('Emissor do token inesperado.')
    if (claims.aud && ![].concat(claims.aud).includes(clientId as never)) throw new Error('Token emitido para outro cliente.')
    if (claims.nonce && claims.nonce !== pending.nonce) throw new Error('Nonce inválido.')
    const scopes: string = t.scope || url.searchParams.get('scope') || ''
    if (!scopes.includes('chatgpt.tokens.use.direct'))
      throw new Error('A conta não autorizou o uso do plano ChatGPT (falta a permissão chatgpt.tokens.use.direct). Confirma que tens Plus ou Pro.')
    Object.assign(s, {
      client_id: clientId,
      access_token: t.access_token,
      refresh_token: t.refresh_token,
      id_token: t.id_token,
      expires_at: Date.now() + (Number(t.expires_in) || 3600) * 1000,
      scopes,
      email: claims.email || s.email,
    })
    delete s.pending
    save(s)
    return { ok: true, message: `Ligado como ${s.email || 'utilizador ChatGPT'}.`, returnTo }
  } catch (e: any) {
    return { ok: false, message: e.message || String(e), returnTo }
  }
}

let callbackServer: http.Server | null = null
function ensureCallbackServer() {
  if (callbackServer) return
  callbackServer = http.createServer(async (req, res) => {
    const url = new URL(req.url || '/', `http://127.0.0.1:${CALLBACK_PORT}`)
    if (url.pathname !== '/auth/callback') {
      res.statusCode = 404
      return res.end('Não encontrado')
    }
    const r = await handleCallback(url)
    res.setHeader('content-type', 'text/html; charset=utf-8')
    res.end(`<!doctype html><meta charset="utf-8"><title>Forja</title>
<body style="font-family:system-ui;background:#121216;color:#eee;display:flex;align-items:center;justify-content:center;height:100vh;margin:0">
<div style="text-align:center;max-width:480px"><h2>${r.ok ? '✅ ChatGPT ligado' : '❌ Não foi possível ligar'}</h2><p>${r.message.replace(/</g, '&lt;')}</p>
<p><a style="color:#fb923c" href="${r.returnTo}">Voltar ao Forja</a></p></div>
${r.ok ? `<script>setTimeout(()=>{ if (window.opener) window.close(); else location.href=${JSON.stringify(r.returnTo)} },1500)</script>` : ''}</body>`)
  })
  callbackServer.on('error', (e: any) => {
    console.error(`[forja] Não foi possível abrir a porta ${CALLBACK_PORT} para o login do ChatGPT:`, e.message)
    callbackServer = null
  })
  callbackServer.listen(CALLBACK_PORT, '127.0.0.1')
}

async function accessToken(): Promise<string> {
  const s = load()
  if (!s.access_token || !s.refresh_token || !s.client_id) throw new HttpError(401, 'ChatGPT não ligado. Vai a Definições e carrega em "Entrar com ChatGPT".')
  if (s.expires_at && s.expires_at - Date.now() > 60_000) return s.access_token
  const res = await fetch(TOKEN, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'refresh_token', client_id: s.client_id, refresh_token: s.refresh_token, resource: RESOURCE }),
  })
  const j: any = await res.json().catch(() => ({}))
  if (!res.ok) {
    if (j.error === 'invalid_grant') logout()
    throw new HttpError(401, 'A sessão do ChatGPT expirou. Entra de novo em Definições.')
  }
  s.access_token = j.access_token
  if (j.refresh_token) s.refresh_token = j.refresh_token
  if (j.id_token) s.id_token = j.id_token
  s.expires_at = Date.now() + (Number(j.expires_in) || 3600) * 1000
  save(s)
  return s.access_token!
}

// O identificador do modelo é o "slug" (ex.: gpt-6.2-sol), não o nome mostrado (ex.: "GPT-6.2 Sol")
export function normalizeModel(m: string) {
  const t = (m || '').trim()
  return /[\sA-Z]/.test(t) ? t.toLowerCase().replace(/\s+/g, '-') : t
}

export async function listModels(): Promise<string[]> {
  const token = await accessToken()
  const res = await fetch(`${RESOURCE}/models`, { headers: { authorization: `Bearer ${token}` } })
  const text = await res.text()
  let j: any = {}
  try {
    j = JSON.parse(text)
  } catch {
    /* não JSON */
  }
  if (!res.ok) throw new HttpError(res.status, j?.error?.message || `Erro ${res.status} ao listar modelos.`)
  const arr: any[] = Array.isArray(j) ? j : j.data || j.models || j.items || j.results || []
  const out = arr
    .filter((m) => typeof m === 'string' || !m.visibility || m.visibility === 'list')
    .map((m) => (typeof m === 'string' ? m : m.slug || m.id || m.model || m.name || ''))
    .filter(Boolean)
    .map(normalizeModel)
  if (!out.length)
    throw new HttpError(502, `A OpenAI não devolveu modelos reconhecíveis. Escreve o identificador à mão (ex.: gpt-6.2-sol). Resposta: ${text.slice(0, 300)}`)
  return [...new Set(out)]
}

// Converte as mensagens internas para o formato "input" da Responses API
function toResponsesInput(messages: ChatMessage[]) {
  const instructions = messages.filter((m) => m.role === 'system').map((m) => m.content).join('\n\n')
  const input: any[] = []
  for (const m of messages) {
    if (m.role === 'system') continue
    if (m.role === 'user') {
      const content: any[] = [{ type: 'input_text', text: m.content }]
      for (const img of m.images || []) content.push({ type: 'input_image', image_url: img })
      input.push({ role: 'user', content })
    } else if (m.role === 'assistant') {
      if (m.content) input.push({ role: 'assistant', content: [{ type: 'output_text', text: m.content }] })
      for (const t of m.tool_calls || []) input.push({ type: 'function_call', call_id: t.id, name: t.name, arguments: t.arguments || '{}' })
    } else if (m.role === 'tool') {
      input.push({ type: 'function_call_output', call_id: m.tool_call_id, output: m.content })
    }
  }
  return { instructions, input }
}

export async function chat(req: LlmRequest): Promise<LlmResponse> {
  const token = await accessToken()
  const { instructions, input } = toResponsesInput(req.messages)
  const body: Record<string, unknown> = { model: normalizeModel(req.model), input, store: false, stream: true }
  if (instructions) body.instructions = instructions
  if (req.reasoning_effort) body.reasoning = { effort: req.reasoning_effort }
  if (req.tools?.length) body.tools = req.tools.map((t) => ({ type: 'function', name: t.name, description: t.description, parameters: t.parameters }))
  const res = await fetch(`${RESOURCE}/responses`, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json', accept: 'text/event-stream' },
    body: JSON.stringify(body),
  })
  if (!res.ok || !res.body) {
    const t = await res.text().catch(() => '')
    let msg = t
    try {
      msg = JSON.parse(t)?.error?.message || t
    } catch {
      /* texto simples */
    }
    throw new HttpError(res.status, `ChatGPT ${res.status}: ${String(msg).slice(0, 400)}`)
  }

  // Lê o stream SSE até response.completed
  const reader = res.body.getReader()
  const decoder = new TextDecoder()
  let buf = ''
  let final: any = null
  let failure: string | null = null
  let text = ''
  for (;;) {
    const { value, done } = await reader.read()
    if (done) break
    buf += decoder.decode(value, { stream: true })
    let idx
    while ((idx = buf.indexOf('\n\n')) >= 0) {
      const chunk = buf.slice(0, idx)
      buf = buf.slice(idx + 2)
      const data = chunk
        .split('\n')
        .filter((l) => l.startsWith('data:'))
        .map((l) => l.slice(5).trim())
        .join('')
      if (!data || data === '[DONE]') continue
      let ev: any
      try {
        ev = JSON.parse(data)
      } catch {
        continue
      }
      if (ev.type === 'response.output_text.delta') text += ev.delta || ''
      else if (ev.type === 'response.completed') final = ev.response
      else if (ev.type === 'response.failed' || ev.type === 'response.incomplete' || ev.type === 'error') {
        const code = ev.response?.error?.code || ev.error?.code || ev.code || ''
        const msg = ev.response?.error?.message || ev.error?.message || ev.message || ev.response?.incomplete_details?.reason || ev.type
        failure =
          code === 'subscription_sharing_usage_limit_exceeded'
            ? 'Atingiste o limite de uso do teu plano ChatGPT. Espera um pouco ou troca de fornecedor.'
            : code === 'subscription_sharing_usage_unavailable'
              ? 'O uso do plano ChatGPT não está disponível para esta conta neste momento.'
              : `ChatGPT: ${msg}`
      }
    }
  }
  if (failure) throw new HttpError(502, failure)
  if (!final) throw new HttpError(502, 'A ligação ao ChatGPT foi interrompida antes de terminar. Tenta outra vez.')

  const tool_calls: ToolCall[] = []
  let content = ''
  for (const item of final.output || []) {
    if (item.type === 'message') for (const c of item.content || []) if (c.type === 'output_text') content += c.text || ''
    if (item.type === 'function_call') tool_calls.push({ id: item.call_id || item.id, name: item.name, arguments: item.arguments || '{}' })
  }
  return {
    content: content || text,
    tool_calls,
    usage: { input: final.usage?.input_tokens ?? 0, output: final.usage?.output_tokens ?? 0 },
    stop_reason: final.status || 'completed',
  }
}
