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

// Cria um commit com todos os ficheiros do projeto (substitui a árvore inteira)
export async function ghPush(
  token: string,
  repo: string,
  branch: string,
  files: ProjectFile[],
  message: string,
  onProgress?: (msg: string) => void,
) {
  onProgress?.('A ler o repositório…')
  let parentSha: string | null = null
  try {
    const ref = await gh(token, `/repos/${repo}/git/ref/heads/${encodeURIComponent(branch)}`)
    parentSha = ref.object.sha
  } catch (e: any) {
    if (!String(e.message).includes('Não encontrado')) throw e
  }
  if (!parentSha) {
    // repositório vazio ou ramo novo: tenta partir do ramo padrão
    const info = await gh(token, `/repos/${repo}`)
    try {
      const ref = await gh(token, `/repos/${repo}/git/ref/heads/${info.default_branch}`)
      parentSha = ref.object.sha
    } catch {
      // repositório totalmente vazio: cria um commit inicial através da API de conteúdos
      await gh(token, `/repos/${repo}/contents/README.md`, {
        method: 'PUT',
        body: JSON.stringify({ message: 'Commit inicial', content: b64(`# ${repo.split('/')[1]}\n`), branch }),
      })
      const ref = await gh(token, `/repos/${repo}/git/ref/heads/${encodeURIComponent(branch)}`)
      parentSha = ref.object.sha
    }
  }
  const tree: { path: string; mode: string; type: string; sha: string }[] = []
  let i = 0
  for (const f of files) {
    i++
    onProgress?.(`A enviar ficheiros (${i}/${files.length})…`)
    const blob = await gh(token, `/repos/${repo}/git/blobs`, {
      method: 'POST',
      body: JSON.stringify({ content: b64(f.content), encoding: 'base64' }),
    })
    tree.push({ path: f.path, mode: '100644', type: 'blob', sha: blob.sha })
  }
  onProgress?.('A criar o commit…')
  const newTree = await gh(token, `/repos/${repo}/git/trees`, { method: 'POST', body: JSON.stringify({ tree }) })
  const commit = await gh(token, `/repos/${repo}/git/commits`, {
    method: 'POST',
    body: JSON.stringify({ message, tree: newTree.sha, parents: parentSha ? [parentSha] : [] }),
  })
  try {
    await gh(token, `/repos/${repo}/git/refs/heads/${encodeURIComponent(branch)}`, {
      method: 'PATCH',
      body: JSON.stringify({ sha: commit.sha, force: false }),
    })
  } catch {
    await gh(token, `/repos/${repo}/git/refs`, { method: 'POST', body: JSON.stringify({ ref: `refs/heads/${branch}`, sha: commit.sha }) })
  }
  return { sha: commit.sha as string, url: `https://github.com/${repo}/commit/${commit.sha}` }
}

const TEXT_EXT = /\.(html?|css|scss|js|jsx|ts|tsx|mjs|cjs|json|md|txt|svg|xml|yml|yaml|toml|env\.example|gitignore|vue|svelte|astro)$/i

export async function ghImport(token: string, repo: string, branch: string, onProgress?: (msg: string) => void): Promise<ProjectFile[]> {
  onProgress?.('A ler a árvore do repositório…')
  const ref = await gh(token, `/repos/${repo}/git/trees/${encodeURIComponent(branch)}?recursive=1`)
  const entries = (ref.tree as any[]).filter(
    (e) =>
      e.type === 'blob' &&
      e.size <= 500_000 &&
      (TEXT_EXT.test(e.path) || !e.path.includes('.')) &&
      !e.path.startsWith('node_modules/') &&
      !e.path.startsWith('dist/') &&
      !e.path.endsWith('package-lock.json'),
  )
  if (entries.length > 400) throw new Error(`O repositório tem ${entries.length} ficheiros de texto; o limite é 400.`)
  const out: ProjectFile[] = []
  let i = 0
  for (const e of entries) {
    i++
    onProgress?.(`A importar (${i}/${entries.length}) ${e.path}`)
    const blob = await gh(token, `/repos/${repo}/git/blobs/${e.sha}`)
    const bin = atob(String(blob.content).replace(/\n/g, ''))
    const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0))
    out.push({ path: e.path, content: new TextDecoder().decode(bytes) })
  }
  return out
}
