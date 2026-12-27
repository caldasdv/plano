# Arquitetura do Plano

Documento da arquitetura atual após o desacoplamento do núcleo Python em relação ao Streamlit. O objetivo é manter as regras de negócio independentes da interface para permitir a API HTTP (implementada em `src/api/`) e o frontend web (implementado em `frontend/` com React, Vite e TypeScript) sem reescrever domínio, services ou persistência.

## Visão em camadas

```text
+--------------------------------------------------------------+
| Apresentação                                                 |
| Streamlit: app.py, src/app.py (legado), app_pages/, src/ui/  |
| API HTTP: src/api/ (FastAPI + Pydantic v2)                   |
| Frontend web: frontend/ (React + Vite + TypeScript)          |
+------------------------------+-------------------------------+
                               | chama ApplicationServices
+------------------------------v-------------------------------+
| Aplicação / casos de uso                                     |
| src/services/ (container, user, academic_period, subject,    |
| class_meeting, topic, session, evaluation, report_service)   |
+------------------------------+-------------------------------+
                               | usa contratos e domínio
+------------------------------v-------------------------------+
| Domínio                                                      |
| src/domain/ (regras puras, validações e exceções)            |
+------------------------------+-------------------------------+
                               | implementado por
+------------------------------v-------------------------------+
| Persistência                                                 |
| src/repositories/interfaces/ (Protocols)                     |
| src/repositories/mongodb/repositories.py (MongoDB/mongomock) |
| src/database/ (conexão, índices, seeds)                      |
+--------------------------------------------------------------+
```

A apresentação tem três entradas sobre o mesmo núcleo: a UI Streamlit, a API HTTP em `src/api/` e o frontend web em `frontend/`, que consome a API via `/api/v1/*`. A API pode importar `src/config`, `src/database`, `src/domain` e `src/services`, mas nunca `streamlit` nem `src/ui`; as regras de negócio continuam nos services e no domínio, não nos handlers HTTP. O frontend web não acessa banco nem serviços Python: comunica-se apenas com a API HTTP, mantendo o Streamlit como fallback durante a transição.

O núcleo Python é composto por `src/config/`, `src/database/`, `src/domain/`, `src/repositories/` e `src/services/`. Nenhum módulo dessas pastas faz `import streamlit` no topo. A única leitura dependente do Streamlit no núcleo é lazy: `src/config/settings.py::_load_streamlit_secrets()` tenta importar `streamlit` dentro de `try/except Exception` apenas quando `get_settings()` é chamado, caindo para variáveis de ambiente do processo quando o Streamlit ou os Secrets não estão disponíveis. `src/config/settings.py` não chama `load_dotenv`: ele lê apenas `os.getenv` do processo. O arquivo `.env` é carregado pela camada de apresentação em `src/ui/app_shell.py`, pela API em `src/api/app.py` e pelo script `scripts/seed_sample_account.py` antes de chamar o núcleo.

Pontos do desacoplamento já implementados:

- `src/config/settings.py`: sem `import streamlit` no topo; `_load_streamlit_secrets()` carrega Secrets sob demanda com fallback para `{}`. Precedência preservada: `mongodb.uri` → `MONGODB_URI` dos Secrets → `MONGODB_URI` do ambiente; banco: `mongodb.database` → `MONGODB_DATABASE` dos Secrets → `MONGODB_DATABASE` do ambiente → `plano_estudos`. Sem URI, lança `RuntimeError("MONGODB_URI não foi configurada nos Secrets ou no ambiente.")`. O módulo lê somente variáveis de ambiente do processo (`os.getenv`) e não carrega `.env`; o carregamento do `.env` acontece em `src/ui/app_shell.py`, em `src/api/app.py` e em `scripts/seed_sample_account.py`.
- `src/database/connection.py`: sem `@st.cache_resource`; usa cache em processo com `threading.Lock()` e `get_database.clear()`. A função mantém `get_settings` e `MongoClient` importados no nível do módulo (contratos usados pelos testes com `monkeypatch`) e fecha o `MongoClient` em cache no `clear()` com `try/except Exception`.
- `src/database/local_seed.py`: `seed_local_database(database)` extraído da conexão, idempotente (retorna se já há usuários) e responsável pelo mês de demonstração do modo local.
- `src/services/container.py`: `ApplicationServices` agrega os services e `get_application_services()` compõe tudo sobre `get_database()`. Somente a conexão de banco fica em cache; os services são recriados a cada chamada para evitar instâncias antigas após hot reload/deploy.

