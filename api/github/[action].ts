import { handle } from '../../server/llm.js'

export function POST(request: Request) {
  return handle(new URL(request.url).pathname, request)
}
