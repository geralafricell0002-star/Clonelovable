// Integrações que precisam de passar pelo servidor (as APIs não aceitam chamadas diretas do navegador):
//  - Login com GitHub pelo "device flow" (sem client secret)
//  - Proxy da Management API do Supabase (com o token pessoal do utilizador)
import { HttpError } from './errors.js'

const GH_SCOPES = 'repo read:user user:email'

async function formPost(url: string, params: Record<string, string>) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { accept: 'application/json', 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(params),
  })
  const text = await res.text()
  let j: any = {}
  try {
    j = JSON.parse(text)
  } catch {
    throw new HttpError(502, `Resposta inesperada do GitHub: ${text.slice(0, 200)}`)
  }
  if (!res.ok) throw new HttpError(res.status, j.error_description || j.error || `GitHub ${res.status}`)
  return j
}

export function githubConfig() {
  return { client_id: process.env.GITHUB_CLIENT_ID || '' }
}

// Passo 1: pedir um código para o utilizador introduzir em github.com/login/device
export async function githubDeviceStart(clientId: string) {
  const id = clientId || process.env.GITHUB_CLIENT_ID || ''
  if (!id) throw new HttpError(400, 'Falta o Client ID da OAuth App do GitHub. Vê as instruções em Conexões.')
  const j = await formPost('https://github.com/login/device/code', { client_id: id, scope: GH_SCOPES })
  if (j.error === 'device_flow_disabled' || j.error)
    throw new HttpError(400, j.error === 'device_flow_disabled' ? 'Ativa "Enable Device Flow" nas definições da OAuth App do GitHub.' : j.error_description || j.error)
  return {
    device_code: j.device_code,
    user_code: j.user_code,
    verification_uri: j.verification_uri || 'https://github.com/login/device',
    interval: j.interval || 5,
    expires_in: j.expires_in || 900,
  }
}

// Passo 2: perguntar se o utilizador já autorizou
export async function githubDevicePoll(clientId: string, deviceCode: string) {
  const id = clientId || process.env.GITHUB_CLIENT_ID || ''
  const j = await formPost('https://github.com/login/oauth/access_token', {
    client_id: id,
    device_code: deviceCode,
    grant_type: 'urn:ietf:params:oauth:grant-type:device_code',
  })
  if (j.access_token) return { status: 'ok', access_token: j.access_token, scope: j.scope || '' }
  const map: Record<string, string> = {
    authorization_pending: 'pending',
    slow_down: 'slow_down',
    expired_token: 'expired',
    token_expired: 'expired',
    access_denied: 'denied',
  }
  return { status: map[j.error] || 'error', interval: j.interval, error: j.error_description || j.error }
}

// Proxy restrito à Management API do Supabase (/v1/…)
export async function supabaseProxy(body: { token?: string; method?: string; path?: string; body?: unknown }) {
  const token = (body.token || '').trim()
  const path = String(body.path || '')
  const method = (body.method || 'GET').toUpperCase()
  if (!token) throw new HttpError(400, 'Falta o token de acesso do Supabase.')
  if (!/^\/v1\/[A-Za-z0-9/_\-?=&.%]+$/.test(path)) throw new HttpError(400, 'Caminho inválido para a API do Supabase.')
  if (!['GET', 'POST', 'PATCH', 'PUT', 'DELETE'].includes(method)) throw new HttpError(400, 'Método inválido.')
  const res = await fetch(`https://api.supabase.com${path}`, {
    method,
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json', accept: 'application/json' },
    body: method === 'GET' || method === 'DELETE' ? undefined : JSON.stringify(body.body ?? {}),
  })
  const text = await res.text()
  let data: unknown = text
  try {
    data = text ? JSON.parse(text) : null
  } catch {
    /* texto simples */
  }
  if (!res.ok) {
    const msg = (data as any)?.message || (data as any)?.error || text || res.statusText
    if (res.status === 401) throw new HttpError(401, 'Token do Supabase inválido ou expirado.')
    if (res.status === 403) throw new HttpError(403, `Sem permissão no Supabase: ${msg}`)
    throw new HttpError(res.status, `Supabase ${res.status}: ${String(msg).slice(0, 400)}`)
  }
  return { data }
}
