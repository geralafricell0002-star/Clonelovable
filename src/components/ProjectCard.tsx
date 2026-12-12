import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { ArrowUpRight, Code2, FileCode2 } from 'lucide-react'
import type { Project } from '@/lib/types'
import { TEMPLATE_LABEL } from '@/lib/templates'

function hue(s: string) {
  let h = 0
  for (const c of s) h = (h * 31 + c.charCodeAt(0)) % 360
  return h
}

export default function ProjectCard({ project, subtitle, menu }: { project: Project; subtitle?: string; menu?: ReactNode }) {
  const h = hue(project.id)
  return (
    <div className="group relative overflow-hidden rounded-2xl border border-line bg-panel transition hover:-translate-y-0.5 hover:shadow-lg">
      <Link to={`/projeto/${project.id}`} className="block">
        <div
          className="flex h-32 items-center justify-center"
          style={{ background: `linear-gradient(135deg, hsl(${h} 70% 55% / .35), hsl(${(h + 60) % 360} 70% 40% / .25))` }}
        >
          {project.template === 'static' ? <FileCode2 className="size-10 text-fg/60" /> : <Code2 className="size-10 text-fg/60" />}
        </div>
        <div className="flex items-start justify-between gap-2 px-4 py-3">
          <div className="min-w-0">
            <p className="truncate font-medium">{project.name}</p>
            <p className="mt-0.5 text-xs text-muted">
              {TEMPLATE_LABEL[project.template]} · {subtitle}
            </p>
          </div>
          <ArrowUpRight className="mt-0.5 size-4 shrink-0 text-muted group-hover:text-fg" />
        </div>
      </Link>
      {menu && <div className="absolute right-2 top-2">{menu}</div>}
    </div>
  )
}
