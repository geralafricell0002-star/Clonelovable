import type { ProjectFile } from './types'

// Chamadas diretas à API do GitHub a partir do navegador (a API aceita CORS com token).
const API = 'https://api.github.com'

async function gh<T = any>(token: string, path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(`${API}${path}`, {
    ...init,
    headers: {
      accept: 'application/vnd.github+json',
      authorization: `Bearer ${token}`,
      'x-github-api-version': '2022-11-28',
      ...(init.body ? { 'content-type': 'application/json' } : {}),
      ...(init.headers || {}),
    },
  })
  const text = await res.text()
  let j: any = null
  try {
    j = text ? JSON.parse(text) : null
  } catch {
    /* sem JSON */
  }
  if (!res.ok) {
    const msg = j?.message || text || res.statusText
    if (res.status === 401) throw new Error('Token do GitHub inválido ou expirado.')
    if (res.status === 403) throw new Error(`Sem permissão no GitHub: ${msg}`)
    if (res.status === 404) throw new Error(`Não encontrado no GitHub (repositório ou permissão em falta): ${msg}`)
    throw new Error(`GitHub ${res.status}: ${msg}`)
  }
  return j as T
}

export interface GhRepo {
  full_name: string
  private: boolean
  default_branch: string
  updated_at: string
}

export const ghMe = (token: string) => gh<{ login: string; name?: string; avatar_url: string }>(token, '/user')

export async function ghListRepos(token: string): Promise<GhRepo[]> {
  return gh<GhRepo[]>(token, '/user/repos?per_page=100&sort=updated&affiliation=owner,collaborator,organization_member')
}

export function ghCreateRepo(token: string, name: string, isPrivate: boolean) {
  return gh<GhRepo>(token, '/user/repos', {
    method: 'POST',
    body: JSON.stringify({ name, private: isPrivate, auto_init: true }),
  })
}

const b64 = (s: string) => {
  const bytes = new TextEncoder().encode(s)
  let bin = ''
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(bin)
}

// Ficheiros que o editor importa (texto, sem pastas geradas). Os outros nunca são tocados no envio.
const TEXT_EXT = /\.(html?|css|scss|sass|less|js|jsx|ts|tsx|mjs|cjs|json|md|mdx|txt|svg|xml|yml|yaml|toml|sql|env\.example|gitignore|vue|svelte|astro|prisma|graphql|sh)$/i
const IGNORED = /^(node_modules|dist|build|\.next|\.vercel|\.git)\//
export const isEditable = (path: string, size = 0) =>
  size <= 500_000 && (TEXT_EXT.test(path) || !path.split('/').pop()!.includes('.')) && !IGNORED.test(path) && !path.endsWith('package-lock.json')

