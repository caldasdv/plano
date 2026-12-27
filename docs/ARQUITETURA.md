# Arquitetura do Plano

Documento da arquitetura atual após o desacoplamento do núcleo Python em relação ao Streamlit. O objetivo é manter as regras de negócio independentes da interface para permitir uma futura API HTTP e um novo front em React/JS sem reescrever domínio, services ou persistência.

## Visão em camadas

```text
+--------------------------------------------------------------+
| Apresentação (Streamlit)                                     |
| app.py, src/app.py (legado), app_pages/, src/ui/             |
| telas, navegação, diálogos, estilos, autenticação OIDC       |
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

O núcleo Python é composto por `src/config/`, `src/database/`, `src/domain/`, `src/repositories/` e `src/services/`. Nenhum módulo dessas pastas faz `import streamlit` no topo. A única leitura dependente do Streamlit no núcleo é lazy: `src/config/settings.py::_load_streamlit_secrets()` tenta importar `streamlit` dentro de `try/except Exception` apenas quando `get_settings()` é chamado, caindo para variáveis de ambiente do processo quando o Streamlit ou os Secrets não estão disponíveis. `src/config/settings.py` não chama `load_dotenv`: ele lê apenas `os.getenv` do processo. O arquivo `.env` é carregado pela camada de apresentação em `src/ui/app_shell.py` e pelo script `scripts/seed_sample_account.py` antes de chamar o núcleo.

Pontos do desacoplamento já implementados:

- `src/config/settings.py`: sem `import streamlit` no topo; `_load_streamlit_secrets()` carrega Secrets sob demanda com fallback para `{}`. Precedência preservada: `mongodb.uri` → `MONGODB_URI` dos Secrets → `MONGODB_URI` do ambiente; banco: `mongodb.database` → `MONGODB_DATABASE` dos Secrets → `MONGODB_DATABASE` do ambiente → `plano_estudos`. Sem URI, lança `RuntimeError("MONGODB_URI não foi configurada nos Secrets ou no ambiente.")`. O módulo lê somente variáveis de ambiente do processo (`os.getenv`) e não carrega `.env`; o carregamento do `.env` acontece em `src/ui/app_shell.py` e em `scripts/seed_sample_account.py`.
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
scripts/seed_sample_account.py  carga/remoção manual de semestre de exemplo no Atlas
assets/                         identidade visual
tests/unit/                     testes de domínio, services, repositórios, gráficos,
                                AppTest e isolamento do núcleo
docs/                           STATUS.md e ARQUITETURA.md
.github/workflows/ci.yml        lint, compileall, checagem de isolamento e pytest
```

## Fronteira entre núcleo e apresentação

**Regra de dependência:** a apresentação pode importar o núcleo; o núcleo nunca importa a apresentação nem Streamlit no topo.

- **Núcleo Python:** `src/config`, `src/database`, `src/domain`, `src/repositories`, `src/services`. Recebe dados primitivos/dicionários, valida através do domínio, coordena casos de uso e persiste via repositórios. Deve poder ser importado e testado sem Streamlit instalado; a checagem de CI garante `'streamlit' not in sys.modules` depois de importar `settings`, `connection`, `local_seed` e `container`.
- **Apresentação Streamlit:** `app.py`, `src/app.py`, `app_pages/`, `src/ui/`. Cuida de layout, navegação, estado de sessão do Streamlit, diálogos, upload de feedback visual, autenticação OIDC do Streamlit e coleta de identidade (`get_current_identity`). Páginas não acessam coleções do MongoDB diretamente; chamam `ApplicationServices`.
- **Configuração e segredos:** o núcleo lê apenas o ambiente do processo via `os.getenv` (não chama `load_dotenv`; o `.env` é carregado por `src/ui/app_shell.py` e `scripts/seed_sample_account.py`) e, quando rodando dentro do Streamlit, usa os Secrets via helper lazy. Em produção Streamlit Community Cloud, `requirements.txt` continua sendo a fonte de runtime; para desenvolvimento/empacotamento, `pyproject.toml` separa `dependencies` do núcleo, extra `streamlit` e extra `dev`.

Direção permitida:

```text
app_pages/ e src/ui/  --->  src/services/  --->  src/domain/
                                  |
                                  +--->  src/repositories/  --->  src/database/
```

Direções proibidas: `src/services` importando `src/ui`/Streamlit; `src/repositories` ou `src/domain` importando Streamlit ou UI; páginas Streamlit acessando `pymongo`/coleções diretamente.

## Próxima fase recomendada: API HTTP + front React/JS

Pré-requisitos já atendidos: regras fora do Streamlit, `ApplicationServices` como ponto único de composição, repositórios atrás de Protocols, settings independentes do Streamlit e modo local com mongomock. O que ainda falta antes de expor a API com segurança:

1. **Autenticação independente do Streamlit:** substituir a dependência de `st.user`/`st.login`/`st.logout` por validação OIDC/JWT no backend (ex.: provedor Google emitindo ID token, validação de assinatura/issuer/audience e extração de `sub`/`email`/`name`), mantendo `identity.provider + identity.subject` como chave estável. A UI Streamlit pode continuar existindo como cliente dessa camada.
2. **Camada de API (ex.: FastAPI):** criar um módulo de transporte (por exemplo `src/api/`) que exponha endpoints REST sobre `get_application_services()`, sem mover regras de negócio para os handlers. Usar schemas Pydantic na borda para entrada/saída e mapear exceções de domínio (`ValueError`, `DuplicateSubjectError`, `DuplicateAcademicPeriodError`, `EntityNotFoundError`) para respostas HTTP coerentes.
3. **Contexto de requisição e dependências:** trocar o cache global por injeção de dependência por aplicação/processo (o `get_database()` com `clear()` pode ser reutilizado no início e nos testes, mas a API deve fechar o `MongoClient` no encerramento). Definir injeção do usuário autenticado a partir do token validado.
4. **Contratos e paginação:** formalizar contratos de resposta e adicionar paginação/filtros nas listagens antes de conectar um front com volume maior de dados. Cobrir os fluxos que hoje só existem na UI (ex.: onboarding completo, métricas e plano adaptativo) com endpoints próprios.
5. **Novo front em React/JS:** consumir a API via HTTP, mantendo o Streamlit como fallback durante a transição. Telas atuais (`Hoje`, `Semana`, `Progresso`, `Disciplinas`) podem ser recriadas chamando os mesmos casos de uso; nenhuma regra de negócio precisa ser duplicada ou reescrita no cliente.
6. **CI e observabilidade da nova fase:** manter os mesmos quatro gates atuais (Ruff, `compileall`, checagem de isolamento do núcleo sem Streamlit e `pytest`), acrescentando testes da API (com `TestClient` e mongomock) e testes do contrato de autenticação.

Ordem sugerida: (a) congelar contratos do `ApplicationServices` com testes; (b) criar API FastAPI com autenticação JWT/OIDC e testes; (c) adicionar paginação/contratos onde necessário; (d) migrar o front para React/JS tela por tela; (e) só então avaliar aposentar `src/ui`/Streamlit e o entrypoint legado `src/app.py`.
