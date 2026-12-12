import { handle } from '../../server/llm.js'

export function POST(request: Request) {
  return handle('/api/auth/status', request)
}
