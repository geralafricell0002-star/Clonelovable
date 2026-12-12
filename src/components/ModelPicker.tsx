import { useMemo, useState } from 'react'
import type { AiProvider } from '@/lib/types'
import { SPEED_HINT, modelOptions } from '@/lib/providers'
import { cx } from '@/lib/util'

// Seletor de modelo: recomendados primeiro, depois todos os que a API do fornecedor devolveu.
export default function ModelPicker({
  provider,
  value,
  onChange,
  compact,
  withSearch,
}: {
  provider: AiProvider
  value: string
  onChange: (m: string) => void
  compact?: boolean
  withSearch?: boolean
}) {
  const [q, setQ] = useState('')
  const { recommended, others } = useMemo(() => modelOptions(provider), [provider])
  const f = (list: string[]) => (q ? list.filter((m) => m.toLowerCase().includes(q.toLowerCase())) : list)
  const rec = f(recommended)
  const rest = f(others)
  const known = recommended.includes(value) || others.includes(value)
  const empty = !recommended.length && !others.length

  return (
    <div className={cx(!compact && 'space-y-2')}>
      {withSearch && others.length > 8 && (
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={`Pesquisar entre ${recommended.length + others.length} modelos…`}
          className="h-8 w-full rounded-lg border border-line bg-panel px-3 text-xs outline-none focus:border-accent"
        />
      )}
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-label="Modelo"
        className={cx(
          'w-full rounded-lg border border-line bg-panel text-fg focus:border-accent focus:outline-none',
          compact ? 'h-7 min-w-0 px-1.5 text-xs' : 'h-10 px-3 text-sm',
        )}
      >
        {empty && <option value="">Carrega os modelos primeiro</option>}
        {!value && !empty && <option value="">Escolhe um modelo…</option>}
        {value && !known && <option value={value}>{value}</option>}
        {rec.length > 0 && (
          <optgroup label="Recomendados">
            {rec.map((m) => (
              <option key={`r-${m}`} value={m}>
                {m}
                {SPEED_HINT[m] ? ` · ${SPEED_HINT[m]}` : ''}
              </option>
            ))}
          </optgroup>
        )}
        {rest.length > 0 && (
          <optgroup label={`Todos os modelos disponíveis (${rest.length})`}>
            {rest.map((m) => (
              <option key={`o-${m}`} value={m}>
                {m}
                {SPEED_HINT[m] ? ` · ${SPEED_HINT[m]}` : ''}
              </option>
            ))}
          </optgroup>
        )}
      </select>
    </div>
  )
}
