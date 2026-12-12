import type { AiProvider, ChatMessage, ProviderKind, ToolCall } from './types'

// Modelos recomendados por fornecedor (atualizado em dez/2026). A lista completa e atual
// é sempre carregada da API de cada fornecedor; esta serve de base e de destaque.
export const RECOMMENDED: Record<string, string[]> = {
  chatgpt: ['gpt-6.2-sol', 'gpt-6.2-astra', 'gpt-6.1-sol'],
  openai: ['gpt-6.2-sol', 'gpt-6.2-astra', 'gpt-6.1-sol'],
  anthropic: ['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5', 'claude-fable-5-2'],
  // ordem por rapidez medida (dez/2026, nível gratuito): os 3.7/3.8 levavam 30–50 s por resposta
  gemini: ['gemini-3-flash-preview', 'gemini-3.6-flash', 'gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-3.5-flash', 'gemini-3.7-flash', 'gemini-3.8-flash'],
  groq: ['openai/gpt-oss-120b', 'openai/gpt-oss-20b', 'moonshotai/kimi-k2-instruct-0905', 'llama-3.3-70b-versatile', 'qwen/qwen3-32b'],
  cerebras: ['gpt-oss-120b', 'qwen-3.8-27b'],
  mistral: ['mistral-large-latest', 'mistral-medium-latest', 'codestral-latest', 'mistral-small-latest'],
  openrouter: ['openai/gpt-oss-120b:free', 'qwen/qwen3-coder:free', 'moonshotai/kimi-k2:free', 'deepseek/deepseek-chat-v3.1:free'],
}

// Indicação de velocidade mostrada no seletor (medida com pedidos reais)
export const SPEED_HINT: Record<string, string> = {
  'gemini-3-flash-preview': 'rápido',
  'gemini-3.6-flash': 'rápido',
  'gemini-3.5-flash-lite': 'muito rápido',
  'gemini-3.1-flash-lite': 'muito rápido',
  'gemini-3.5-flash': 'médio',
  'gemini-3.7-flash': 'lento',
  'gemini-3.8-flash': 'muito lento',
  'openai/gpt-oss-20b': 'muito rápido',
  'openai/gpt-oss-120b': 'rápido',
  'gpt-oss-120b': 'muito rápido',
  'claude-haiku-5-5': 'rápido',
  'claude-opus-5-5': 'lento',
  'gpt-6.2-astra': 'lento',
}

// Esconde modelos que não servem para conversa/agente (áudio, imagem, embeddings…)
const NON_CHAT = /(embed|tts|whisper|transcri|audio|speech|image|imagen|veo|video|omni-flash|live|moderation|guard|rerank|robotics|banana|dall-e|sora|realtime|search-preview|aqa|computer-use|customtools|translate)/i
export const isChatModel = (m: string) => !NON_CHAT.test(m)

export function presetFor(p: Pick<AiProvider, 'kind' | 'base_url'> & { preset?: string }): string {
  if (p.preset) return p.preset
  if (p.kind === 'chatgpt') return 'chatgpt'
  if (p.kind === 'anthropic') return 'anthropic'
  return PROVIDER_PRESETS.find((x) => x.kind === p.kind && x.base_url === p.base_url)?.id || 'custom'
}

// Lista final para os seletores: recomendados primeiro, depois os restantes da API
export function modelOptions(p: AiProvider): { recommended: string[]; others: string[] } {
  const rec = RECOMMENDED[presetFor(p)] || []
  const api = (p.models || []).filter(isChatModel)
  const recommended = api.length ? rec.filter((m) => api.includes(m)) : rec
  const others = api.filter((m) => !recommended.includes(m))
  return { recommended, others }
}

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
  { id: 'gemini', name: 'Google Gemini', kind: 'openai_compat', base_url: 'https://generativelanguage.googleapis.com/v1beta/openai', needsKey: true, keyUrl: 'https://aistudio.google.com/apikey', suggestedModel: 'gemini-3-flash-preview', note: 'Nível gratuito. Recomendado: gemini-3-flash-preview (rápido). Os 3.7/3.8 são lentos no plano gratuito.' },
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

// Fornecedores que aceitam o parâmetro de esforço de raciocínio
const EFFORT_PRESETS = new Set(['chatgpt', 'openai', 'groq', 'gemini', 'cerebras'])
export const supportsEffort = (p: AiProvider) => EFFORT_PRESETS.has(presetFor(p))

export function callLlm(
  provider: AiProvider,
  model: string,
  messages: ChatMessage[],
  tools?: ToolDef[],
  signal?: AbortSignal,
  effort?: 'low' | 'medium' | 'high',
): Promise<LlmResult> {
  const reasoning_effort = effort && supportsEffort(provider) ? effort : undefined
  return postJson<LlmResult>('/api/llm', { provider: providerPayload(provider), model, messages, tools, reasoning_effort }, signal)
}

export async function fetchModels(provider: AiProvider): Promise<string[]> {
  const j = await postJson<{ models: string[] }>('/api/models', { provider: providerPayload(provider) })
  return j.models.filter(isChatModel)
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
