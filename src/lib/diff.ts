export type DiffLine = { type: 'same' | 'add' | 'del'; text: string }

// Diff por linhas (LCS). Para ficheiros muito grandes faz uma comparação simplificada.
export function lineDiff(a: string, b: string): DiffLine[] {
  const A = a.split('\n')
  const B = b.split('\n')
  if (A.length * B.length > 4_000_000) {
    return [...A.map((text) => ({ type: 'del' as const, text })), ...B.map((text) => ({ type: 'add' as const, text }))]
  }
  const n = A.length
  const m = B.length
  const dp: Uint32Array[] = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1))
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--) dp[i][j] = A[i] === B[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1])
  const out: DiffLine[] = []
  let i = 0
  let j = 0
  while (i < n && j < m) {
    if (A[i] === B[j]) {
      out.push({ type: 'same', text: A[i] })
      i++
      j++
    } else if (dp[i + 1][j] >= dp[i][j + 1]) out.push({ type: 'del', text: A[i++] })
    else out.push({ type: 'add', text: B[j++] })
  }
  while (i < n) out.push({ type: 'del', text: A[i++] })
  while (j < m) out.push({ type: 'add', text: B[j++] })
  return out
}

export interface FileChange {
  path: string
  status: 'added' | 'removed' | 'modified'
  added: number
  removed: number
}

export function compareSnapshots(before: Record<string, string>, after: Record<string, string>): FileChange[] {
  const paths = new Set([...Object.keys(before), ...Object.keys(after)])
  const out: FileChange[] = []
  for (const path of [...paths].sort()) {
    const a = before[path]
    const b = after[path]
    if (a === b) continue
    if (a === undefined) out.push({ path, status: 'added', added: b!.split('\n').length, removed: 0 })
    else if (b === undefined) out.push({ path, status: 'removed', added: 0, removed: a.split('\n').length })
    else {
      const d = lineDiff(a, b)
      out.push({ path, status: 'modified', added: d.filter((x) => x.type === 'add').length, removed: d.filter((x) => x.type === 'del').length })
    }
  }
  return out
}
