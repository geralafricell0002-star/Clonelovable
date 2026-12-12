import JSZip from 'jszip'
import type { ProjectFile } from './types'

export async function downloadZip(name: string, files: ProjectFile[]) {
  const zip = new JSZip()
  const folder = zip.folder(slug(name)) ?? zip
  for (const f of files) folder.file(f.path, f.content)
  const blob = await zip.generateAsync({ type: 'blob' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `${slug(name)}.zip`
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}

export const slug = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60) || 'projeto'
