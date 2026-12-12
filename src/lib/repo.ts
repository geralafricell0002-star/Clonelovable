import type { AgentRun, AiProvider, AppSettings, Project, ProjectFile, Version } from './types'
import { isSupabaseConfigured } from './supabase'
import { LocalRepo } from './repoLocal'
import { SupabaseRepo } from './repoSupabase'

// Interface única de dados. Há duas implementações: local (IndexedDB) e Supabase.
export interface Repo {
  mode: 'local' | 'supabase'

  listProjects(): Promise<Project[]>
  getProject(id: string): Promise<Project | null>
  createProject(p: Pick<Project, 'name' | 'template'>, files: ProjectFile[]): Promise<Project>
  updateProject(id: string, patch: Partial<Project>): Promise<void>
  deleteProject(id: string): Promise<void>
  touchProject(id: string): Promise<void>

  listFiles(projectId: string): Promise<ProjectFile[]>
  putFile(projectId: string, path: string, content: string): Promise<void>
  deleteFile(projectId: string, path: string): Promise<void>
  replaceAllFiles(projectId: string, files: ProjectFile[]): Promise<void>

  listVersions(projectId: string): Promise<Version[]>
  createVersion(projectId: string, label: string, files: Record<string, string>): Promise<Version>
  deleteVersion(id: string): Promise<void>

  listRuns(projectId: string): Promise<AgentRun[]>
  saveRun(run: AgentRun): Promise<void>

  listProviders(): Promise<AiProvider[]>
  saveProvider(p: AiProvider): Promise<void>
  deleteProvider(id: string): Promise<void>

  getSettings(): Promise<AppSettings>
  saveSettings(patch: Partial<AppSettings>): Promise<AppSettings>
}

export const MAX_VERSIONS = 50

export const repo: Repo = isSupabaseConfigured ? new SupabaseRepo() : new LocalRepo()

export { uid, nowIso } from './util'
