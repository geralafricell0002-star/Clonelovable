import { useMemo } from 'react'
import CodeMirror from '@uiw/react-codemirror'
import { javascript } from '@codemirror/lang-javascript'
import { css } from '@codemirror/lang-css'
import { html } from '@codemirror/lang-html'
import { json } from '@codemirror/lang-json'
import { markdown } from '@codemirror/lang-markdown'
import { vscodeDark, vscodeLight } from '@uiw/codemirror-theme-vscode'
import { X } from 'lucide-react'
import { getTheme } from '@/lib/theme'
import { cx } from '@/lib/util'

function langFor(path: string) {
  if (/\.tsx$/.test(path)) return [javascript({ jsx: true, typescript: true })]
  if (/\.ts$/.test(path)) return [javascript({ typescript: true })]
  if (/\.(jsx|js|mjs|cjs)$/.test(path)) return [javascript({ jsx: true })]
  if (/\.(css|scss)$/.test(path)) return [css()]
  if (/\.html?$/.test(path)) return [html()]
  if (/\.json$/.test(path)) return [json()]
  if (/\.md$/.test(path)) return [markdown()]
  return []
}

export default function CodePane({
  tabs,
  active,
  dirty,
  value,
  onSelect,
  onClose,
  onChange,
  readOnly,
}: {
  tabs: string[]
  active: string | null
  dirty: Set<string>
  value: string
  onSelect: (p: string) => void
  onClose: (p: string) => void
  onChange: (v: string) => void
  readOnly?: boolean
}) {
  const extensions = useMemo(() => (active ? langFor(active) : []), [active])
  const theme = getTheme() === 'dark' ? vscodeDark : vscodeLight
  return (
    <div className="flex h-full min-w-0 flex-col">
      <div className="flex h-9 shrink-0 items-end overflow-x-auto border-b border-line">
        {tabs.map((t) => (
          <div
            key={t}
            onClick={() => onSelect(t)}
            className={cx(
              'group flex h-9 cursor-pointer items-center gap-2 border-r border-line px-3 text-xs',
              t === active ? 'bg-panel text-fg' : 'text-muted hover:text-fg',
            )}
            title={t}
          >
            <span className="max-w-40 truncate">{t.split('/').pop()}</span>
            {dirty.has(t) ? (
              <span className="size-1.5 rounded-full bg-accent group-hover:hidden" />
            ) : null}
            <button
              onClick={(e) => {
                e.stopPropagation()
                onClose(t)
              }}
              className={cx('rounded p-0.5 hover:bg-panel-2', dirty.has(t) ? 'hidden group-hover:block' : 'opacity-0 group-hover:opacity-100')}
              aria-label={`Fechar ${t}`}
            >
              <X className="size-3" />
            </button>
          </div>
        ))}
      </div>
      <div className="min-h-0 flex-1">
        {active ? (
          <CodeMirror
            key={active}
            value={value}
            height="100%"
            theme={theme}
            extensions={extensions}
            readOnly={readOnly}
            onChange={onChange}
            basicSetup={{ foldGutter: true, highlightActiveLine: true, tabSize: 2 }}
            className="h-full"
          />
        ) : (
          <div className="flex h-full items-center justify-center text-sm text-muted">Abre um ficheiro na árvore à esquerda.</div>
        )}
      </div>
    </div>
  )
}
