import { repo } from '@/lib/repo'

const QA = [
  ['O que posso fazer?', 'Criar sites e aplicações web no navegador (React + Vite ou HTML/CSS/JS), pedir alterações a um agente de IA, ver a prévia ao vivo, guardar versões e enviar o código para o GitHub.'],
  ['Como funcionam os pedidos ao agente?', 'Abre um projeto, escolhe o modo (Conversa, Plano ou Construir) e o modelo, e descreve o que queres. O agente lê e escreve ficheiros em várias rodadas (até 16 de cada vez). Se pausar, carrega em Continuar.'],
  ['Que IA é usada?', 'A que configurares em Definições: Groq, Google Gemini, OpenRouter, Cerebras, SambaNova, NVIDIA NIM, Mistral, Cohere, Cloudflare, Ollama, OpenAI, Anthropic ou qualquer API compatível com OpenAI.'],
  ['Onde ficam os dados?', 'No modo local, no IndexedDB deste navegador. No modo Supabase, na tua base de dados Supabase, acessível de qualquer dispositivo.'],
  ['Como publico um site?', 'Publicar → GitHub. Depois liga o repositório à Vercel ou Netlify. Também podes exportar um ZIP.'],
]

export default function About() {
  return (
    <div className="mx-auto max-w-3xl px-4 pb-16 md:px-8">
      <p className="text-xs font-medium uppercase tracking-widest text-muted">Uso pessoal</p>
      <h1 className="mt-1 text-3xl font-semibold">Sobre o Forja</h1>
      <p className="mt-2 text-muted">
        Editor de sites com IA. Modo atual: <strong className="text-fg">{repo.mode === 'local' ? 'Local (IndexedDB)' : 'Supabase'}</strong>.
      </p>
      <div className="mt-8 space-y-4">
        {QA.map(([q, a]) => (
          <div key={q} className="rounded-2xl border border-line bg-panel p-5">
            <h2 className="font-medium">{q}</h2>
            <p className="mt-1 text-sm text-muted">{a}</p>
          </div>
        ))}
      </div>
    </div>
  )
}
