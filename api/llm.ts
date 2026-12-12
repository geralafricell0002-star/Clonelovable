import { handle } from '../server/llm.js'

export const config = { maxDuration: 300 }

export function POST(request: Request) {
  return handle('/api/llm', request)
}
