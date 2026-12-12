import { handle } from '../../../server/llm.js'

// /api/auth/{github|supabase}/{login|callback} (GET) e /api/auth/supabase/refresh (POST)
export function GET(request: Request) {
  return handle(new URL(request.url).pathname, request)
}
export function POST(request: Request) {
  return handle(new URL(request.url).pathname, request)
}
