// Management API do Supabase (via /api/supabase, com o token pessoal do utilizador)
import type { ProjectFile, Template } from './types'
import { repo } from './repo'

// Tokens obtidos pelo login (OAuth) expiram: renova-os automaticamente antes de usar
async function freshToken(token: string): Promise<string> {
  const st = await repo.getSettings()
  if (st.supabase_token !== token || !st.supabase_refresh_token || !st.supabase_expires_at) return token
  if (st.supabase_expires_at - Date.now() > 60_000) return token
  const res = await fetch('/api/auth/supabase/refresh', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ refresh_token: st.supabase_refresh_token }),
  })
  const j = await res.json().catch(() => ({}))
  if (!res.ok || !j.access_token) throw new Error('A sessão do Supabase expirou. Volta a carregar em "Conectar Supabase" em Conexões.')
  await repo.saveSettings({ supabase_token: j.access_token, supabase_refresh_token: j.refresh_token || st.supabase_refresh_token, supabase_expires_at: j.expires_at })
  return j.access_token
}

async function sb<T = any>(token: string, method: string, path: string, body?: unknown): Promise<T> {
  token = await freshToken(token)
  const res = await fetch('/api/supabase', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ token, method, path, body }),
  })
  const j = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(j.error || `Erro ${res.status}`)
  return j.data as T
}

export interface SbProject {
  ref: string
  name: string
  region: string
  status: string
  organization_id: string
}

export async function sbListProjects(token: string): Promise<SbProject[]> {
  const arr = await sb<any[]>(token, 'GET', '/v1/projects')
  return (arr || []).map((p) => ({ ref: p.ref || p.id, name: p.name, region: p.region, status: p.status, organization_id: p.organization_id }))
}

export async function sbPublicKey(token: string, ref: string): Promise<string> {
  const keys = await sb<any[]>(token, 'GET', `/v1/projects/${ref}/api-keys`)
  const pub = keys.find((k) => k.type === 'publishable') || keys.find((k) => k.name === 'anon')
  if (!pub?.api_key) throw new Error('Não encontrei a chave pública (anon/publishable) deste projeto.')
  return pub.api_key
}

export async function sbSql(token: string, ref: string, query: string, readOnly = false): Promise<unknown> {
  return sb(token, 'POST', `/v1/projects/${ref}/database/query`, { query, read_only: readOnly })
}

export async function sbTables(token: string, ref: string): Promise<{ schema: string; name: string; rows?: number }[]> {
  const rows = await sbSql(
    token,
    ref,
    `select t.table_schema as schema, t.table_name as name,
       (select reltuples::bigint from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = t.table_schema and c.relname = t.table_name) as rows
     from information_schema.tables t
     where t.table_schema = 'public' and t.table_type = 'BASE TABLE'
     order by 2`,
    true,
  )
  return Array.isArray(rows) ? (rows as any[]) : []
}

export async function sbSchemaSummary(token: string, ref: string): Promise<string> {
  const rows = await sbSql(
    token,
    ref,
    `select table_name, string_agg(column_name || ' ' || data_type, ', ' order by ordinal_position) as cols
     from information_schema.columns where table_schema = 'public' group by table_name order by table_name`,
    true,
  )
  if (!Array.isArray(rows) || !rows.length) return '(sem tabelas no schema public)'
  return (rows as any[]).map((r) => `- ${r.table_name}(${r.cols})`).join('\n')
}

export const sbUrl = (ref: string) => `https://${ref}.supabase.co`

// Ficheiros a escrever no projeto para usar o Supabase ligado
export function supabaseClientFiles(template: Template, url: string, key: string, files: Record<string, string>): ProjectFile[] {
  if (template === 'static') {
    return [
      {
        path: 'supabase.js',
        content: `// Cliente Supabase (gerado pelo Forja). Requer, no index.html, antes deste ficheiro:
// <script src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2"></script>
window.db = window.supabase.createClient('${url}', '${key}')
`,
      },
    ]
  }
  const out: ProjectFile[] = [
    {
      path: 'src/lib/supabase.ts',
      content: `// Cliente Supabase (gerado pelo Forja ao ligar o projeto)
import { createClient } from '@supabase/supabase-js'

export const SUPABASE_URL = '${url}'
export const SUPABASE_KEY = '${key}'

export const supabase = createClient(SUPABASE_URL, SUPABASE_KEY)
`,
    },
  ]
  try {
    const pkg = JSON.parse(files['package.json'] || '{}')
    pkg.dependencies = { ...(pkg.dependencies || {}), '@supabase/supabase-js': pkg.dependencies?.['@supabase/supabase-js'] || '^2.49.4' }
    out.push({ path: 'package.json', content: JSON.stringify(pkg, null, 2) + '\n' })
  } catch {
    /* package.json inválido: deixa como está */
  }
  return out
}
