# Forja — Editor de sites com IA (uso pessoal)

Escreves uma ideia e um agente de IA cria e altera o site por ti. Vês o resultado ao vivo, guardas versões e envias o código para o GitHub.

- **Projetos:** React + Vite (TypeScript) ou HTML/CSS/JS estático.
- **Agente:** três modos, **Construir**, **Plano** e **Conversa**. Lê, cria, edita e apaga ficheiros em rodadas (até 16 de cada vez) e pode continuar a partir do ponto em que pausou.
- **IA:** usa a tua **conta ChatGPT Plus/Pro** (login oficial, só no `npm run dev`) ou as tuas chaves de **Groq, Google Gemini, OpenRouter, Cerebras, SambaNova, NVIDIA NIM, Mistral, Cohere, Cloudflare Workers AI, Ollama, OpenAI, Anthropic** ou de qualquer API compatível com OpenAI.
- **Prévia ao vivo:**
  - Os projetos React correm no navegador com Sandpack.
  - Os projetos estáticos usam um iframe local.
  - Podes ver em desktop, tablet ou telemóvel.
- **Editor de código** (CodeMirror) com árvore de ficheiros, separadores e gravação automática.
- **Histórico:** guarda as 50 versões mais recentes, com diferenças, pré-visualização e restauro.
- **GitHub:** entrar com a conta (ou token), abrir repositórios existentes, enviar (commit só do que mudou) e puxar alterações.
- **Supabase:** ligar a tua conta, associar um projeto Supabase a um projeto, ver tabelas, executar SQL e deixar o agente criar e alterar tabelas.
- **Outras funções:** exportar em ZIP, anexar imagens (modelos com visão), melhorar o pedido, ditado por voz, tema claro ou escuro.

## 1. Correr no teu PC (modo local)

Precisas do [Node.js](https://nodejs.org) 20 ou mais recente.

```bash
npm install
npm run dev
```

Depois abre http://localhost:5173.

Sem ficheiro `.env`, a app arranca em **modo local**: os dados ficam no navegador (IndexedDB) e não há login.

Primeiros passos:

1. Vai a **Definições → Adicionar** e escolhe, por exemplo, **Google Gemini**. Cola a chave (cria-a em https://aistudio.google.com/apikey). A lista de modelos carrega sozinha, com os recomendados no topo. Escolhe um e carrega em **Enviar mensagem de teste**.
2. Volta ao **Início**, escreve uma ideia e envia.

> Os modelos pequenos e gratuitos às vezes falham a usar ferramentas. Se o agente não escrever ficheiros, experimenta um modelo maior, como `gemini-2.5-flash`, `gemini-2.5-pro` ou `openai/gpt-oss-120b` (Groq).

## 1.1 Usar a tua conta ChatGPT Plus/Pro (só no teu PC)

O Forja tem o login oficial **Sign in with ChatGPT**. Com ele, os pedidos ao agente gastam a quota do teu plano ChatGPT, em vez de usarem uma chave de API.

1. Corre o Forja no teu PC com `npm run dev`. Este login **não funciona na Vercel**, porque a OpenAI só o permite em apps open-source ou alojadas localmente; para apps alojadas é preciso aprovação da OpenAI.
2. Vai a **Definições → Adicionar** e escolhe **ChatGPT (a tua conta Plus/Pro)**.
3. Carrega em **Entrar com ChatGPT**. Abre-se uma janela da OpenAI: entra e autoriza. O retorno é recebido em `http://127.0.0.1:1455/auth/callback`, por isso a porta 1455 tem de estar livre.
4. Escolhe o modelo na lista (por exemplo `gpt-6.2-sol`) e guarda.

Os tokens ficam no ficheiro `.forja-chatgpt.json`, na pasta do projeto. Esse ficheiro é ignorado pelo git e nunca é enviado ao navegador.

> Não uses cookies de sessão do ChatGPT: é contra os termos da OpenAI e pode levar ao bloqueio da conta. Usa só este login oficial.

## 2. Ligar ao Supabase (dados na nuvem e login)

1. Cria um projeto em https://supabase.com.
2. Abre **SQL Editor → New query**, cola o conteúdo de `supabase/schema.sql` e carrega em **Run**.
3. Em **Authentication → Users → Add user**, cria o teu utilizador (e-mail e senha, com "Auto confirm"). Não há página de registo público.
4. Em **Authentication → Sign In / Providers**, desliga **Allow new users to sign up**. Fica só a tua conta.
5. Copia `.env.example` para `.env` e preenche-o com os dados de **Project Settings → API**:

```
VITE_SUPABASE_URL=https://xxxx.supabase.co
VITE_SUPABASE_ANON_KEY=a-tua-anon-ou-publishable-key
```

6. Reinicia o `npm run dev`. A partir daí a app pede login e os dados ficam no Supabase.

> Os dados do modo local não passam sozinhos para o Supabase. Se precisares de algum projeto do modo local, exporta-o em ZIP antes de mudar.

## 3. Publicar na Vercel

1. Envia esta pasta para um repositório no GitHub:

```bash
git init
git add .
git commit -m "Forja"
git branch -M main
git remote add origin https://github.com/TEU-UTILIZADOR/forja.git
git push -u origin main
```

2. Em https://vercel.com/new, importa o repositório. O framework é detetado como **Vite**.
3. Em **Environment Variables**, adiciona `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY`.
4. Carrega em **Deploy**.

As funções em `api/` (`/api/llm` e `/api/models`) são publicadas automaticamente como funções serverless. São elas que chamam os fornecedores de IA, o que evita problemas de CORS.

> **Ollama:** na Vercel, o `localhost` do teu PC não é acessível. Usa o Ollama só no `npm run dev` ou expõe-o com um túnel (Cloudflare Tunnel, ngrok…) e põe esse endereço no fornecedor.

## 4. Conexões: o teu GitHub e o teu Supabase

### GitHub (abrir e alterar repositórios existentes)

Em **Conexões → GitHub** tens duas formas de ligar a conta:

**A) Entrar com a conta GitHub** (recomendado: entras no próprio GitHub com o teu e-mail ou utilizador)
1. Configuração única: cria uma OAuth App em https://github.com/settings/applications/new. Em *Homepage URL* e *Callback URL* põe o endereço do Forja e marca **Enable Device Flow**.
2. Copia o **Client ID** e cola-o no Forja. Na Vercel também o podes pôr na variável `GITHUB_CLIENT_ID`. Não precisas do Client secret.
3. Carrega em **Entrar com GitHub**. Introduz no GitHub o código que aparece e autoriza.

**B) Token pessoal:** cria um fine-grained token com as permissões *Contents* e *Administration* (Read and write) e cola-o.

