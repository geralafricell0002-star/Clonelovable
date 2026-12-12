import { repo } from './repo'
import { ghImport } from './github'
import type { Project, Template } from './types'
import { nowIso } from './util'

// Abre um repositório GitHub existente no editor: reaproveita o projeto se já estiver ligado.
export async function openGithubRepo(
  token: string,
  fullName: string,
  branch: string,
  onProgress?: (m: string) => void,
): Promise<{ project: Project; existed: boolean; skipped: number }> {
  const existing = (await repo.listProjects()).find((p) => p.github_repo === fullName && (p.github_branch || 'main') === branch)
  if (existing) return { project: existing, existed: true, skipped: 0 }
  const { files, sha, skipped } = await ghImport(token, fullName, branch, onProgress)
  const hasPkg = files.some((f) => f.path === 'package.json')
  const template: Template = hasPkg ? 'vite-react-ts' : 'static'
  const project = await repo.createProject({ name: fullName.split('/')[1], template }, files)
  const patch = { github_repo: fullName, github_branch: branch, github_sha: sha, github_synced_at: nowIso() }
  await repo.updateProject(project.id, patch)
  return { project: { ...project, ...patch }, existed: false, skipped }
}

// Substitui os ficheiros do projeto pela versão atual do GitHub (guarda uma versão antes)
export async function pullFromGithub(token: string, project: Project, current: Record<string, string>, onProgress?: (m: string) => void) {
  if (!project.github_repo) throw new Error('Este projeto não está ligado a um repositório.')
  const branch = project.github_branch || 'main'
  const { files, sha } = await ghImport(token, project.github_repo, branch, onProgress)
  await repo.createVersion(project.id, `Antes de puxar do GitHub (${branch})`, current)
  await repo.replaceAllFiles(project.id, files)
  const patch = { github_sha: sha, github_synced_at: nowIso() }
  await repo.updateProject(project.id, patch)
  return { files, patch }
}
