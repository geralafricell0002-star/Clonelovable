import { repo } from './repo'
import { ghMe } from './github'
import { sbListProjects } from './supabaseMgmt'

export interface OAuthResult {
  provider: 'github' | 'supabase'
  ok: boolean
  message: string
}

const ERRORS: Record<string, string> = {
  not_configured: 'A ligação de um clique ainda não está ativa neste site: falta a configuração única do administrador (ver README, secção "Configuração única").',
  cancelled: 'Ligação cancelada.',
  state: 'O pedido de ligação expirou. Tenta outra vez.',
}

export async function oauthStatus(): Promise<{ github: boolean; supabase: boolean }> {
  try {
    const res = await fetch('/api/auth/status', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })
    return await res.json()
  } catch {
    return { github: false, supabase: false }
  }
}

export const startOAuth = (provider: 'github' | 'supabase') => {
  window.location.href = `/api/auth/${provider}/login`
}

// Lê o resultado do login que volta no fragmento da URL (#oauth=…) e guarda os tokens
export async function consumeOAuthHash(): Promise<OAuthResult | null> {
  const m = /#oauth=([^&]+)/.exec(window.location.hash)
  if (!m) return null
  history.replaceState(null, '', window.location.pathname + window.location.search)
  let data: any
  try {
    data = JSON.parse(atob(decodeURIComponent(m[1])))
  } catch {
    return null
  }
  const provider = data.provider as 'github' | 'supabase'
  const name = provider === 'github' ? 'GitHub' : 'Supabase'
  if (data.error) return { provider, ok: false, message: ERRORS[data.error] || `Não foi possível ligar o ${name}: ${data.error}` }
  try {
    if (provider === 'github') {
      const me = await ghMe(data.access_token)
      await repo.saveSettings({ github_token: data.access_token, github_user: me.login })
      return { provider, ok: true, message: `GitHub ligado como ${me.login}.` }
    }
    await repo.saveSettings({ supabase_token: data.access_token, supabase_refresh_token: data.refresh_token || '', supabase_expires_at: data.expires_at || 0 })
    const list = await sbListProjects(data.access_token)
    return { provider, ok: true, message: `Supabase ligado: ${list.length} projeto(s).` }
  } catch (e: any) {
    return { provider, ok: false, message: e.message }
  }
}
