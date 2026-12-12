import { defineConfig, loadEnv, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import path from 'node:path'
import { handle } from './server/llm'
import * as chatgpt from './server/chatgpt'

// Serve /api/llm, /api/models e /api/chatgpt/* no `npm run dev` (na Vercel só existem /api/llm e /api/models)
function localApi(): Plugin {
  return {
    name: 'forja-local-api',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const url = req.url || ''
        if (!/^\/api\/(llm|models|chatgpt\/|auth\/|supabase)/.test(url)) return next()
        const chunks: Buffer[] = []
        for await (const c of req) chunks.push(c as Buffer)
        const headers = new Headers()
        for (const [k, v] of Object.entries(req.headers)) if (typeof v === 'string') headers.set(k, v)
        const request = new Request(`http://${req.headers.host || 'localhost'}${url}`, {
          method: req.method,
          headers,
          body: req.method === 'POST' ? Buffer.concat(chunks) : undefined,
        })
        const response = await handle(url.split('?')[0], request, chatgpt)
        res.statusCode = response.status
        response.headers.forEach((v, k) => {
          if (k !== 'set-cookie') res.setHeader(k, v)
        })
        const sc = response.headers.getSetCookie?.() || []
        if (sc.length) res.setHeader('set-cookie', sc)
        res.end(Buffer.from(await response.arrayBuffer()))
      })
    },
  }
}

export default defineConfig(({ mode }) => {
  // Disponibiliza as variáveis do .env (GITHUB_CLIENT_ID, …) às rotas /api no npm run dev
  Object.assign(process.env, { ...loadEnv(mode, process.cwd(), ''), ...process.env })
  return {
    plugins: [react(), tailwindcss(), localApi()],
    resolve: { alias: { '@': path.resolve(__dirname, 'src') } },
  }
})
