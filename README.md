<div align="center">

<img src="assets/plan-wordmark.svg" alt="Plano — Seu espaço de estudos" width="420" />

# Plano

### Um espaço calmo para planejar, estudar e perceber o progresso.

Organize o semestre, transforme conteúdos em próximos passos e ajuste seu ritmo com base no que está acontecendo.

[Abrir aplicação publicada](https://planejadordeestudos.streamlit.app/)

</div>

## Documentação

- [Status do projeto](docs/STATUS.md): o que existe por domínio (backend, UI e pendências), débitos técnicos e inventário das branches remotas.
- [Arquitetura](docs/ARQUITETURA.md): camadas, fronteira entre núcleo Python, API HTTP FastAPI e frontend web React/Vite (Streamlit como fallback), e o que ainda falta no caminho da API e do frontend.

## O produto

O Plano é um planejador acadêmico para estudantes:

```text
PLANEJAR → AGENDAR → ESTUDAR → REGISTRAR → ANALISAR → REPLANEJAR
```

O fluxo cobre períodos, disciplinas, grade de aulas, conteúdos, sessões, avaliações e progresso. As metas adaptativas sugerem como distribuir o tempo usando notas, dificuldade e pendências, com regras explicáveis.

## Recursos

- login oficial Google Identity Services (botão `renderButton()` com popup) na web e OIDC do Streamlit no fallback, com isolamento por identidade do provedor;
- app web em React + Vite com `Hoje`, `Semana`, `Progresso`, `Disciplinas` e busca global `⌘K`;
- tema claro/escuro persistido na conta, com inicialização síncrona do tema escuro sem FOUC;
- períodos acadêmicos e disciplinas do período atual;
- grade semanal de aulas com prevenção de conflitos;
- conteúdos (tópicos e subtópicos) por disciplina;
- sessões com objetivo, prioridade, duração, conclusão e opção de desfazer;
- análise de notas por disciplina;
- metas adaptativas por notas, dificuldade ou pendências;
- boas-vindas, assistente "Montar meu plano" e Ajuda para quem está começando;
- acessibilidade WCAG 2.1 AA conferida com axe-core nos dois temas, incluindo contraste WCAG 1.4.11 e pilha LIFO de `Escape`/foco entre camadas sobrepostas;
- API HTTP FastAPI versionada em `/api/v1/*` sobre o mesmo núcleo Python;
- interface Streamlit (`app.py`) mantida como fallback/legado, e branch `local-demo` sem Google e sem MongoDB Atlas.

## Como o app é organizado

A interface principal é o app web em `frontend/`, servido pelo Vite em desenvolvimento e consumindo a API FastAPI. A navegação lateral tem quatro lugares fixos, na ordem do ciclo de estudo:

| Lugar | Para que serve |
|---|---|
| **Hoje** | o que fazer agora: "Nova sessão", meta da semana, sessões do dia e "Primeiros passos" para quem está começando |
| **Semana** | agenda com sessões e aulas lado a lado; editar ou excluir uma sessão |
| **Progresso** | meta semanal, carga por disciplina e notas |
| **Disciplinas** | período atual e um cartão por disciplina com Conteúdos, Horários, Planejar sessão e Editar |

A busca global `⌘K` (Ctrl/Cmd+K) abre uma paleta de comandos para navegar e criar sessões rapidamente. Abaixo do cartão da conta ficam Ajuda, o alternador de tema claro/escuro (persistido na conta, com inicialização síncrona do tema escuro em `frontend/index.html` para evitar FOUC) e Sair, no mesmo estilo da navegação. O login usa o botão oficial `renderButton()` do Google Identity Services em `frontend/src/auth/googleGsi.ts`, em modo popup.

A interface Streamlit (`app.py`, `app_pages/`, `src/ui/`) permanece como fallback/legado com a mesma organização de lugares, pop-ups e fluxo de boas-vindas descrito abaixo para o caso de uso sem o frontend web.

Cadastrar e editar acontece sempre em pop-up, e só um fica aberto por vez. No primeiro acesso, as boas-vindas oferecem três caminhos:

- **Montar meu plano agora**: assistente em pop-up com período, disciplina, horário de aula, conteúdo e primeira sessão. Horário e conteúdo podem ser pulados, e o assistente retoma de onde parou.
- **Mostrar onde fica cada coisa**: balões que apontam para os itens reais da tela.
- **Agora não**: fecha e registra na conta que as boas-vindas já foram vistas.

A Ajuda reúne perguntas frequentes e mostra os balões de novo.

## Rodar em dois minutos

As instruções abaixo executam a interface **Streamlit**, mantida como fallback/legado. Para rodar o app web principal (React + Vite consumindo a API FastAPI), pule para [Frontend web (React + Vite)](#frontend-web-react--vite).

### Demonstração local (Streamlit)

Não exige Secrets, Google ou banco externo. Os dados são temporários.

```bash
git clone -b local-demo git@github.com:caldasdv/plano.git
cd plano
python -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
PLANO_LOCAL_MODE=true python -m streamlit run app.py
```

Com `uv`:

```bash
uv venv .venv
uv pip install --python .venv/bin/python -e ".[streamlit,dev]"
PLANO_LOCAL_MODE=true .venv/bin/python -m streamlit run app.py
```

No Windows PowerShell:

```powershell
.venv\Scripts\Activate.ps1
$env:PLANO_LOCAL_MODE="true"
python -m streamlit run app.py
```

O `mise` é opcional: `PLANO_LOCAL_MODE=true mise exec -- python -m streamlit run app.py`.

### Ambiente real (Streamlit)

```bash
python -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
python -m streamlit run app.py
```

Com `uv` (instalação editável com os extras de runtime e desenvolvimento):

```bash
uv venv .venv
uv pip install --python .venv/bin/python -e ".[streamlit,dev]"
.venv/bin/python -m streamlit run app.py
```

Configure `.streamlit/secrets.toml` a partir de [`.streamlit/secrets.toml.example`](.streamlit/secrets.toml.example), com MongoDB Atlas e Google OIDC. Para rodar localmente sem Secrets do Streamlit, copie [`.env.example`](.env.example) para `.env` e defina `MONGODB_URI`, `MONGODB_DATABASE` e `PLANO_LOCAL_MODE`. Nunca versione Secrets ou `.env`.

Para ver dados numa conta vazia, entre no app uma vez com o Google e carregue um semestre de exemplo a partir da raiz do repositório. Sem `--apply` o script só simula, e `--remove --apply` apaga o que ele criou.

```bash
python scripts/seed_sample_account.py --email voce@exemplo.com --apply
```

## Modo local

Ative somente com `PLANO_LOCAL_MODE=true`:

- entrada pela demonstração (`local-demo-user`, com dados prontos) ou por "Começar com plano vazio" (`local-empty-user`, ideal para ver as boas-vindas e o assistente);
- `mongomock` em memória;
- um mês de aulas, sessões e avaliações em seis disciplinas;
- dados descartados ao encerrar o processo;
- mesmos services e repositories do ambiente real.

### Local com MongoDB real via Docker

Para rodar sem Google OIDC e com persistência em um MongoDB 7 local, suba o container e inicie o app com login local:

```bash
docker compose up -d
MONGODB_URI=mongodb://127.0.0.1:27017 \
MONGODB_DATABASE=plano_estudos_local \
PLANO_LOCAL_MODE=false \
PLANO_LOCAL_AUTH=true \
.venv/bin/python -m streamlit run app.py
```

O `docker-compose.yml` expõe o MongoDB apenas em `127.0.0.1:27017` e mantém os dados no volume `plano_mongo_data`. Com `PLANO_LOCAL_AUTH=true`, o login local é persistente no MongoDB configurado, funciona sem Google OIDC e não faz auto-seed de dados de exemplo; a entrada usa a conta local `local@plano.test`. Sem `PLANO_LOCAL_MODE` nem `PLANO_LOCAL_AUTH`, o Google OIDC continua obrigatório.

Para popular dados de exemplo no MongoDB real depois de entrar uma vez com a conta local:

```bash
python scripts/seed_sample_account.py --email local@plano.test --apply
```

> O `docker-compose.yml` sobe MongoDB sem autenticação e vinculado apenas a `127.0.0.1`; use exclusivamente em desenvolvimento local.

## API HTTP (FastAPI)

O núcleo também é exposto por uma API REST versionada em `src/api/`, sobre FastAPI e Pydantic v2, sem importar Streamlit.

### Instalação e execução

```bash
uv venv .venv
uv pip install --python .venv/bin/python -e ".[api,dev]"
# ou, com a interface Streamlit incluída:
uv pip install --python .venv/bin/python -e ".[api,streamlit,dev]"

# modo local em memória (mongomock)
PLANO_LOCAL_MODE=true .venv/bin/python -m uvicorn src.api.app:app --reload
```

Também funciona com `python -m pip install -e ".[api,dev]"`. Com o servidor em execução, a documentação interativa (Swagger) fica em `http://127.0.0.1:8000/docs` e o schema OpenAPI em `http://127.0.0.1:8000/openapi.json`.

Para usar MongoDB real com autenticação local:

```bash
MONGODB_URI=mongodb://127.0.0.1:27017 \
MONGODB_DATABASE=plano_estudos_local \
PLANO_LOCAL_MODE=false \
PLANO_LOCAL_AUTH=true \
.venv/bin/python -m uvicorn src.api.app:app --host 127.0.0.1 --port 8000
```

### Autenticação

- **Google OIDC:** envie `Authorization: Bearer <id_token>`. A API valida o token com `GOOGLE_CLIENT_ID` como audiência; sem `GOOGLE_CLIENT_ID` configurado responde `503`, e token inválido ou expirado responde `401`.
- **Modo local:** com `PLANO_LOCAL_MODE=true` ou `PLANO_LOCAL_AUTH=true`, envie `X-Local-Profile: demo` (dados de exemplo) ou `X-Local-Profile: empty` (conta vazia). Sem o header, assume `demo`.
- Sem credenciais e com autenticação local desligada, a API responde `401`.
- `CORS_ORIGINS` define as origens permitidas separadas por vírgula (padrão: `localhost` e `127.0.0.1` nas portas `5173` e `3000`). `"*"` não é permitido junto com credenciais: se `CORS_ORIGINS` contiver `"*"`, a API falha no startup com `ValueError` (fail closed); informe origens explícitas.

### Endpoints

| Grupo | Rotas |
|---|---|
| Saúde | `GET /health`, `GET /health/ready` |
| Conta e onboarding | `GET /api/v1/me`, `PATCH /api/v1/me/weekly-goal`, `PATCH /api/v1/me/dark-mode`, `GET /api/v1/me/onboarding`, `POST /api/v1/me/onboarding/complete` |
| Períodos | `GET/POST /api/v1/academic-periods`, `POST /api/v1/academic-periods/{period_id}/activate`, `POST /api/v1/academic-periods/{period_id}/archive` |
| Disciplinas | `GET/POST /api/v1/subjects` (`?scope=current\|all\|legacy`), `PUT /api/v1/subjects/{subject_id}`, `POST /api/v1/subjects/{subject_id}/assign-period` |
| Grade de aulas | `GET/POST /api/v1/class-meetings`, `PUT/DELETE /api/v1/class-meetings/{meeting_id}` |
| Conteúdos | `GET/POST /api/v1/subjects/{subject_id}/topics` |
| Sessões | `GET/POST /api/v1/sessions`, `PUT/DELETE /api/v1/sessions/{session_id}`, `POST /api/v1/sessions/{session_id}/complete`, `POST /api/v1/sessions/{session_id}/reopen` |
| Avaliações | `GET/POST /api/v1/evaluations` (`?subject_id=...` opcional no GET) |
| Relatórios | `GET /api/v1/reports/week`, `GET /api/v1/reports/subjects`, `GET /api/v1/reports/evaluations`, `GET /api/v1/reports/adaptive-goal-plan` |

As respostas de tópicos incluem o progresso calculado (`planned_minutes`, `completed_minutes`, `session_count`, `progress`) e as sessões trazem `effective_status`, `subject_name` e `subject_color`. Erros de domínio seguem `{"detail": "..."}`: `400` para regra de negócio (incluindo conflitos de horário de sessões e aulas, hoje lançados como `ValueError` por `SessionService` e `ClassMeetingService`), `404` para entidade não encontrada, `409` para duplicidade (`DuplicateSubjectError` e `DuplicateAcademicPeriodError`) e `503` para banco indisponível ou Google OAuth não configurado. O handler de `SessionConflictError` também responde `409` e fica registrado para uso futuro, mas ainda não é acionado por esses services. `422` tem dois formatos: ID inválido na rota ou no corpo retorna `{"detail": "..."}` com string (via `parse_object_id`), enquanto validação de payload Pydantic retorna a lista padrão do FastAPI/Pydantic em `detail`.

## Frontend web (React + Vite)

A interface web fica em `frontend/` (React 19, Vite, TypeScript, Tailwind CSS, React Router, TanStack Query e Lucide). Ela consome a API REST real em `/api/v1/*` e cobre login Google, Hoje, Semana, Progresso, Disciplinas e a busca global `⌘K`.

### Rodar a API e o frontend localmente

Em um terminal, suba a API FastAPI na porta 8000:

```bash
uv pip install --python .venv/bin/python -e ".[api,dev]"
PLANO_LOCAL_MODE=true .venv/bin/python -m uvicorn src.api.app:app --host 127.0.0.1 --port 8000
```

Em outro terminal, instale as dependências de forma reproduzível (`ci` usa o lockfile) e inicie o Vite:

```bash
npm --prefix frontend ci
cp frontend/.env.example frontend/.env.local
npm --prefix frontend run dev
```

Abra `http://localhost:5173` (recomendado, pois é a origem cadastrada por padrão no Google Cloud e a que usa o proxy local). Em desenvolvimento o Vite faz proxy de `/api` e `/health` para `VITE_DEV_API_PROXY` (padrão `http://127.0.0.1:8000`). Com `PLANO_LOCAL_MODE=true` ou `PLANO_LOCAL_AUTH=true` na API, o frontend conecta automaticamente à sessão local; o botão `Sair` encerra essa sessão no navegador e volta ao login com Google.

### Variáveis de ambiente: raiz × `frontend/.env.local`

A configuração fica separada em dois arquivos, ambos ignorados pelo git:

- **`.env` na raiz (backend e segredos):** `MONGODB_URI`, `MONGODB_DATABASE`, `PLANO_LOCAL_MODE`, `PLANO_LOCAL_AUTH`, `GOOGLE_CLIENT_ID` e `CORS_ORIGINS`. A API FastAPI valida o ID token do Google usando apenas `GOOGLE_CLIENT_ID` como audiência — não precisa de `client_secret`, `cookie_secret` nem `redirect_uri`. Modelo em [`.env.example`](.env.example).
- **`frontend/.env.local` (público no navegador):** `VITE_API_BASE_URL=` (vazio para usar o proxy do Vite), `VITE_DEV_API_PROXY=http://127.0.0.1:8000` e `VITE_GOOGLE_CLIENT_ID=<mesmo client_id de GOOGLE_CLIENT_ID>`. Tudo com prefixo `VITE_` fica visível no bundle do navegador; nunca coloque segredos aqui. Modelo em [`frontend/.env.example`](frontend/.env.example).

### Configurar o login Google (Google Cloud Console)

O botão oficial `renderButton()` do Google Identity Services usa o modo **popup** (`ux_mode: 'popup'`). No credencial OAuth 2.0 do tipo **Aplicativo da Web** no Google Cloud Console:

- **Origens JavaScript autorizadas:** `http://localhost:5173`, `http://localhost` e `http://127.0.0.1:5173`.
- **URIs de redirecionamento autorizados:** deixe vazio (o modo popup do GIS não redireciona).
- Use o mesmo `client_id` em `VITE_GOOGLE_CLIENT_ID` (frontend) e `GOOGLE_CLIENT_ID` (API).
- Acesse preferencialmente por `http://localhost:5173`; se a API não for acessada pelo proxy do Vite, inclua a origem do frontend em `CORS_ORIGINS`.

### Scripts disponíveis

```bash
npm --prefix frontend run dev        # servidor de desenvolvimento
npm --prefix frontend run build      # build de produção em frontend/dist
npm --prefix frontend run preview    # pré-visualiza o build
npm --prefix frontend run lint       # ESLint (TypeScript + React Hooks)
npm --prefix frontend run typecheck  # tsc --noEmit
npm --prefix frontend test           # Vitest + Testing Library
```

Variáveis de ambiente do frontend (modelo em `frontend/.env.example`): `VITE_API_BASE_URL`, `VITE_DEV_API_PROXY` e `VITE_GOOGLE_CLIENT_ID`.

## Arquitetura

```text
frontend/ --HTTP--> src/api/ ---> Application Services → Domain + Repository contracts → MongoDB repositories → Atlas ou mongomock local
Streamlit UI / Pages ────────────┘
```

O projeto é um monólito modular. As páginas não acessam o banco diretamente; regras ficam fora do Streamlit e podem ser testadas sem iniciar a aplicação.

A API HTTP em `src/api/` (`create_app` em `src/api/app.py`) expõe os mesmos casos de uso via `ApplicationServices`, com rotas sincronas (`def`) para rodar no threadpool do servidor, validação de ID token do Google (`GOOGLE_CLIENT_ID`) ou perfil local (`X-Local-Profile`), CORS por `CORS_ORIGINS` e fechamento do cache de conexão no shutdown via `get_database.clear()`.

O núcleo Python (`src/config`, `src/database`, `src/domain`, `src/repositories` e `src/services`) não importa Streamlit no topo: a leitura de Secrets é lazy em `src/config/settings.py`, a conexão usa cache thread-safe com `get_database.clear()` em `src/database/connection.py` e o seed local vive em `src/database/local_seed.py`. A camada de apresentação (`app.py`, `app_pages/` e `src/ui/`) continua responsável por telas, navegação e autenticação OIDC. Detalhes em [docs/ARQUITETURA.md](docs/ARQUITETURA.md).

| Camada | Responsabilidade |
|---|---|
| `frontend/` | app web React + Vite + TypeScript: login GIS (`renderButton()`), rotas, shell, busca `⌘K`, tema e consumo de `/api/v1/*` |
| `app_pages/` e `src/ui/` | telas, navegação, componentes e feedback (Streamlit, fallback) |
| `src/api/` | rotas HTTP REST, autenticação Bearer/local, schemas Pydantic e mapeamento de erros |
| `src/services/` | casos de uso e coordenação |
| `src/domain/` | validações, estados e regras puras |
| `src/repositories/` | contratos e adapters de persistência |
| `src/database/` | conexão, índices, seed local e seed de exemplo |
| `src/config/` | configuração, Secrets lazy e modo local |

## Estrutura

```text
app.py                     entrypoint principal do Streamlit
src/app.py                 entrypoint legado mantido para deploys antigos (ver docs/STATUS.md)
app_pages/                 as quatro telas: overview (Hoje), weekly, progress, subjects
src/config/                settings (Secrets lazy + ambiente) e runtime (modo local)
src/api/                   app FastAPI, autenticação, schemas, serialização e routers REST
src/database/              conexão, índices, local_seed e sample_seed
src/ui/                    shell, navegação, barra lateral, autenticação OIDC, estilos e feedback
src/ui/components/         componentes visuais (agenda, balões, diálogo de sessão, gráficos)
src/ui/sections/           blocos de tela (períodos, cartões de disciplina, metas, notas)
src/ui/forms.py            formulários compartilhados entre pop-ups e assistente
src/ui/onboarding.py       boas-vindas, balões, Ajuda e "Primeiros passos"
src/ui/setup_wizard.py     assistente "Montar meu plano"
src/ui/dialog_state.py     garante um pop-up aberto por vez
src/services/              casos de uso
src/domain/                regras testáveis
src/repositories/          interfaces e MongoDB
scripts/                   seed de conta de exemplo
tests/                     testes unitários, AppTest e isolamento do núcleo
docs/                      STATUS.md e ARQUITETURA.md
frontend/                  interface web React + Vite + TypeScript que consome a API /api/v1
.github/workflows/ci.yml   CI: job test (lint, compileall, isolamento, pytest) e job frontend (lint, typecheck, testes, build)
.env.example               modelo de variáveis de ambiente sem segredos
assets/                    identidade visual
```

## Testar

### Python

Instale as dependências de desenvolvimento com `python -m pip install -e ".[api,streamlit,dev]"` (ou `uv pip install --python .venv/bin/python -e ".[api,streamlit,dev]"`; sem a UI, use `".[api,dev]"`). Os mesmos comandos rodam no CI (`.github/workflows/ci.yml`) no job `test` com Python 3.12:

```bash
ruff check .
python -m compileall -q app.py app_pages src scripts tests
python -c "import sys, src.config.settings, src.database.connection, src.database.local_seed, src.services.container, src.api.app; assert 'streamlit' not in sys.modules"
python -m pytest -q
```

Os testes não exigem Google, Secrets ou Atlas. Os testes de interface usam `streamlit.testing.v1.AppTest` no modo local e cobrem a navegação, os pop-ups, o assistente e as boas-vindas. `tests/unit/test_core_decoupling.py` cobre o isolamento do núcleo sem Streamlit, a leitura de settings e o cache/clear do banco local. `tests/unit/test_api.py` cobre a API FastAPI com `TestClient` e `mongomock`, incluindo autenticação local/Google, todos os fluxos REST e o isolamento de `src.api.app` sem carregar Streamlit. A suíte Python tem 165 testes.

### Frontend

```bash
npm --prefix frontend ci
npm --prefix frontend run lint
npm --prefix frontend run typecheck
npm --prefix frontend test
npm --prefix frontend run build
```

Os mesmos passos rodam no job `frontend` do CI com Node 24. A suíte Vitest + Testing Library tem 12 arquivos e 75 testes (auth/GSI, páginas, componentes, foco/`Escape` em camadas e contraste WCAG 1.4.11 dos tokens de tema).

O CI (`.github/workflows/ci.yml`) dispara em `push` para `main` e em `pull_request`, com os jobs `test` (Python 3.12) e `frontend` (Node 24).

## Branches

Estado verificado na base `origin/main` = `ed5c54a` (detalhes e commits exatos em [docs/STATUS.md](docs/STATUS.md)):

```text
main                  produção e fonte de verdade
dev                   branch legada de integração; está 38 commits atrás de main e sem commits exclusivos
local-demo            clone executável sem infraestrutura externa; está 22 commits atrás de main e tem 5 commits exclusivos antigos de merge
```

Fluxo recomendado para novas mudanças:

```bash
git switch main
git pull --ff-only origin main
git switch -c feature/nome-da-mudanca
# implementar e testar
git push -u origin feature/nome-da-mudanca
```

`main` só recebe alterações após revisão e autorização de merge. Antes de reutilizar `dev`, sincronize-a com `main`; depois de cada merge na `main`, a `local-demo` é atualizada por um PR `main → local-demo`. As branches antigas já integradas à `main` foram removidas do remoto; restam apenas `main`, `dev` e `local-demo`.

## Segurança

O Plano identifica usuários por `identity.provider + identity.subject`, não apenas por e-mail. Leituras e escritas privadas são filtradas pelo usuário autenticado, e credenciais ficam fora do código e do histórico Git.
