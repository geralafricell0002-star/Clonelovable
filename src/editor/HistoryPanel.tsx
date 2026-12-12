import { useEffect, useMemo, useState } from 'react'
import { Eye, History, RotateCcw, Save, X } from 'lucide-react'
import type { Version } from '@/lib/types'
import { compareSnapshots, lineDiff } from '@/lib/diff'
import { formatDate, cx } from '@/lib/util'
import { Button, Modal, Spinner } from '@/components/ui'

export default function HistoryPanel({
  versions,
  current,
  onClose,
  onSave,
  onRestore,
  onPreview,
}: {
  versions: Version[] | null
  current: Record<string, string>
  onClose: () => void
  onSave: () => void
  onRestore: (v: Version) => void
  onPreview: (v: Version) => void
}) {
  const [diffOf, setDiffOf] = useState<Version | null>(null)
  return (
    <div className="flex h-full w-80 shrink-0 flex-col border-l border-line bg-panel">
      <div className="flex h-10 items-center gap-2 border-b border-line px-3">
        <History className="size-4 text-muted" />
        <span className="text-sm font-medium">Histórico</span>
        <span className="text-xs text-muted">({versions?.length ?? 0}/50)</span>
        <button onClick={onClose} className="ml-auto rounded p-1 text-muted hover:bg-panel-2" aria-label="Fechar histórico">
          <X className="size-4" />
        </button>
      </div>
      <div className="border-b border-line p-3">
        <Button size="sm" className="w-full" onClick={onSave}>
          <Save className="size-3.5" /> Guardar versão agora
        </Button>
      </div>
      <div className="flex-1 overflow-auto p-2">
        {versions === null ? (
          <Spinner className="m-4" />
        ) : versions.length === 0 ? (
          <p className="p-4 text-center text-sm text-muted">Ainda não há versões. São criadas automaticamente a cada pedido no modo Construir.</p>
        ) : (
          versions.map((v) => (
            <div key={v.id} className="mb-2 rounded-xl border border-line p-3">
              <div className="flex items-center gap-2">
                <span className="rounded-md bg-panel-2 px-1.5 py-0.5 text-[11px] font-semibold">v{v.number}</span>
                <span className="text-[11px] text-muted">{formatDate(v.created_at)}</span>
              </div>
              <p className="mt-1 line-clamp-2 text-xs" title={v.label}>
                {v.label}
              </p>
              <div className="mt-2 flex gap-1">
                <Button size="sm" variant="ghost" onClick={() => setDiffOf(v)}>
                  Diferenças
                </Button>
                <Button size="sm" variant="ghost" onClick={() => onPreview(v)} title="Pré-visualizar esta versão">
                  <Eye className="size-3.5" />
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => confirm(`Restaurar a versão v${v.number}? A versão atual é guardada antes.`) && onRestore(v)}
                  title="Restaurar"
                >
                  <RotateCcw className="size-3.5" />
                </Button>
              </div>
            </div>
          ))
        )}
      </div>
      {diffOf && <DiffModal version={diffOf} current={current} onClose={() => setDiffOf(null)} />}
    </div>
  )
}

function DiffModal({ version, current, onClose }: { version: Version; current: Record<string, string>; onClose: () => void }) {
  const changes = useMemo(() => compareSnapshots(version.files, current), [version, current])
  const [sel, setSel] = useState<string | null>(changes[0]?.path ?? null)
  useEffect(() => setSel(changes[0]?.path ?? null), [changes])
  const lines = useMemo(() => (sel ? lineDiff(version.files[sel] ?? '', current[sel] ?? '') : []), [sel, version, current])
  return (
    <Modal open onClose={onClose} title={`Diferenças: v${version.number} → atual`} wide>
      {changes.length === 0 ? (
        <p className="text-sm text-muted">Sem diferenças em relação à versão atual.</p>
      ) : (
        <div className="flex h-[60vh] gap-3">
          <div className="w-56 shrink-0 overflow-auto">
            {changes.map((c) => (
              <button
                key={c.path}
                onClick={() => setSel(c.path)}
                className={cx('flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs', sel === c.path ? 'bg-panel-2' : 'hover:bg-panel-2')}
              >
                <span className={cx('w-3 font-bold', c.status === 'added' ? 'text-ok' : c.status === 'removed' ? 'text-danger' : 'text-accent')}>
                  {c.status === 'added' ? 'A' : c.status === 'removed' ? 'D' : 'M'}
                </span>
                <span className="flex-1 truncate">{c.path}</span>
                <span className="text-ok">+{c.added}</span>
                <span className="text-danger">-{c.removed}</span>
              </button>
            ))}
          </div>
          <pre className="flex-1 overflow-auto rounded-lg bg-panel-2 p-2 font-mono text-[12px] leading-5">
            {lines.map((l, i) => (
              <div key={i} className={cx(l.type === 'add' && 'bg-ok/15 text-ok', l.type === 'del' && 'bg-danger/15 text-danger')}>
                {l.type === 'add' ? '+ ' : l.type === 'del' ? '- ' : '  '}
                {l.text}
              </div>
            ))}
          </pre>
        </div>
      )}
    </Modal>
  )
}