## Mapa de diretórios e responsabilidades

```text
app.py                          entrypoint principal do Streamlit
src/app.py                      entrypoint legado mantido para deploys antigos (ver docs/STATUS.md)
app_pages/                      páginas Streamlit: overview (Hoje), weekly (Semana),
                                progress (Progresso), subjects (Disciplinas)
src/config/
  runtime.py                    is_local_mode() (PLANO_LOCAL_MODE) e is_local_auth_enabled() (PLANO_LOCAL_AUTH)
  settings.py                   Settings e get_settings() com Secrets lazy + ambiente
src/database/
  connection.py                 get_database() com cache thread-safe e clear()
  indexes.py                    ensure_indexes(database) e migração de índices legados
  local_seed.py                 seed_local_database(database) do modo local
  sample_seed.py                seed_sample_semester(...) para scripts/seed_sample_account.py
src/domain/                     regras puras: academic_period_rules, class_meeting_rules,
                                evaluation_rules, onboarding_rules, session_rules,
                                subject_rules, topic_rules, exceptions
src/repositories/
  interfaces/repositories.py    Protocols dos repositórios
  mongodb/repositories.py       implementações MongoDB/mongomock
src/services/
  container.py                  ApplicationServices e get_application_services()
  *_service.py                  casos de uso por domínio
  report_service.py             funções puras de relatórios e metas adaptativas
src/api/
  app.py                        create_app(), lifespan com get_database.clear(), CORS e routers
  dependencies.py               get_services, identidade (Bearer/local) e usuário atual
  auth.py                       validação de ID token Google e perfis locais demo/empty
  errors.py                     handlers centralizados 404/409/400
  schemas.py                    schemas Pydantic v2 de entrada e saída
  serialization.py              parse_object_id e serialização de documentos MongoDB
  routers/                      health, users, academic_periods, subjects, class_meetings,
                                topics, sessions, evaluations e reports
src/ui/
  app_shell.py                  configuração do app, tema, navegação e login
  auth.py                       integração OIDC/Streamlit e identidade local
  navigation.py                 quatro lugares fixos do app
  context.py                    carregamento de contexto/sessões/disciplinas na UI
  sidebar.py                    conta, tema, ajuda, sair e diálogos globais
  forms.py                      formulários compartilhados
  onboarding.py                 boas-vindas, balões, Ajuda e Primeiros passos
  setup_wizard.py               assistente "Montar meu plano"
  dialog_state.py               um pop-up aberto por vez
  feedback.py                   erros e mensagens de sucesso/desfazer
  styles.py                     CSS global
  components/                   componentes visuais (agenda, gráficos, sessão etc.)
  sections/                     blocos de tela (períodos, cartões de disciplina,
                                metas, notas)
frontend/                       frontend web (React + Vite + TypeScript + Tailwind +
                                TanStack Query) consumindo /api/v1/*
  src/api/                      client HTTP, endpoints, queries e tipos da API
  src/auth/                     contexto de autenticação Google/local e GSI (botão oficial renderButton() em googleGsi.ts)
  src/components/               shell, busca global, modais, popovers e UI base
  src/pages/                    telas Hoje, Semana, Progresso, Disciplinas e Login
  src/styles/                   tokens e estilos globais (tokens.test.ts verifica contraste WCAG 1.4.11)
  src/theme/                    alternância de tema claro/escuro persistido na conta
  src/utils/                    datas, formatação, agenda, foco/pilha LIFO de Escape em useDialogFocus.ts
  index.html                    inicialização síncrona do tema escuro sem FOUC
  src/test/                     mocks de fetch e utilitários de teste (Vitest)
  package.json                  scripts dev, build, lint, typecheck e test
scripts/seed_sample_account.py  carga/remoção manual de semestre de exemplo no Atlas
assets/                         identidade visual
tests/unit/                     testes de domínio, services, repositórios, gráficos,
                                AppTest e isolamento do núcleo
docs/                           STATUS.md e ARQUITETURA.md
.github/workflows/ci.yml        gatilho push em main + pull_request; jobs test (Python 3.12:
                                lint, compileall, isolamento, pytest) e frontend (Node 24:
                                npm ci, lint, typecheck, Vitest, build)
```

