// Login de um clique com GitHub e Supabase (fluxo OAuth padrão, com redirecionamento).
// A app OAuth é registada UMA vez pelo administrador (ver README) e as credenciais ficam
// nas variáveis de ambiente. O utilizador só clica, entra na conta e volta ligado.
import { HttpError } from './errors.js'

const enc = (b: Uint8Array) => btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
const rand = (n = 32) => enc(crypto.getRandomValues(new Uint8Array(n)))
async function challenge(verifier: string) {
  return enc(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))))
}

function cookies(req: Request) {
  const out: Record<string, string> = {}
  for (const part of (req.headers.get('cookie') || '').split(';')) {
    const i = part.indexOf('=')
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim())
  }
  return out
}

function redirect(url: string, setCookie?: string) {
  const headers = new Headers({ location: url, 'cache-control': 'no-store' })
  if (setCookie) headers.append('set-cookie', setCookie)
  return new Response(null, { status: 302, headers })
}

const origin = (req: Request) => {
  const u = new URL(req.url)
  const proto = req.headers.get('x-forwarded-proto') || u.protocol.replace(':', '')
  const host = req.headers.get('x-forwarded-host') || req.headers.get('host') || u.host
  return `${proto}://${host}`
}

const cfg = {
  github: () => ({ id: process.env.GITHUB_CLIENT_ID || '', secret: process.env.GITHUB_CLIENT_SECRET || '' }),
  supabase: () => ({ id: process.env.SUPABASE_OAUTH_CLIENT_ID || '', secret: process.env.SUPABASE_OAUTH_CLIENT_SECRET || '' }),
}

export function oauthStatus() {
  const g = cfg.github()
  const s = cfg.supabase()
  return { github: Boolean(g.id && g.secret), supabase: Boolean(s.id && s.secret) }
}

// Volta à página Conexões com o resultado no fragmento (#…), que nunca vai para o servidor
function back(req: Request, provider: string, payload: Record<string, unknown>) {
  const frag = encodeURIComponent(btoa(JSON.stringify({ provider, ...payload })))
  return redirect(`${origin(req)}/conexoes#oauth=${frag}`, `forja_oauth=; Path=/api/auth; Max-Age=0; HttpOnly; SameSite=Lax`)
}

export async function oauthLogin(provider: 'github' | 'supabase', req: Request): Promise<Response> {
  const c = cfg[provider]()
  if (!c.id || !c.secret) return back(req, provider, { error: 'not_configured' })
  const state = rand(16)
  const verifier = rand(48)
  const redirectUri = `${origin(req)}/api/auth/${provider}/callback`
  const params = new URLSearchParams({
    client_id: c.id,
    redirect_uri: redirectUri,
    state,
    code_challenge: await challenge(verifier),
    code_challenge_method: 'S256',
  })
  let url: string
  if (provider === 'github') {
    params.set('scope', 'repo read:user user:email')
    params.set('prompt', 'select_account')
    url = `https://github.com/login/oauth/authorize?${params}`
  } else {
    params.set('response_type', 'code')
    url = `https://api.supabase.com/v1/oauth/authorize?${params}`
  }
  const cookie = `forja_oauth=${encodeURIComponent(`${provider}.${state}.${verifier}`)}; Path=/api/auth; Max-Age=600; HttpOnly; SameSite=Lax${origin(req).startsWith('https') ? '; Secure' : ''}`
  return redirect(url, cookie)
}

export async function oauthCallback(provider: 'github' | 'supabase', req: Request): Promise<Response> {
  const u = new URL(req.url)
  const err = u.searchParams.get('error')
  if (err) return back(req, provider, { error: err === 'access_denied' ? 'cancelled' : err })
  const [p, state, verifier] = (cookies(req).forja_oauth || '').split('.')
  if (p !== provider || !state || state !== u.searchParams.get('state')) return back(req, provider, { error: 'state' })
  const code = u.searchParams.get('code') || ''
  const c = cfg[provider]()
  const redirectUri = `${origin(req)}/api/auth/${provider}/callback`
  try {
    if (provider === 'github') {
      const res = await fetch('https://github.com/login/oauth/access_token', {
        method: 'POST',
        headers: { accept: 'application/json', 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ client_id: c.id, client_secret: c.secret, code, redirect_uri: redirectUri, code_verifier: verifier }),
      })
      const j: any = await res.json().catch(() => ({}))
      if (!j.access_token) return back(req, provider, { error: j.error_description || j.error || 'token' })
      return back(req, provider, { access_token: j.access_token })
    }
    const t = await supabaseToken({ grant_type: 'authorization_code', code, redirect_uri: redirectUri, code_verifier: verifier })
    return back(req, provider, t)
  } catch (e: any) {
    return back(req, provider, { error: e.message || 'token' })
  }
}

async function supabaseToken(body: Record<string, string>) {
  const c = cfg.supabase()
  const res = await fetch('https://api.supabase.com/v1/oauth/token', {
    method: 'POST',
    headers: {
      'content-type': 'application/x-www-form-urlencoded',
      accept: 'application/json',
      authorization: `Basic ${btoa(`${c.id}:${c.secret}`)}`,
    },
    body: new URLSearchParams(body),
  })
  const j: any = await res.json().catch(() => ({}))
  if (!res.ok || !j.access_token) throw new HttpError(res.status === 200 ? 502 : res.status, j.message || j.error_description || j.error || 'Falha ao obter o token do Supabase.')
  return { access_token: j.access_token as string, refresh_token: (j.refresh_token as string) || '', expires_at: Date.now() + (Number(j.expires_in) || 3600) * 1000 }
}

export function supabaseRefresh(refreshToken: string) {
  if (!refreshToken) throw new HttpError(400, 'Sessão do Supabase sem refresh token. Liga de novo.')
  return supabaseToken({ grant_type: 'refresh_token', refresh_token: refreshToken })
}
