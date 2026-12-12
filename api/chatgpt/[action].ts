import { handle } from '../../server/llm.js'

// Na Vercel o login com ChatGPT não está disponível (só no npm run dev): responde com essa indicação.
export function GET(request: Request) {
  return handle(new URL(request.url).pathname, new Request(request.url, { method: 'POST', body: '{}' }))
}
export function POST(request: Request) {
  return handle(new URL(request.url).pathname, request)
}