## Fronteira entre núcleo e apresentação

**Regra de dependência:** a apresentação pode importar o núcleo; o núcleo nunca importa a apresentação nem Streamlit no topo.

- **Núcleo Python:** `src/config`, `src/database`, `src/domain`, `src/repositories`, `src/services`. Recebe dados primitivos/dicionários, valida através do domínio, coordena casos de uso e persiste via repositórios. Deve poder ser importado e testado sem Streamlit instalado; a checagem de CI garante `'streamlit' not in sys.modules` depois de importar `settings`, `connection`, `local_seed`, `container` e `src.api.app`.
- **Apresentação Streamlit:** `app.py`, `src/app.py`, `app_pages/`, `src/ui/`. Cuida de layout, navegação, estado de sessão do Streamlit, diálogos, upload de feedback visual, autenticação OIDC do Streamlit e coleta de identidade (`get_current_identity`). Páginas não acessam coleções do MongoDB diretamente; chamam `ApplicationServices`.
- **API HTTP:** `src/api/`. Rotas sincronas (`def`) sobre `ApplicationServices` para rodarem no threadpool sem bloquear o event loop do FastAPI. Injeta o usuário via identidade Google (Bearer ID token validado com `GOOGLE_CLIENT_ID`) ou local (`X-Local-Profile: demo|empty` com `PLANO_LOCAL_MODE`/`PLANO_LOCAL_AUTH`). Mapeia exceções de domínio em `errors.py`: `EntityNotFoundError` → 404, `DuplicateSubjectError` e `DuplicateAcademicPeriodError` → 409, `ValueError` → 400; o handler de `SessionConflictError` → 409 está registrado para uso futuro, mas atualmente `SessionService` e `ClassMeetingService` lançam `ValueError` em conflitos, retornando `400`. Fecha o cache de conexão no shutdown com `get_database.clear()`. CORS vem de `CORS_ORIGINS`, que falha no startup com `ValueError` se contiver `"*"` (allow_credentials habilitado).
- **Frontend web:** `frontend/`. Aplicação React + Vite + TypeScript com Tailwind e TanStack Query que consome `/api/v1/*` via HTTP e autentica com ID token Google pelo botão oficial `renderButton()` do Google Identity Services em modo popup (`frontend/src/auth/googleGsi.ts`) ou modo local da API. Cuida de layout, rotas (`/hoje`, `/semana`, `/progresso`, `/disciplinas`, `/login`), cache de dados, tema escuro persistido na conta com inicialização síncrona sem FOUC em `frontend/index.html` e interações acessíveis (foco e pilha LIFO de `Escape` entre camadas sobrepostas em `frontend/src/utils/useDialogFocus.ts`), com contraste WCAG 1.4.11 coberto por `frontend/src/styles/tokens.test.ts`. Não duplica regras de negócio nem acessa MongoDB; variáveis `VITE_*` ficam em `.env`/`.env.*` locais ignorados pelo git, com `.env.example` versionado. O Streamlit permanece como fallback durante a transição.
- **Configuração e segredos:** o núcleo lê apenas o ambiente do processo via `os.getenv` (não chama `load_dotenv`; o `.env` é carregado por `src/ui/app_shell.py`, `src/api/app.py` e `scripts/seed_sample_account.py`) e, quando rodando dentro do Streamlit, usa os Secrets via helper lazy. Em produção Streamlit Community Cloud, `requirements.txt` continua sendo a fonte de runtime; para desenvolvimento/empacotamento, `pyproject.toml` separa `dependencies` do núcleo dos extras `streamlit`, `api` e `dev`.

