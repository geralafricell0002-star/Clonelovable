import { useMemo, useState } from 'react'
import { ChevronDown, ChevronRight, File, FileCode2, FileJson, FilePlus2, FileText, Folder, FolderOpen, FolderPlus, Palette, Pencil, Trash2 } from 'lucide-react'
import { cx } from '@/lib/util'

interface Node {
  name: string
  path: string
  children?: Node[]
}

function buildTree(paths: string[]): Node[] {
  const root: Node = { name: '', path: '', children: [] }
  for (const p of paths) {
    const parts = p.split('/')
    let cur = root
    parts.forEach((part, i) => {
      const path = parts.slice(0, i + 1).join('/')
      const isFile = i === parts.length - 1
      let next = cur.children!.find((c) => c.name === part && !!c.children === !isFile)
      if (!next) {
        next = isFile ? { name: part, path } : { name: part, path, children: [] }
        cur.children!.push(next)
      }
      cur = next
    })
  }
  const sort = (n: Node[]) => {
    n.sort((a, b) => (!!b.children === !!a.children ? a.name.localeCompare(b.name) : a.children ? -1 : 1))
    n.forEach((c) => c.children && sort(c.children))
  }
  sort(root.children!)
  return root.children!
}

function fileIcon(name: string) {
  if (/\.(tsx?|jsx?|mjs)$/.test(name)) return <FileCode2 className="size-4 text-sky-400" />
  if (/\.json$/.test(name)) return <FileJson className="size-4 text-amber-400" />
  if (/\.(css|scss)$/.test(name)) return <Palette className="size-4 text-pink-400" />
  if (/\.(md|txt)$/.test(name)) return <FileText className="size-4 text-muted" />
  if (/\.html?$/.test(name)) return <FileCode2 className="size-4 text-orange-400" />
  return <File className="size-4 text-muted" />
}

export default function FileTree({
  paths,
  active,
  dirty,
  onOpen,
  onCreate,
  onRename,
  onDelete,
}: {
  paths: string[]
  active: string | null
  dirty: Set<string>
  onOpen: (p: string) => void
  onCreate: (p: string) => void
  onRename: (from: string, to: string) => void
  onDelete: (p: string) => void
}) {
  const tree = useMemo(() => buildTree(paths), [paths])
  const [closed, setClosed] = useState<Set<string>>(new Set())

  const ask = (msg: string, def = '') => {
    const v = prompt(msg, def)
    return v ? v.trim().replace(/^\/+/, '') : null
  }

  const render = (nodes: Node[], depth: number) =>
    nodes.map((n) => {
      if (n.children) {
        const isClosed = closed.has(n.path)
        return (
          <div key={`d:${n.path}`}>
            <div
              className="group flex h-7 cursor-pointer items-center gap-1 rounded-md pr-1 text-[13px] text-muted hover:bg-panel-2 hover:text-fg"
              style={{ paddingLeft: depth * 12 + 4 }}
              onClick={() =>
                setClosed((s) => {
                  const nx = new Set(s)
                  if (nx.has(n.path)) nx.delete(n.path)
                  else nx.add(n.path)
                  return nx
                })
              }
            >
              {isClosed ? <ChevronRight className="size-3.5" /> : <ChevronDown className="size-3.5" />}
              {isClosed ? <Folder className="size-4" /> : <FolderOpen className="size-4" />}
              <span className="flex-1 truncate">{n.name}</span>
              <button
                className="hidden rounded p-0.5 hover:bg-line group-hover:block"
                title="Novo ficheiro nesta pasta"
                onClick={(e) => {
                  e.stopPropagation()
                  const name = ask('Nome do novo ficheiro:')
                  if (name) onCreate(`${n.path}/${name}`)
                }}
              >
                <FilePlus2 className="size-3.5" />
              </button>
            </div>
            {!isClosed && render(n.children, depth + 1)}
          </div>
        )
      }
      return (
        <div
          key={`f:${n.path}`}
          className={cx(
            'group flex h-7 cursor-pointer items-center gap-1.5 rounded-md pr-1 text-[13px]',
            active === n.path ? 'bg-accent-soft text-fg' : 'text-muted hover:bg-panel-2 hover:text-fg',
          )}
          style={{ paddingLeft: depth * 12 + 20 }}
          onClick={() => onOpen(n.path)}
          title={n.path}
        >
          {fileIcon(n.name)}
          <span className="flex-1 truncate">{n.name}</span>
          {dirty.has(n.path) && <span className="size-1.5 rounded-full bg-accent" />}
          <span className="hidden gap-0.5 group-hover:flex">
            <button
              className="rounded p-0.5 hover:bg-line"
              title="Renomear"
              onClick={(e) => {
                e.stopPropagation()
                const to = ask('Novo caminho:', n.path)
                if (to && to !== n.path) onRename(n.path, to)
              }}
            >
              <Pencil className="size-3" />
            </button>
            <button
              className="rounded p-0.5 hover:bg-line hover:text-danger"
              title="Apagar"
              onClick={(e) => {
                e.stopPropagation()
                if (confirm(`Apagar ${n.path}?`)) onDelete(n.path)
              }}
            >
              <Trash2 className="size-3" />
            </button>
          </span>
        </div>
      )
    })

  return (
    <div className="flex h-full flex-col">
      <div className="flex h-9 items-center justify-between border-b border-line px-2">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-muted">Ficheiros</span>
        <div className="flex">
          <button
            className="rounded p-1 text-muted hover:bg-panel-2 hover:text-fg"
            title="Novo ficheiro"
            onClick={() => {
              const p = ask('Caminho do novo ficheiro (ex.: src/components/Header.tsx):')
              if (p) onCreate(p)
            }}
          >
            <FilePlus2 className="size-4" />
          </button>
          <button
            className="rounded p-1 text-muted hover:bg-panel-2 hover:text-fg"
            title="Nova pasta"
            onClick={() => {
              const p = ask('Nome da pasta (ex.: src/pages):')
              if (p) onCreate(`${p.replace(/\/+$/, '')}/index.ts`)
            }}
          >
            <FolderPlus className="size-4" />
          </button>
        </div>
      </div>
      <div className="flex-1 overflow-auto p-1">{render(tree, 0)}</div>
    </div>
  )
}
