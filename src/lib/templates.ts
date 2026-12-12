import type { ProjectFile, Template } from './types'

const reactIndexHtml = (title: string) => `<!doctype html>
<html lang="pt">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${title}</title>
    <!-- Tailwind CSS (CDN) para prototipagem rápida -->
    <script src="https://cdn.jsdelivr.net/npm/@tailwindcss/browser@4"></script>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>
`

const reactPackage = `{
  "name": "app-forja",
  "private": true,
  "version": "0.0.0",
  "type": "module",
  "scripts": {
    "dev": "vite",
    "build": "vite build",
    "preview": "vite preview"
  },
  "dependencies": {
    "react": "^18.3.1",
    "react-dom": "^18.3.1"
  },
  "devDependencies": {
    "@types/react": "^18.3.3",
    "@types/react-dom": "^18.3.0",
    "@vitejs/plugin-react": "^4.3.4",
    "typescript": "^5.5.4",
    "vite": "4.2.0",
    "esbuild-wasm": "^0.17.12"
  }
}
`

const reactApp = `export default function App() {
  return (
    <main className="min-h-screen bg-slate-50 text-slate-900 flex items-center justify-center p-8">
      <div className="max-w-2xl text-center">
        <p className="text-xs font-semibold tracking-[0.3em] text-orange-600 uppercase">Feito com Forja</p>
        <h1 className="mt-4 text-5xl md:text-6xl font-bold tracking-tight">A tua próxima ideia começa aqui.</h1>
        <p className="mt-6 text-lg text-slate-600">
          Pede ao agente para transformar esta página no teu próximo projeto.
        </p>
        <a
          href="#"
          className="mt-8 inline-flex items-center gap-2 rounded-lg bg-orange-600 px-5 py-3 font-medium text-white hover:bg-orange-700"
        >
          Vamos começar →
        </a>
      </div>
    </main>
  )
}
`

const reactMain = `import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import './index.css'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
`

const reactCss = `:root {
  font-family: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
  -webkit-font-smoothing: antialiased;
}

body {
  margin: 0;
}
`

const viteConfig = `import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
})
`

const tsconfig = `{
  "compilerOptions": {
    "target": "ES2020",
    "lib": ["ES2020", "DOM", "DOM.Iterable"],
    "module": "ESNext",
    "moduleResolution": "bundler",
    "jsx": "react-jsx",
    "strict": true,
    "skipLibCheck": true,
    "noEmit": true,
    "isolatedModules": true
  },
  "include": ["src"]
}
`

const agentsMd = `# Guia do projeto (lido pelo agente)

- Stack: React 18 + TypeScript + Vite. Estilos com classes Tailwind (carregado por CDN no index.html) e CSS em src/index.css.
- Ponto de entrada: src/main.tsx. Componente principal: src/App.tsx. Cria componentes em src/components/.
- Não adiciones dependências novas sem as declarar também no package.json.
- Escreve sempre ficheiros completos. Mantém acessibilidade, semântica e layouts responsivos.
- Textos da interface em português, salvo pedido em contrário.
`

const staticHtml = (title: string) => `<!doctype html>
<html lang="pt">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${title}</title>
    <link rel="stylesheet" href="style.css" />
  </head>
  <body>
    <main class="hero">
      <p class="eyebrow">Feito com Forja</p>
      <h1>A tua próxima ideia começa aqui.</h1>
      <p>Pede ao agente para transformar esta página no teu próximo projeto.</p>
      <button id="cta">Vamos começar →</button>
    </main>
    <script src="script.js"></script>
  </body>
</html>
`

const staticCss = `* { box-sizing: border-box; }
body { margin: 0; font-family: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif; background: #f8fafc; color: #0f172a; }
.hero { min-height: 100vh; display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; padding: 2rem; }
.eyebrow { font-size: .75rem; letter-spacing: .3em; text-transform: uppercase; color: #ea580c; font-weight: 600; }
h1 { font-size: clamp(2.2rem, 6vw, 4rem); margin: .5rem 0 1rem; max-width: 18ch; }
p { color: #475569; font-size: 1.1rem; }
button { margin-top: 1.5rem; background: #ea580c; color: #fff; border: 0; border-radius: .5rem; padding: .8rem 1.3rem; font-size: 1rem; cursor: pointer; }
button:hover { background: #c2410c; }
`

const staticJs = `document.getElementById('cta')?.addEventListener('click', () => {
  alert('Olá! Pede ao agente para construir o resto.')
})
`

export function templateFiles(template: Template, title = 'Meu novo app'): ProjectFile[] {
  if (template === 'static')
    return [
      { path: 'index.html', content: staticHtml(title) },
      { path: 'style.css', content: staticCss },
      { path: 'script.js', content: staticJs },
    ]
  return [
    { path: 'AGENTS.md', content: agentsMd },
    { path: 'index.html', content: reactIndexHtml(title) },
    { path: 'package.json', content: reactPackage },
    { path: 'vite.config.ts', content: viteConfig },
    { path: 'tsconfig.json', content: tsconfig },
    { path: 'src/main.tsx', content: reactMain },
    { path: 'src/App.tsx', content: reactApp },
    { path: 'src/index.css', content: reactCss },
    { path: '.gitignore', content: 'node_modules\ndist\n' },
  ]
}

export const TEMPLATE_LABEL: Record<Template, string> = {
  'vite-react-ts': 'React + Vite',
  static: 'HTML/CSS/JS',
}

export function projectNameFromIdea(idea: string) {
  const words = idea.replace(/\s+/g, ' ').trim().split(' ').slice(0, 5).join(' ')
  const name = words.length > 48 ? words.slice(0, 48) + '…' : words
  return name ? name.charAt(0).toUpperCase() + name.slice(1) : 'Novo projeto'
}
