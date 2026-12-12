import { openDB, type IDBPDatabase } from 'idb'
import type { Repo } from './repo'
import type { AgentRun, AiProvider, AppSettings, Project, ProjectFile, Version } from './types'
import { nowIso, uid } from './util'

const MAX_VERSIONS = 50

interface FileRow {
  key: string // projectId::path
  project_id: string
  path: string
  content: string
}

let dbPromise: Promise<IDBPDatabase> | null = null
function db() {
  if (!dbPromise)
    dbPromise = openDB('forja', 1, {
      upgrade(d) {
        d.createObjectStore('projects', { keyPath: 'id' })
        const f = d.createObjectStore('files', { keyPath: 'key' })
        f.createIndex('project_id', 'project_id')
        const v = d.createObjectStore('versions', { keyPath: 'id' })
        v.createIndex('project_id', 'project_id')
        const r = d.createObjectStore('runs', { keyPath: 'id' })
        r.createIndex('project_id', 'project_id')
        d.createObjectStore('providers', { keyPath: 'id' })
        d.createObjectStore('settings')
      },
    })
  return dbPromise
}

const fkey = (projectId: string, path: string) => `${projectId}::${path}`

export class LocalRepo implements Repo {
  mode = 'local' as const

  async listProjects() {
    const all = (await (await db()).getAll('projects')) as Project[]
    return all.sort((a, b) => b.updated_at.localeCompare(a.updated_at))
  }
  async getProject(id: string) {
    return ((await (await db()).get('projects', id)) as Project) ?? null
  }
  async createProject(p: Pick<Project, 'name' | 'template'>, files: ProjectFile[]) {
    const project: Project = { id: uid(), name: p.name, template: p.template, created_at: nowIso(), updated_at: nowIso() }
    const d = await db()
    const tx = d.transaction(['projects', 'files'], 'readwrite')
    await tx.objectStore('projects').put(project)
    for (const f of files)
      await tx.objectStore('files').put({ key: fkey(project.id, f.path), project_id: project.id, path: f.path, content: f.content })
    await tx.done
    return project
  }
  async updateProject(id: string, patch: Partial<Project>) {
    const d = await db()
    const cur = (await d.get('projects', id)) as Project | undefined
    if (!cur) return
    await d.put('projects', { ...cur, ...patch, id, updated_at: nowIso() })
  }
  async touchProject(id: string) {
    await this.updateProject(id, {})
  }
  async deleteProject(id: string) {
    const d = await db()
    const tx = d.transaction(['projects', 'files', 'versions', 'runs'], 'readwrite')
    await tx.objectStore('projects').delete(id)
    for (const store of ['files', 'versions', 'runs'] as const) {
      const keys = await tx.objectStore(store).index('project_id').getAllKeys(id)
      for (const k of keys) await tx.objectStore(store).delete(k)
    }
    await tx.done
  }

  async listFiles(projectId: string) {
    const rows = (await (await db()).getAllFromIndex('files', 'project_id', projectId)) as FileRow[]
    return rows.map((r) => ({ path: r.path, content: r.content })).sort((a, b) => a.path.localeCompare(b.path))
  }
  async putFile(projectId: string, path: string, content: string) {
    await (await db()).put('files', { key: fkey(projectId, path), project_id: projectId, path, content })
    await this.touchProject(projectId)
  }
  async deleteFile(projectId: string, path: string) {
    await (await db()).delete('files', fkey(projectId, path))
    await this.touchProject(projectId)
  }
  async replaceAllFiles(projectId: string, files: ProjectFile[]) {
    const d = await db()
    const tx = d.transaction('files', 'readwrite')
    const keys = await tx.store.index('project_id').getAllKeys(projectId)
    for (const k of keys) await tx.store.delete(k)
    for (const f of files) await tx.store.put({ key: fkey(projectId, f.path), project_id: projectId, path: f.path, content: f.content })
    await tx.done
    await this.touchProject(projectId)
  }

  async listVersions(projectId: string) {
    const all = (await (await db()).getAllFromIndex('versions', 'project_id', projectId)) as Version[]
    return all.sort((a, b) => b.number - a.number)
  }
  async createVersion(projectId: string, label: string, files: Record<string, string>) {
    const existing = await this.listVersions(projectId)
    const v: Version = {
      id: uid(),
      project_id: projectId,
      number: (existing[0]?.number ?? 0) + 1,
      label,
      files,
      created_at: nowIso(),
    }
    const d = await db()
    await d.put('versions', v)
    for (const old of existing.slice(MAX_VERSIONS - 1)) await d.delete('versions', old.id)
    return v
  }
  async deleteVersion(id: string) {
    await (await db()).delete('versions', id)
  }

  async listRuns(projectId: string) {
    const all = (await (await db()).getAllFromIndex('runs', 'project_id', projectId)) as AgentRun[]
    return all.sort((a, b) => a.created_at.localeCompare(b.created_at))
  }
  async saveRun(run: AgentRun) {
    await (await db()).put('runs', { ...run, updated_at: nowIso() })
  }

  async listProviders() {
    const all = (await (await db()).getAll('providers')) as AiProvider[]
    return all.sort((a, b) => a.created_at.localeCompare(b.created_at))
  }
  async saveProvider(p: AiProvider) {
    await (await db()).put('providers', p)
  }
  async deleteProvider(id: string) {
    await (await db()).delete('providers', id)
  }

  async getSettings() {
    return (((await (await db()).get('settings', 'app')) as AppSettings) ?? {}) as AppSettings
  }
  async saveSettings(patch: Partial<AppSettings>) {
    const next = { ...(await this.getSettings()), ...patch }
    await (await db()).put('settings', next, 'app')
    return next
  }
}