// SHA de blob igual ao do git, para saber que ficheiros mudaram sem os reenviar
async function gitBlobSha(content: string) {
  const body = new TextEncoder().encode(content)
  const header = new TextEncoder().encode(`blob ${body.length}\0`)
  const all = new Uint8Array(header.length + body.length)
  all.set(header)
  all.set(body, header.length)
  const hash = await crypto.subtle.digest('SHA-1', all)
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

export class GitConflictError extends Error {}

export async function ghHeadSha(token: string, repo: string, branch: string): Promise<string | null> {
  try {
    const ref = await gh(token, `/repos/${repo}/git/ref/heads/${encodeURIComponent(branch)}`)
    return ref.object.sha
  } catch (e: any) {
    if (String(e.message).includes('Não encontrado')) return null
    throw e
  }
}

export const ghBranches = (token: string, repo: string) =>
  gh<{ name: string }[]>(token, `/repos/${repo}/branches?per_page=100`).then((b) => b.map((x) => x.name))

export interface PushResult {
  sha: string
  url: string
  changed: number
  deleted: number
  unchanged?: boolean
}

// Envia as alterações como um commit, mantendo tudo o que o editor não gere
// (imagens, binários, node_modules…). Só os ficheiros alterados são enviados.
export async function ghPush(
  token: string,
  repo: string,
  branch: string,
  files: ProjectFile[],
  message: string,
  opts: { expectedSha?: string | null; force?: boolean; onProgress?: (msg: string) => void } = {},
): Promise<PushResult> {
  const onProgress = opts.onProgress
  onProgress?.('A ler o repositório…')
  let parentSha = await ghHeadSha(token, repo, branch)
  if (parentSha && opts.expectedSha && parentSha !== opts.expectedSha && !opts.force)
    throw new GitConflictError('O repositório tem alterações novas desde a última sincronização. Usa "Puxar" primeiro, ou "Enviar mesmo assim" para sobrepor.')
  if (!parentSha) {
    const info = await gh(token, `/repos/${repo}`)
    parentSha = await ghHeadSha(token, repo, info.default_branch)
    if (!parentSha) {
      // repositório totalmente vazio: commit inicial pela API de conteúdos
      await gh(token, `/repos/${repo}/contents/README.md`, {
        method: 'PUT',
        body: JSON.stringify({ message: 'Commit inicial', content: b64(`# ${repo.split('/')[1]}\n`), branch }),
      })
      parentSha = await ghHeadSha(token, repo, branch)
    }
  }
  const parent = await gh(token, `/repos/${repo}/git/commits/${parentSha}`)
  const remote = await gh(token, `/repos/${repo}/git/trees/${parent.tree.sha}?recursive=1`)
  const remoteMap = new Map<string, { sha: string; size: number }>()
  for (const e of remote.tree as any[]) if (e.type === 'blob') remoteMap.set(e.path, { sha: e.sha, size: e.size })

  const tree: { path: string; mode: string; type: string; sha: string | null }[] = []
  const local = new Set(files.map((f) => f.path))
  const changedFiles: ProjectFile[] = []
  for (const f of files) {
    const r = remoteMap.get(f.path)
    if (!r || r.sha !== (await gitBlobSha(f.content))) changedFiles.push(f)
  }
  let i = 0
  for (const f of changedFiles) {
    i++
    onProgress?.(`A enviar alterações (${i}/${changedFiles.length}) ${f.path}`)
    const blob = await gh(token, `/repos/${repo}/git/blobs`, { method: 'POST', body: JSON.stringify({ content: b64(f.content), encoding: 'base64' }) })
    tree.push({ path: f.path, mode: '100644', type: 'blob', sha: blob.sha })
  }
  // apaga só ficheiros editáveis que deixaram de existir no projeto
  let deleted = 0
  for (const [path, r] of remoteMap) {
    if (!local.has(path) && isEditable(path, r.size)) {
      tree.push({ path, mode: '100644', type: 'blob', sha: null })
      deleted++
    }
  }
  if (!tree.length) return { sha: parentSha!, url: `https://github.com/${repo}/tree/${branch}`, changed: 0, deleted: 0, unchanged: true }

  onProgress?.('A criar o commit…')
  const newTree = await gh(token, `/repos/${repo}/git/trees`, { method: 'POST', body: JSON.stringify({ base_tree: parent.tree.sha, tree }) })
  const commit = await gh(token, `/repos/${repo}/git/commits`, { method: 'POST', body: JSON.stringify({ message, tree: newTree.sha, parents: [parentSha] }) })
  try {
    await gh(token, `/repos/${repo}/git/refs/heads/${encodeURIComponent(branch)}`, { method: 'PATCH', body: JSON.stringify({ sha: commit.sha, force: !!opts.force }) })
  } catch (e: any) {
    if (!String(e.message).includes('Não encontrado')) throw e
    await gh(token, `/repos/${repo}/git/refs`, { method: 'POST', body: JSON.stringify({ ref: `refs/heads/${branch}`, sha: commit.sha }) })
  }
  return { sha: commit.sha, url: `https://github.com/${repo}/commit/${commit.sha}`, changed: changedFiles.length, deleted }
}

export async function ghImport(
  token: string,
  repo: string,
  branch: string,
  onProgress?: (msg: string) => void,
): Promise<{ files: ProjectFile[]; sha: string; skipped: number }> {
  onProgress?.('A ler a árvore do repositório…')
  const sha = await ghHeadSha(token, repo, branch)
  if (!sha) throw new Error(`O ramo "${branch}" não existe ou o repositório está vazio.`)
  const commit = await gh(token, `/repos/${repo}/git/commits/${sha}`)
  const tree = await gh(token, `/repos/${repo}/git/trees/${commit.tree.sha}?recursive=1`)
  const blobs = (tree.tree as any[]).filter((e) => e.type === 'blob')
  const entries = blobs.filter((e) => isEditable(e.path, e.size))
  if (entries.length > 1500) throw new Error(`O repositório tem ${entries.length} ficheiros de texto; o limite é 1500.`)
  const out: ProjectFile[] = []
  let i = 0
  // descarrega em pequenos lotes paralelos
  for (let k = 0; k < entries.length; k += 8) {
    const batch = entries.slice(k, k + 8)
    const got = await Promise.all(
      batch.map(async (e) => {
        const blob = await gh(token, `/repos/${repo}/git/blobs/${e.sha}`)
        const bin = atob(String(blob.content).replace(/\n/g, ''))
        const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0))
        return { path: e.path as string, content: new TextDecoder().decode(bytes) }
      }),
    )
    out.push(...got)
    i += batch.length
    onProgress?.(`A importar (${i}/${entries.length})…`)
  }
  return { files: out, sha, skipped: blobs.length - entries.length }
}

// ---------- Login com GitHub (device flow, via servidor) ----------
async function api<T>(path: string, body: unknown): Promise<T> {
  const res = await fetch(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
  const j = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(j.error || `Erro ${res.status}`)
  return j as T
}
export const ghConfig = () => api<{ client_id: string }>('/api/github/config', {}).catch(() => ({ client_id: '' }))
export const ghDeviceStart = (client_id: string) =>
  api<{ device_code: string; user_code: string; verification_uri: string; interval: number; expires_in: number }>('/api/github/device', { client_id })
export const ghDevicePoll = (client_id: string, device_code: string) =>
  api<{ status: 'ok' | 'pending' | 'slow_down' | 'expired' | 'denied' | 'error'; access_token?: string; interval?: number; error?: string }>('/api/github/poll', {
    client_id,
    device_code,
  })
