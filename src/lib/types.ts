export type Template = 'vite-react-ts' | 'static'

export interface Project {
  id: string
  name: string
  template: Template
  github_repo?: string | null
  github_branch?: string | null
  github_sha?: string | null
  github_synced_at?: string | null
  supabase_ref?: string | null
  supabase_name?: string | null
  supabase_url?: string | null
  supabase_anon_key?: string | null
  created_at: string
  updated_at: string
}

export interface ProjectFile {
  path: string
  content: string
}

export interface Version {
  id: string
  project_id: string
  number: number
  label: string
  files: Record<string, string>
  created_at: string
}

export type ProviderKind = 'openai_compat' | 'anthropic' | 'chatgpt'

export interface AiProvider {
  id: string
  name: string
  kind: ProviderKind
  base_url: string
  api_key: string
  default_model: string
  models: string[]
  preset?: string
  enabled: boolean
  created_at: string
}

export type RunMode = 'auto' | 'chat' | 'plan' | 'build'
export type Effort = 'low' | 'medium' | 'high'
export type RunStatus = 'running' | 'done' | 'failed' | 'cancelled' | 'paused'

export type EventKind = 'text' | 'read' | 'write' | 'delete' | 'list' | 'error' | 'info' | 'done'

export interface AgentEvent {
  seq: number
  kind: EventKind
  title: string
  detail?: string
  at: string
  ms?: number
}

export interface ToolCall {
  id: string
  name: string
  arguments: string
  extra?: Record<string, unknown>
}

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant' | 'tool'
  content: string
  tool_calls?: ToolCall[]
  tool_call_id?: string
  images?: string[]
}

export interface AgentRun {
  id: string
  project_id: string
  prompt: string
  images?: string[]
  mode: RunMode
  effort?: Effort
  provider_id: string
  provider_name: string
  model: string
  status: RunStatus
  step: number
  rounds_cap: number
  tokens_in: number
  tokens_out: number
  error?: string | null
  summary?: string | null
  messages: ChatMessage[]
  events: AgentEvent[]
  changed_files: string[]
  created_at: string
  updated_at: string
  finished_at?: string | null
}

export interface AppSettings {
  github_token?: string
  github_user?: string
  supabase_token?: string
  supabase_refresh_token?: string
  supabase_expires_at?: number
  supabase_user?: string
  last_provider_id?: string
  last_model?: string
  [key: string]: unknown
}
