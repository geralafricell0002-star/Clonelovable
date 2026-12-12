import { defineConfig, type Plugin } from 'vite'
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
        if (!url.startsWith('/api/llm') && !url.startsWith('/api/models') && !url.startsWith('/api/chatgpt/')) return next()
        const chunks: Buffer[] = []
        for await (const c of req) chunks.push(c as Buffer)
        const request = new Request(`http://localhost${url}`, {
          method: req.method,
          headers: { 'content-type': 'application/json' },
          body: req.method === 'POST' ? Buffer.concat(chunks) : undefined,
        })
        const response = await handle(url.split('?')[0], request, chatgpt)
        res.statusCode = response.status
        res.setHeader('content-type', 'application/json')
        res.end(await response.text())
      })
    },
  }
}

export default defineConfig({
  plugins: [react(), tailwindcss(), localApi()],
  resolve: { alias: { '@': path.resolve(__dirname, 'src') } },
})
