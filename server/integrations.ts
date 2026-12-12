// Integrações que precisam de passar pelo servidor (as APIs não aceitam chamadas diretas do navegador):
//  - Login com GitHub pelo "device flow" (sem client secret)
//  - Proxy da Management API do Supabase (com o token pessoal do utilizador)
import { HttpError } from './errors.js'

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
