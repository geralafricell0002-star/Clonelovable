import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { SandpackPreview, SandpackProvider, useSandpack } from '@codesandbox/sandpack-react'
import { Maximize2, Minimize2, Monitor, RotateCw, Smartphone, Tablet, TriangleAlert } from 'lucide-react'
import type { Template } from '@/lib/types'
import { getTheme } from '@/lib/theme'
import { cx } from '@/lib/util'
import { IconButton } from '@/components/ui'

type Device = 'desktop' | 'tablet' | 'mobile'
const WIDTH: Record<Device, string> = { desktop: '100%', tablet: '768px', mobile: '375px' }

const toSandpack = (files: Record<string, string>) => {
  const out: Record<string, string> = {}
  for (const [p, c] of Object.entries(files)) out[`/${p}`] = c
  return out
}

// Mantém os ficheiros do Sandpack sincronizados sem reiniciar o bundler
function FileSync({ files }: { files: Record<string, string> }) {
  const { sandpack } = useSandpack()
  const prev = useRef<Record<string, string>>(files)
  useEffect(() => {
    const before = prev.current
    for (const [p, c] of Object.entries(files)) if (before[p] !== c) sandpack.updateFile(`/${p}`, c)
    for (const p of Object.keys(before)) if (!(p in files)) sandpack.deleteFile(`/${p}`)
    prev.current = files
  }, [files, sandpack])
  return null
}

function ErrorBanner() {
  const { sandpack } = useSandpack()
  if (!sandpack.error) return null
  return (
    <div className="absolute inset-x-3 bottom-3 z-10 flex max-h-40 items-start gap-2 overflow-auto rounded-xl border border-danger/40 bg-panel p-3 text-xs text-danger shadow-lg">
      <TriangleAlert className="mt-0.5 size-4 shrink-0" />
      <pre className="whitespace-pre-wrap font-mono">{sandpack.error.message}</pre>
    </div>
  )
}

function RefreshButton() {
  const { dispatch, listen } = useSandpack()
  void listen
  return (
    <IconButton label="Recarregar a prévia" onClick={() => dispatch({ type: 'refresh' })}>
      <RotateCw className="size-4" />
    </IconButton>
  )
}

// Prévia de projetos estáticos sem depender de serviços externos: junta CSS/JS no HTML
function StaticPreview({ files, reloadKey }: { files: Record<string, string>; reloadKey: number }) {
  const html = useMemo(() => {
    let doc = files['index.html'] ?? '<p style="font-family:sans-serif;padding:2rem">Falta o ficheiro index.html.</p>'
    doc = doc.replace(/<link[^>]+href=["']\.?\/?([^"':]+\.css)["'][^>]*>/gi, (m, p) => (p in files ? `<style>\n${files[p]}\n</style>` : m))
    doc = doc.replace(/<script([^>]*)src=["']\.?\/?([^"':]+\.js)["']([^>]*)><\/script>/gi, (m, a, p, b) =>
      p in files ? `<script${a}${b}>\n${files[p].replace(/<\/script>/gi, '<\\/script>')}\n</script>` : m,
    )
    return doc
  }, [files])
  return <iframe key={reloadKey} title="Prévia" srcDoc={html} sandbox="allow-scripts allow-forms allow-modals allow-popups" className="h-full w-full border-0 bg-white" />
}

export default function Preview({ files, template, version }: { files: Record<string, string>; template: Template; version: number }) {
  const [device, setDevice] = useState<Device>('desktop')
  const [full, setFull] = useState(false)
  // O provider só é recriado quando muda o template ou se pede um reinício total
  const initial = useMemo(() => toSandpack(files), [template, version]) // eslint-disable-line react-hooks/exhaustive-deps
  const [reloadKey, setReloadKey] = useState(0)

  if (template === 'static')
    return (
      <div className={cx('flex h-full flex-col bg-panel-2', full && 'fixed inset-0 z-50')}>
        <Toolbar device={device} setDevice={setDevice} full={full} setFull={setFull} refresh={<IconButton label="Recarregar a prévia" onClick={() => setReloadKey((k) => k + 1)}><RotateCw className="size-4" /></IconButton>} />
        <div className="relative flex min-h-0 flex-1 justify-center overflow-auto">
          <div className={cx('h-full transition-all', device !== 'desktop' && 'my-3 overflow-hidden rounded-xl border border-line shadow-xl')} style={{ width: WIDTH[device], maxWidth: '100%' }}>
            <StaticPreview files={files} reloadKey={reloadKey} />
          </div>
        </div>
      </div>
    )

  return (
    <div className={cx('flex h-full flex-col bg-panel-2', full && 'fixed inset-0 z-50')}>
      <SandpackProvider
        key={`${template}:${version}`}
        className="forja-sp"
        template="vite-react-ts"
        files={initial}
        theme={getTheme() === 'dark' ? 'dark' : 'light'}
        options={{ recompileMode: 'delayed', recompileDelay: 400, initMode: 'immediate' }}
      >
        <FileSync files={files} />
        <Toolbar device={device} setDevice={setDevice} full={full} setFull={setFull} refresh={<RefreshButton />} />
        <div className="relative flex min-h-0 flex-1 justify-center overflow-auto p-0">
          <div className={cx('h-full transition-all', device !== 'desktop' && 'my-3 overflow-hidden rounded-xl border border-line shadow-xl')} style={{ width: WIDTH[device], maxWidth: '100%' }}>
            <SandpackPreview
              showNavigator
              showRefreshButton={false}
              showOpenInCodeSandbox={false}
              showSandpackErrorOverlay={false}
              style={{ height: '100%' }}
            />
          </div>
          <ErrorBanner />
        </div>
      </SandpackProvider>
    </div>
  )
}

function Toolbar({
  device,
  setDevice,
  full,
  setFull,
  refresh,
}: {
  device: Device
  setDevice: (d: Device) => void
  full: boolean
  setFull: (f: (x: boolean) => boolean) => void
  refresh: ReactNode
}) {
  return (
    <div className="flex h-10 shrink-0 items-center gap-1 border-b border-line bg-panel px-2">
      <IconButton label="Desktop" active={device === 'desktop'} onClick={() => setDevice('desktop')}>
        <Monitor className="size-4" />
      </IconButton>
      <IconButton label="Tablet" active={device === 'tablet'} onClick={() => setDevice('tablet')}>
        <Tablet className="size-4" />
      </IconButton>
      <IconButton label="Telemóvel" active={device === 'mobile'} onClick={() => setDevice('mobile')}>
        <Smartphone className="size-4" />
      </IconButton>
      <span className="ml-2 text-xs text-muted">{device === 'desktop' ? 'Largura total' : WIDTH[device]}</span>
      <div className="ml-auto flex items-center gap-1">
        {refresh}
        <IconButton label={full ? 'Sair do ecrã inteiro' : 'Ecrã inteiro'} onClick={() => setFull((f) => !f)}>
          {full ? <Minimize2 className="size-4" /> : <Maximize2 className="size-4" />}
        </IconButton>
      </div>
    </div>
  )
}
