import type { AiProvider, ChatMessage, ProviderKind, ToolCall } from './types'

export interface ProviderPreset {
  id: string
  name: string
  kind: ProviderKind
  base_url: string
  needsKey: boolean
  keyUrl?: string
  suggestedModel?: string
  note?: string
}

export const PROVIDER_PRESETS: ProviderPreset[] = [
  { id: 'chatgpt', name: 'ChatGPT (a tua conta Plus/Pro)', kind: 'chatgpt', base_url: 'https://api.openai.com/v1', needsKey: false, note: 'Usa o teu plano ChatGPT através do login oficial. Só funciona com o Forja a correr no teu PC (npm run dev).' },
  { id: 'groq', name: 'Groq', kind: 'openai_compat', base_url: 'https://api.groq.com/openai/v1', needsKey: true, keyUrl: 'https://console.groq.com/keys', suggestedModel: 'openai/gpt-oss-120b', note: 'Gratuito com limites. Muito rápido.' },
  { id: 'gemini', name: 'Google Gemini', kind: 'openai_compat', base_url: 'https://generativelanguage.googleapis.com/v1beta/openai', needsKey: true, keyUrl: 'https://aistudio.google.com/apikey', suggestedModel: 'gemini-2.5-flash', note: 'Nível gratuito generoso. Bom com ferramentas.' },
  { id: 'openrouter', name: 'OpenRouter', kind: 'openai_compat', base_url: 'https://openrouter.ai/api/v1', needsKey: true, keyUrl: 'https://openrouter.ai/keys', note: 'Usa modelos com o sufixo :free para não pagar.' },
  { id: 'cerebras', name: 'Cerebras', kind: 'openai_compat', base_url: 'https://api.cerebras.ai/v1', needsKey: true, keyUrl: 'https://cloud.cerebras.ai', note: 'Gratuito com limites. Muito rápido.' },
  { id: 'sambanova', name: 'SambaNova', kind: 'openai_compat', base_url: 'https://api.sambanova.ai/v1', needsKey: true, keyUrl: 'https://cloud.sambanova.ai/apis' },
  { id: 'nvidia', name: 'NVIDIA NIM', kind: 'openai_compat', base_url: 'https://integrate.api.nvidia.com/v1', needsKey: true, keyUrl: 'https://build.nvidia.com' },
  { id: 'mistral', name: 'Mistral', kind: 'openai_compat', base_url: 'https://api.mistral.ai/v1', needsKey: true, keyUrl: 'https://console.mistral.ai/api-keys' },
  { id: 'cohere', name: 'Cohere', kind: 'openai_compat', base_url: 'https://api.cohere.ai/compatibility/v1', needsKey: true, keyUrl: 'https://dashboard.cohere.com/api-keys' },
  { id: 'cloudflare', name: 'Cloudflare Workers AI', kind: 'openai_compat', base_url: 'https://api.cloudflare.com/client/v4/accounts/SEU_ACCOUNT_ID/ai/v1', needsKey: true, keyUrl: 'https://dash.cloudflare.com/profile/api-tokens', note: 'Substitui SEU_ACCOUNT_ID no endereço.' },
  { id: 'ollama', name: 'Ollama', kind: 'openai_compat', base_url: 'http://localhost:11434/v1', needsKey: false, note: 'Funciona no npm run dev do teu PC. Na Vercel precisa de um endereço público (túnel).' },
  { id: 'openai', name: 'OpenAI', kind: 'openai_compat', base_url: 'https://api.openai.com/v1', needsKey: true, keyUrl: 'https://platform.openai.com/api-keys' },
  { id: 'anthropic', name: 'Anthropic (API)', kind: 'anthropic', base_url: 'https://api.anthropic.com/v1', needsKey: true, keyUrl: 'https://console.anthropic.com/settings/keys' },
  { id: 'custom', name: 'Personalizado', kind: 'openai_compat', base_url: 'https://', needsKey: false, note: 'Qualquer API compatível com OpenAI (LM Studio, vLLM, túnel…).' },
]

export interface ToolDef {
  name: string
  description: string
  parameters: Record<string, unknown>
}

export interface LlmResult {
  content: string
  tool_calls: ToolCall[]
  usage: { input: number; output: number }
  stop_reason: string
}

const providerPayload = (p: AiProvider) => ({ kind: p.kind, base_url: p.base_url, api_key: p.api_key })

async function postJson<T>(url: string, body: unknown, signal?: AbortSignal): Promise<T> {
  let res: Response
  try {
    res = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal })
  } catch (e: any) {
    if (e?.name === 'AbortError') throw e
    throw new Error('Não foi possível contactar a API local (/api). Confirma que o servidor está a correr.')
  }
  const text = await res.text()
  let j: any = null
  try {
    j = JSON.parse(text)
  } catch {
    /* não JSON */
  }
  if (!res.ok) throw new Error(j?.error || `Erro ${res.status}`)
  return j as T
}

export function callLlm(
  provider: AiProvider,
  model: string,
  messages: ChatMessage[],
  tools?: ToolDef[],
  signal?: AbortSignal,
): Promise<LlmResult> {
  return postJson<LlmResult>('/api/llm', { provider: providerPayload(provider), model, messages, tools }, signal)
}

export async function fetchModels(provider: AiProvider): Promise<string[]> {
  const j = await postJson<{ models: string[] }>('/api/models', { provider: providerPayload(provider) })
  return j.models
}

// ---------- Sign in with ChatGPT (servidor local) ----------
export interface ChatGptStatus {
  available: boolean
  connected: boolean
  email?: string | null
  error?: string
}

export async function chatgptStatus(): Promise<ChatGptStatus> {
  try {
    const res = await fetch('/api/chatgpt/status', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })
    return (await res.json()) as ChatGptStatus
  } catch {
    return { available: false, connected: false, error: 'API indisponível.' }
  }
}

export async function chatgptLogin(): Promise<string> {
  const j = await postJson<{ url: string }>('/api/chatgpt/login', { return_to: `${location.origin}/definicoes` })
  return j.url
}

export async function chatgptLogout() {
  await postJson('/api/chatgpt/logout', {})
}