Depois de ligado:
- A lista dos teus repositórios aparece em Conexões. Carrega em **Abrir no editor** para editar um repositório existente.
- No editor, o botão **GitHub** permite:
  - **Enviar:** cria um commit só com os ficheiros alterados.
  - **Puxar:** traz para o editor as alterações feitas no GitHub.
  - Ligar o projeto a outro repositório ou criar um novo.
- Imagens, binários e ficheiros que o editor não importa **nunca são apagados** no envio.
- Se o repositório tiver mudado desde a última sincronização, o Forja avisa antes de enviar.

### Supabase (usar e alterar as tuas bases de dados)

1. Cria um access token em https://supabase.com/dashboard/account/tokens.
2. Em **Conexões → Supabase**, cola o token e carrega em **Ligar Supabase**. Aparecem os teus projetos e as tabelas de cada um.
3. No editor, o botão **Supabase** liga um projeto Supabase ao projeto do Forja. O Forja escreve o cliente (`src/lib/supabase.ts`), acrescenta `@supabase/supabase-js` ao `package.json` e mostra as tabelas, com uma área para executar SQL.
4. Com o Supabase ligado, o agente conhece o esquema da base de dados e pode criar e alterar tabelas e políticas com a ferramenta `run_sql`. A prévia usa os dados reais.

> As chamadas à API do Supabase e o login do GitHub passam pelas funções `/api/supabase` e `/api/github/*` do próprio Forja (estas APIs não aceitam chamadas diretas do navegador).

## Estrutura

```
api/                 Funções serverless da Vercel (proxy de IA)
server/llm.ts        Adaptadores OpenAI-compatível e Anthropic (usado pela Vercel e pelo npm run dev)
src/lib/agent.ts     Ciclo do agente: rodadas, ferramentas, eventos, pausa e continuação
src/lib/repo*.ts     Camada de dados: IndexedDB (local) ou Supabase
src/lib/github.ts    Commit e importação pela API do GitHub
src/editor/          Editor: chat, árvore, código, prévia, histórico, publicar
src/pages/           Início, Projetos, Conexões, Definições, Sobre, Login
supabase/schema.sql  Tabelas e políticas
```

## Segurança

O projeto foi pensado para **uso pessoal**, por isso a segurança é mínima:

- No modo Supabase, só utilizadores autenticados acedem aos dados.
- As chaves de IA ficam na tua base de dados e são enviadas à função `/api/llm` em cada pedido. Não são cifradas.
- Não partilhes o acesso ao site com outras pessoas e mantém o registo público desligado no Supabase.