Direção permitida:

```text
frontend/                      --HTTP-->  src/api/
app_pages/ e src/ui/  --->  src/services/  --->  src/domain/
src/api/             --->         |                  |
                                  +--->  src/repositories/  --->  src/database/
```

Direções proibidas: `src/services` importando `src/ui`/Streamlit; `src/repositories` ou `src/domain` importando Streamlit ou UI; `src/api` importando Streamlit ou `src/ui`; páginas Streamlit acessando `pymongo`/coleções diretamente; `frontend/` acessando banco, services Python ou Streamlit diretamente.

## API HTTP (FastAPI)

A camada HTTP é montada por `src/api/app.py` (`create_app()` e `app = create_app()`):

- carrega `.env` da raiz com `load_dotenv` antes de ler `CORS_ORIGINS`;
- usa `lifespan` para chamar `get_database.clear()` no encerramento;
- registra os exception handlers centralizados e inclui os routers de saúde (`/health`, `/health/ready`), conta/onboarding (`/api/v1/me`), períodos, disciplinas, grade de aulas, tópicos (`/api/v1/subjects/{subject_id}/topics`), sessões, avaliações e relatórios/metas adaptativas;
- mantém contratos Pydantic v2 em `src/api/schemas.py` e conversão de documentos MongoDB em `src/api/serialization.py`;
- respeita o comportamento do núcleo quando não há período atual: listagens de tópicos e avaliações retornam `[]` e criações retornam `400` via service.

Comandos de execução local:

```bash
uv pip install --python .venv/bin/python -e ".[api,dev]"
PLANO_LOCAL_MODE=true .venv/bin/python -m uvicorn src.api.app:app --reload
# Swagger: http://127.0.0.1:8000/docs
```

## Frontend web e próximos passos

O frontend web em React + Vite + TypeScript + Tailwind + TanStack Query já está implementado em `frontend/`, consome `/api/v1/*`, autentica pelo botão oficial `renderButton()` do Google Identity Services (`frontend/src/auth/googleGsi.ts`), inicializa o tema escuro sem FOUC (`frontend/index.html`) e cobre as telas atuais (`Hoje`, `Semana`, `Progresso`, `Disciplinas`) além do login Google/local, sem duplicar regras de negócio no cliente. O Streamlit segue disponível como fallback durante a transição. O frontend tem lint, typecheck, testes com Vitest e build validados no job `frontend` (Node 24) do CI, disparado em `push` para `main` e em `pull_request`, ao lado do job `test` (Python 3.12).

A camada de API HTTP cobre os casos de uso atuais do núcleo com autenticação Google/local e testes com `TestClient`/`mongomock`. O que ainda falta:

1. **Contratos das operações ausentes no núcleo:** `update`/`delete` de tópicos e avaliações, `delete`/arquivamento de disciplinas e `update` de períodos acadêmicos dependem primeiro de novos métodos em `src/services`/`src/repositories`; depois podem ganhar rotas na API e, em seguida, edição/exclusão nas telas do frontend sem duplicar regras no handler nem no cliente.
2. **Paginação e filtros:** listagens de períodos, disciplinas, tópicos, sessões e avaliações ainda retornam todos os documentos; adicionar `skip`/`limit` e filtros antes de volume maior.
3. **Sessão própria da API (opcional):** hoje a API aceita Bearer ID token do Google validado a cada requisição ou perfil local; emissão/renovação de sessão própria (refresh token) e papéis/permissões ficam para uma fase posterior.
4. **Observabilidade e testes de integração:** ampliar os testes de API para MongoDB real em CI quando houver serviço disponível, além dos testes unitários com mongomock já existentes, e avaliar testes end-to-end do frontend em navegador real.
