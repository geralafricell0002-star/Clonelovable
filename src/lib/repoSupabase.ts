import type { Repo } from './repo'
import type { AgentRun, AiProvider, AppSettings, Project, ProjectFile, Version } from './types'
import { supabase } from './supabase'
import { nowIso } from './util'

const MAX_VERSIONS = 50

function sb() {
  if (!supabase) throw new Error('Supabase não configurado.')
  return supabase
}

function check<T>(res: { data: T; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message)
  return res.data
}

export class SupabaseRepo implements Repo {
  mode = 'supabase' as const

  async listProjects() {
    return check(await sb().from('projects').select('*').order('updated_at', { ascending: false })) as Project[]
  }
  async getProject(id: string) {
    return check(await sb().from('projects').select('*').eq('id', id).maybeSingle()) as Project | null
  }
  async createProject(p: Pick<Project, 'name' | 'template'>, files: ProjectFile[]) {
    const project = check(await sb().from('projects').insert({ name: p.name, template: p.template }).select().single()) as Project
    if (files.length)
      check(await sb().from('project_files').insert(files.map((f) => ({ project_id: project.id, path: f.path, content: f.content }))))
    return project
  }
  async updateProject(id: string, patch: Partial<Project>) {
    const { id: _ignore, created_at: _c, ...rest } = patch
    check(await sb().from('projects').update({ ...rest, updated_at: nowIso() }).eq('id', id))
  }
  async touchProject(id: string) {
    check(await sb().from('projects').update({ updated_at: nowIso() }).eq('id', id))
  }
  async deleteProject(id: string) {
    check(await sb().from('projects').delete().eq('id', id))
  }

  async listFiles(projectId: string) {
    const rows = check(await sb().from('project_files').select('path, content').eq('project_id', projectId).order('path')) as ProjectFile[]
    return rows
  }
  async putFile(projectId: string, path: string, content: string) {
    check(
      await sb()
        .from('project_files')
        .upsert({ project_id: projectId, path, content, updated_at: nowIso() }, { onConflict: 'project_id,path' }),
    )
    await this.touchProject(projectId)
  }
  async deleteFile(projectId: string, path: string) {
    check(await sb().from('project_files').delete().eq('project_id', projectId).eq('path', path))
    await this.touchProject(projectId)
  }
  async replaceAllFiles(projectId: string, files: ProjectFile[]) {
    check(await sb().from('project_files').delete().eq('project_id', projectId))
    if (files.length)
      check(await sb().from('project_files').insert(files.map((f) => ({ project_id: projectId, path: f.path, content: f.content }))))
    await this.touchProject(projectId)
  }

  async listVersions(projectId: string) {
    return check(await sb().from('project_versions').select('*').eq('project_id', projectId).order('number', { ascending: false })) as Version[]
  }
  async createVersion(projectId: string, label: string, files: Record<string, string>) {
    const existing = await this.listVersions(projectId)
    const v = check(
      await sb()
        .from('project_versions')
        .insert({ project_id: projectId, number: (existing[0]?.number ?? 0) + 1, label, files })
        .select()
        .single(),
    ) as Version
    const old = existing.slice(MAX_VERSIONS - 1).map((x) => x.id)
    if (old.length) check(await sb().from('project_versions').delete().in('id', old))
    return v
  }
  async deleteVersion(id: string) {
    check(await sb().from('project_versions').delete().eq('id', id))
  }

  async listRuns(projectId: string) {
    return check(await sb().from('agent_runs').select('*').eq('project_id', projectId).order('created_at')) as AgentRun[]
  }
  async saveRun(run: AgentRun) {
    check(await sb().from('agent_runs').upsert({ ...run, updated_at: nowIso() }))
  }

  async listProviders() {
    return check(await sb().from('ai_providers').select('*').order('created_at')) as AiProvider[]
  }
  async saveProvider(p: AiProvider) {
    check(await sb().from('ai_providers').upsert(p))
  }
  async deleteProvider(id: string) {
    check(await sb().from('ai_providers').delete().eq('id', id))
  }

  async getSettings() {
    const row = check(await sb().from('app_settings').select('data').eq('id', 'app').maybeSingle()) as { data: AppSettings } | null
    return row?.data ?? {}
  }
  async saveSettings(patch: Partial<AppSettings>) {
    const next = { ...(await this.getSettings()), ...patch }
    check(await sb().from('app_settings').upsert({ id: 'app', data: next }))
    return next
  }
}
