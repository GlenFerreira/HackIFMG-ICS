# Sistema Escolar de Controle de Acesso por Reconhecimento Facial

Sistema em **monorepo (TypeScript + Node.js + React + Supabase)** para controle de acesso escolar via reconhecimento facial com **apenas 1 foto** e controle de permissões **RBAC**.

---

## Pré-requisitos

Antes de começar, você precisa ter instalado:

- **Node.js** `v20+` (recomendado `v22` ou `v24`) e **npm** `v10+`
- Uma conta e um projeto criado no **[Supabase](https://supabase.com/dashboard)** (online)
- Navegador moderno (Chrome, Edge ou Firefox) com acesso à webcam *(ou fotos JPG/PNG/WebP para envio manual)*

Verifique sua versão do Node no terminal:
```powershell
node -v
npm -v
```

---

## Estrutura do Monorepo

```text
.
├── .env                          # Suas chaves do Supabase e configurações locais
├── .env.example                  # Modelo de variáveis de ambiente
├── package.json                  # Workspaces e scripts globais do monorepo
├── database/
│   └── schema.sql                # Script SQL completo para criar tabelas, triggers, RLS e bucket no Supabase
├── packages/
│   └── shared/                   # (@school-access/shared) Tipos, matriz RBAC, Zod e matemática facial 128D
├── backend/                      # (@school-access/backend) API REST Node.js + Express + Supabase
└── frontend/                     # (@school-access/frontend) React + Vite + Tailwind + @vladmandic/face-api
```

---

## Passo a Passo: Instalação e Inicialização

### 1. Instalar as dependências do monorepo

Na pasta raiz do projeto, execute:
```powershell
npm install
```

### 2. Sincronizar os modelos de reconhecimento facial e compilar o pacote compartilhado

Os pesos de IA do `@vladmandic/face-api` (SSD MobileNet v1, TinyFaceDetector, Landmarks 68 e FaceRecognitionNet ResNet-34 128D) são copiados localmente para `frontend/public/models/`:

```powershell
npm run sync:models
npm run build:shared
```

### 3. Criar as tabelas no Supabase (Manual)

1. Acesse o painel do seu projeto no [Supabase Dashboard](https://supabase.com/dashboard).
2. No menu lateral, clique em **SQL Editor** -> **New Query**.
3. Abra o arquivo [`database/schema.sql`](./database/schema.sql), copie **todo o conteúdo**, cole no SQL Editor e clique em **Run**.

Esse script cria automaticamente:
- Enums (`user_role`, `access_status`, `access_direction`)
- Tabelas (`profiles`, `face_embeddings`, `access_logs`, `school_settings`)
- Índices e triggers de proteção de privilégios
- Políticas de segurança **Row Level Security (RLS)**
- Bucket privado `face-photos` no Supabase Storage

### 4. Configurar o arquivo `.env`

Se ainda não existir o `.env`, copie o `.env.example` para `.env`:
```powershell
Copy-Item .env.example .env
```

No Supabase Dashboard, vá em **Project Settings -> API** e preencha no `.env`:

```env
SUPABASE_URL=https://SEU-PROJETO.supabase.co
SUPABASE_ANON_KEY=sua-chave-publica-anon
SUPABASE_SERVICE_ROLE_KEY=sua-chave-secreta-service-role

VITE_API_URL=http://localhost:3001/api
VITE_SUPABASE_URL=https://SEU-PROJETO.supabase.co
VITE_SUPABASE_ANON_KEY=sua-chave-publica-anon
```

> **Importante:** Nunca exponha a `SUPABASE_SERVICE_ROLE_KEY` no frontend nem faça commit do arquivo `.env` no Git.

### 5. Criar o primeiro usuário Administrativo (`admin`)

Ajuste (se desejar) os campos `INITIAL_ADMIN_NAME`, `INITIAL_ADMIN_EMAIL` e `INITIAL_ADMIN_PASSWORD` no `.env` e execute:

```powershell
npm run seed:admin
```

Esse comando cria o primeiro gestor administrativo no Supabase Auth e na tabela `public.profiles`.

### 6. Iniciar o projeto (Backend + Frontend)

Para subir a API e a interface web juntos:
```powershell
npm run dev
```

Ou, se preferir rodar em terminais separados:
```powershell
# Terminal 1 (API Node.js na porta 3001)
npm run dev:backend

# Terminal 2 (Frontend Vite na porta 5173)
npm run dev:frontend
```

Acesse no navegador:
- **Aplicação Web**: `http://localhost:5173`
- **API Backend**: `http://localhost:3001/api`
- **Healthcheck do Supabase**: `http://localhost:3001/api/health`

---

## Como Usar (Fluxo Principal)

1. **Login do Administrativo (`admin`)**:
   - Entre com o e-mail e senha criados pelo `npm run seed:admin`.
   - Em **Gerenciar Usuários**, cadastre **porteiros (`portaria`)**, **alunos (`aluno`)**, **professores (`professor`)** e **administrativos (`administrativo`)** — opcionalmente já cadastrando o rosto de cada um.
2. **Cadastro do Rosto (1 Foto)**:
   - O próprio aluno, professor ou administrativo pode entrar na aba **Meu Cadastro & Rosto** (ou usar o auto-cadastro na tela inicial), tirar **1 foto pela webcam** ou **enviar 1 foto** frontal.
   - O sistema extrai automaticamente o vetor biométrico de 128 dimensões e salva no Supabase.
3. **Acesso na Portaria (`portaria` ou `admin`)**:
   - Abra o **Terminal Portaria** (`/portaria`), ligue a câmera (modo Automático ou Manual) ou clique em **Testar com Foto**.
   - Ao reconhecer o rosto cadastrado, o sistema exibe **ACESSO LIBERADO** com foto, nome, matrícula/turma e registra o evento automaticamente em **Histórico de Acessos**.

---

## Perfis de Acesso (RBAC)

| Perfil | O que pode fazer |
|---|---|
| **`admin`** (Administrativo Gestor) | Controla todo o sistema; cadastra/edita/bloqueia/exclui porteiros, alunos, professores, administrativos e outros admins; gerencia biometrias, configurações e vê todos os acessos. |
| **`portaria`** (Porteiro) | Opera o **Terminal de Reconhecimento Facial** e visualiza **todos os acessos** da escola (com filtros e exportação CSV). Edita apenas o próprio perfil. |
| **`aluno`** | Realiza e edita **apenas o próprio cadastro** e sua foto facial. Visualiza apenas seus próprios acessos. |
| **`professor`** | Realiza e edita **apenas o próprio cadastro** e sua foto facial. Visualiza apenas seus próprios acessos. |
| **`administrativo`** | Realiza e edita **apenas o próprio cadastro** e sua foto facial. Visualiza apenas seus próprios acessos. |

---

## Scripts Úteis

| Comando | Descrição |
|---|---|
| `npm run dev` | Inicia backend (`3001`) e frontend (`5173`) em modo desenvolvimento |
| `npm run dev:backend` | Inicia apenas a API Node.js |
| `npm run dev:frontend` | Inicia apenas o frontend React/Vite |
| `npm run build` | Compila `shared`, `backend` e `frontend` para produção |
| `npm run typecheck` | Verifica erros de TypeScript em todo o monorepo |
| `npm run test` | Executa testes unitários (RBAC/face-math) e integração da API |
| `npm run sync:models` | Copia os modelos faciais para `frontend/public/models/` |
| `npm run seed:admin` | Cria o primeiro usuário administrador no Supabase |

---

## Dúvidas e Problemas Comuns

- **Erro ao acessar `http://localhost:3001/api/health` dizendo que o Supabase não está configurado**: verifique se `SUPABASE_URL`, `SUPABASE_ANON_KEY` e `SUPABASE_SERVICE_ROLE_KEY` no `.env` foram preenchidos sem espaços extras e reinicie o backend.
- **Erro "relation public.school_settings does not exist"**: rode o arquivo [`database/schema.sql`](./database/schema.sql) no SQL Editor do Supabase.
- **Câmera não abre no navegador**: permita o uso da câmera em `localhost` ou utilize o botão **Enviar 1 Foto** / **Testar com Foto** para testar sem webcam.
- **Testar offline sem Supabase (opcional)**: altere `DATA_PROVIDER=memory` no `.env` e reinicie o backend para usar o banco em memória com contas de demonstração. Para uso real, mantenha `DATA_PROVIDER=supabase`.
