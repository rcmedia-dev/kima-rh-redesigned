# Implementação de Base de Dados — Kima RH (Offline-first, SQLite + Sync, Multi-tenant)

> **Decisão atual (2026-12-17): sem persistência local.** O snapshot em
> `localStorage` e o espelho SQLite da camada `src/lib/db/` foram removidos.
> A app usa **só o Supabase** como fonte de verdade (web e desktop): o estado
> em memória (`src/lib/appState.ts`) nasce vazio e os hooks `useRemote*`
> hidratam-no a partir da BD. O texto abaixo é o plano histórico
> offline-first e já não descreve o comportamento atual.

> Documento de arquitetura e plano de implementação.
> Âmbito: versão **Desktop (Tauri v2)** com **SQLite local** e sincronização com a **BD online**, e versão **Web** com a **BD online como fonte de verdade**.

---

## 1. Objetivo

- **Desktop (Tauri v2)**: funcionar **offline-first**, usando **SQLite** como fonte de verdade local para leitura/escrita.
- **Web**: funcionar **online-first**, usando a **BD online** como fonte de verdade.
- **Sincronização**: quando há internet, o desktop sincroniza com a BD online, enviando alterações locais e recebendo alterações remotas.
- **Multi-tenant**: todos os dados são isolados por `tenant_id` (empresa/organização).

---

## 2. Estado atual do projeto

| Aspeto | Estado atual | Impacto |
|---|---|---|
| Persistência | Desktop: SQLite (`@tauri-apps/plugin-sql`) via `src/lib/db/hrRepository.ts`; Web: ainda arrays mock em memória | Desktop já sobrevive ao fecho; web fica para a fase de sync |
| IDs | UUID (`crypto.randomUUID()`) em `src/lib/id.ts` | Sem colisões entre dispositivos |
| Relações | `PayrollEntry.employeeId` (UUID) | Renomear o funcionário não quebra a folha |
| Contadores | `department.employees`, `role.employees` guardados | Dessincronizam |
| Login | `localStorage` | Inseguro, não sincroniza |
| Escritas | `HrProvider` (`src/store/hr.tsx`) → repositório local + outbox | UI desacoplada da persistência |
| Backend | **Appwrite** (Fra cloud), base `kima_rh`; script `npm run db:setup` | Provisionamento remoto bloqueado: a API key não tem `collections.write`/`documents.*` |
| Tauri | v2 + `tauri-plugin-sql` (SQLite); `.exe` + instalador NSIS com toolchain GNU | Build MSVC ainda não disponível (requer admin) |

### 2.1 Estado da implementação (Fase 1)

Concluído:

- Esquema local em `src-tauri/migrations/0001_init.sql` (employees, payroll_entries, departments, roles, outbox, sync_state, sync_log) com `tenant_id`, `version`, `updated_at`, `deleted_at`.
- Plugin SQLite registado em `src-tauri/src/lib.rs` + capability `sql:default` **e `sql:allow-execute`** (o `sql:default` só permite `load`/`select`/`close`; sem `execute` as escritas falham com “not allowed”).
- Cliente e repositório: `src/lib/db/client.ts`, `src/lib/db/hrRepository.ts` (CRUD, soft-delete, seed e outbox).
- `HrProvider` carrega do SQLite no desktop, semeia na primeira execução e persiste todas as ações.
- **Verificado no `.exe`**: base em `%APPDATA%\com.kima.rh\kima.db`, 7 tabelas + `_sqlx_migrations`; 6 funcionários e 6 lançamentos semeados; ao reabrir, os dados são carregados da BD (versões mantêm-se em 1, sem nova seed).
- Script idempotente de provisionamento Appwrite: `scripts/appwrite-setup.mjs` (`npm run db:setup`), com tenant/equipa `kima-demo` e seed dos 6 funcionários + 6 lançamentos.
- Cliente Appwrite para a web: `src/lib/appwrite/client.ts` (sem API key no bundle).

Pendente / bloqueado:

- A API key fornecida só tem `databases.read/write`, `teams.read`, `users.read`, `storage.read`, `functions.read`. Falta `collections.read/write`, `attributes.read/write`, `indexes.read/write`, `documents.read/write` — sem isso o `db:setup` não cria coleções. **Ação:** editar a chave no Appwrite Console (Project → Overview → API keys → Scopes) e voltar a correr `npm run db:setup`.
- O plano free permite **1 base de dados**; o script já reutiliza `kima_rh` em vez de tentar criar outra.
- Adaptador web (Appwrite) no `HrProvider` e motor de sync (push/pull/merge) — Fase 3.
- Migrar Departments/Roles/Leave para os repositórios.


---

## 3. Arquitetura

```
┌───────────────────────────── Desktop (Tauri) ─────────────────────────────┐
│  React UI  ──►  Repositórios  ──►  SQLite local (fonte de verdade da UI)   │
│                      │                                                    │
│                      ▼                                                    │
│               Outbox / change log  ──►  Sync Engine  ──►  API online      │
│                                              │                            │
│                                       estado de sync / conflitos          │
└───────────────────────────────────────────────────────────────────────────┘

┌───────────────────────────── Web (browser) ───────────────────────────────┐
│  React UI  ──►  Repositórios (adaptador HTTP)  ──►  API  ──►  BD online   │
└───────────────────────────────────────────────────────────────────────────┘
```

### Stack recomendada

- **SQLite**: `@tauri-apps/plugin-sql` (sqlx) no MVP.
- **HTTP**: `tauri-plugin-http` (evita CORS da WebView).
- **Segredos**: `tauri-plugin-keyring` / Stronghold (nunca `localStorage`).
- **Camada de dados**: repositórios TS + hooks React; componentes deixam de usar `MOCK_*`.
- **Encriptação da BD (fase posterior)**: `rusqlite` + `bundled-sqlcipher` (o plugin-sql não traz SQLCipher).

### Abstração de repositórios

```
Repositórios (interface comum)
├── HttpRepository    → Web (API online, fonte de verdade)
└── SqliteRepository  → Desktop (SQLite + outbox + sync)
```

Os componentes React são iguais nas duas versões; muda apenas o adaptador.

---

## 4. Multi-tenancy

### Regra base

- **Todas** as tabelas de domínio têm `tenant_id`.
- O servidor **nunca confia** no `tenant_id` do cliente: deriva-o da **sessão/membership** autenticada.
- Um utilizador pode pertencer a **vários tenants**, com papéis diferentes em cada um.

### Modelo online (schema partilhado + RLS)

```sql
tenants (
  id UUID PRIMARY KEY,
  name TEXT NOT NULL,
  slug TEXT UNIQUE NOT NULL,
  status TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL
)

users (
  id UUID PRIMARY KEY,
  email TEXT NOT NULL,
  name TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL
)

memberships (
  user_id UUID NOT NULL REFERENCES users(id),
  tenant_id UUID NOT NULL REFERENCES tenants(id),
  role TEXT NOT NULL CHECK (role IN ('admin','employee')),
  PRIMARY KEY (user_id, tenant_id)
)
```

- Unicidade **por tenant**, não global:
  - `UNIQUE (tenant_id, email)` em `employees`
  - `UNIQUE (tenant_id, name)` em `departments` / `roles`
- Índices compostos: `(tenant_id, updated_at)`, `(tenant_id, deleted_at)`.
- **Row-Level Security (RLS)** no Postgres/Supabase para isolamento.

### Autenticação e sessão

- Login devolve os tenants do utilizador + papel em cada um.
- Sessão guarda `active_tenant_id` + role desse tenant.
- **Seletor de tenant** na UI, com troca de contexto.
- Token/JWT inclui `sub`, `tenant_id` ativo e `role` (ou token por tenant).
- API: `tenant_id` vem do token/contexto (ex.: `X-Tenant-Id` validado contra `memberships`), nunca do body.

### SQLite local — estratégia

**Recomendado: 1 BD por tenant** (`kima-{tenantId}.db`).

| Opção | Prós | Contras |
|---|---|---|
| **1 BD por tenant** ✅ | Isolamento forte; queries simples; sem risco de esquecer filtro | Várias BDs; gestão de ficheiros |
| 1 BD com `tenant_id` | Uma só BD | Fácil esquecer filtro → fuga entre tenants |

Como o SQLite local **não tem RLS**, a separação física é a mais segura. O `tenant_id` continua nos registos para o sync.

### Sync multi-tenant

- Endpoints scoped: `GET /t/{tenant}/sync/changes`, `POST /t/{tenant}/sync/push` (ou header validado).
- **Cursor e outbox por tenant**.
- `push` envia `tenant_id`; servidor **rejeita** IDs de outro tenant.
- **Trocar de tenant**: fechar BD/sync atual, abrir a do novo tenant, ressincronizar.
- Conflitos resolvidos **dentro do tenant**; nunca há merge entre tenants.

---

## 5. Modelo de dados local (SQLite)

### 5.1 Colunas comuns de sincronização

```sql
id            TEXT PRIMARY KEY,           -- UUIDv7 gerado no cliente
tenant_id     TEXT NOT NULL,
created_at    TEXT NOT NULL,              -- ISO8601 UTC
updated_at    TEXT NOT NULL,              -- ISO8601 UTC
deleted_at    TEXT,                       -- soft delete (tombstone)
version       INTEGER NOT NULL DEFAULT 1, -- concorrência otimista
origin_device TEXT,                       -- dispositivo da última escrita
server_seq    INTEGER                     -- última sequência do servidor
```

### 5.2 Tabelas de controlo

```sql
CREATE TABLE outbox (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  client_change_id TEXT NOT NULL UNIQUE,   -- idempotência
  tenant_id        TEXT NOT NULL,
  entity           TEXT NOT NULL,
  entity_id        TEXT NOT NULL,
  op               TEXT NOT NULL CHECK (op IN ('upsert','delete')),
  payload          TEXT NOT NULL,          -- JSON do registo
  base_version     INTEGER,
  created_at       TEXT NOT NULL,
  attempts         INTEGER NOT NULL DEFAULT 0,
  last_error       TEXT,
  UNIQUE (tenant_id, entity, entity_id, op)
);

CREATE TABLE sync_state (
  tenant_id TEXT NOT NULL,
  key       TEXT NOT NULL,
  value     TEXT,
  PRIMARY KEY (tenant_id, key)
); -- device_id, last_pull_seq, last_sync_at, schema_version

CREATE TABLE sync_log (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  tenant_id TEXT NOT NULL,
  at        TEXT NOT NULL,
  direction TEXT,   -- push | pull
  status    TEXT,   -- ok | error | conflict
  detail    TEXT
);
```

### 5.3 Tabelas de domínio (normalizadas)

```sql
CREATE TABLE departments (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  name TEXT NOT NULL,
  manager_employee_id TEXT,          -- NULL = "Por definir"
  budget REAL NOT NULL DEFAULT 0,
  status TEXT NOT NULL CHECK (status IN ('Ativo','Inativo')),
  description TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT,
  version INTEGER NOT NULL DEFAULT 1,
  origin_device TEXT,
  server_seq INTEGER
);
CREATE UNIQUE INDEX ux_departments_tenant_name ON departments (tenant_id, name);

CREATE TABLE roles (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  name TEXT NOT NULL,
  department_id TEXT,                -- NULL quando scope = 'any'
  scope TEXT NOT NULL CHECK (scope IN ('department','any')) DEFAULT 'department',
  level TEXT NOT NULL CHECK (level IN ('Júnior','Pleno','Sénior')),
  salary REAL NOT NULL DEFAULT 0,
  status TEXT NOT NULL CHECK (status IN ('Ativo','Inativo')),
  description TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT,
  version INTEGER NOT NULL DEFAULT 1,
  origin_device TEXT,
  server_seq INTEGER
);

CREATE TABLE employees (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  phone TEXT NOT NULL DEFAULT '',
  location TEXT NOT NULL DEFAULT '',
  department_id TEXT,                -- NULL = "Por definir"
  role_id TEXT,                      -- NULL = "Por definir"
  salary REAL NOT NULL DEFAULT 0,    -- salário base mensal (AOA) — referência da folha
  status TEXT NOT NULL CHECK (status IN ('Ativo','Inativo')),
  join_date TEXT NOT NULL,
  contract TEXT NOT NULL CHECK (contract IN ('Efetivo','Contrato','Estágio')),
  notes TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT,
  version INTEGER NOT NULL DEFAULT 1,
  origin_device TEXT,
  server_seq INTEGER
);
CREATE UNIQUE INDEX ux_employees_tenant_email ON employees (tenant_id, email);
CREATE INDEX ix_employees_tenant_updated ON employees (tenant_id, updated_at);
```

Equivalentes para:

- `attendance` (`employee_id`, `department_id`, `date`, `entry`, `exit`, `status`, `notes`)
- `shifts` (`name`, `shift`, `department_id`, `status`, `notes`) + `shift_days` (ou JSON)
- `events` (`title`, `type`, `date`, `start_time`, `end_time`, `location`, `responsible_employee_id`, `participants`, `status`, `description`)
- `leave_requests` (`employee_id`, `department_id`, `type`, `start_date`, `end_date`, `status`, `reason`)
- `payroll_entries` (`employee_id`, `role_id`, `department_id`, `salary`, `allowances`, `deductions`, `status`, `notes`, `period`)
- `users` (cache local de autenticação)
- `settings` (chave/valor local)

### 5.4 Correções ao modelo atual

- **Remover contadores** (`employees`, `roles`) das tabelas sincronizadas → calcular por `COUNT(*)`/JOIN.
- **“Por definir”** = `NULL` (não string mágica). A UI mostra “Por definir”.
- **Cargo “qualquer departamento”** = `scope='any'` + `department_id NULL` (distinto de “por definir”).
- Relações por **FKs** (`employee_id`, `department_id`, `role_id`), nunca por nome.

---

## 6. Fluxo offline-first

1. **Arranque**: abrir/criar BD do tenant (`appDataDir/kima-{tenantId}.db`), aplicar migrações (`PRAGMA user_version`), ativar:
   - `journal_mode=WAL`
   - `foreign_keys=ON`
   - `busy_timeout=5000`
2. **Leituras**: a UI lê **sempre** do SQLite.
3. **Escritas** (transação):
   - `INSERT/UPDATE` da linha (`updated_at`, `version`, `origin_device`);
   - `INSERT` no `outbox` (upsert coalescido);
   - commit.
4. **Sync** em background quando há rede.
5. **UI**: indicador Online/Offline, “N alterações por sincronizar”, “Última sincronização”, botão “Sincronizar agora”.

**Gatilhos de sync:** arranque, após cada escrita (debounce 2–5 s), a cada 60 s enquanto online, evento `online`, foco da janela, botão manual. Um **mutex** garante um só sync em curso.

---

## 7. Protocolo de sincronização

### 7.1 API mínima

```
POST /auth/login
GET  /t/{tenant}/sync/changes?cursor=<seq>&limit=500
     -> { changes:[{entity,id,op,data,seq,version}], next_cursor, has_more }
POST /t/{tenant}/sync/push
     { device_id, changes:[{client_change_id,entity,id,op,base_version,data,updated_at}] }
     -> [{ client_change_id, status:'applied'|'conflict'|'rejected', server_version, server_record, seq }]
```

- **Cursor = `seq` monotónico do servidor** (nunca timestamps — evita problemas de relógio).
- **Idempotência** via `client_change_id`.
- **Transações** por lote no cliente e no servidor.

### 7.2 Bootstrap (primeira execução)

- BD local vazia → `GET .../sync/changes?cursor=0` paginado (ou `/snapshot`) e inserir em transação; guardar `last_pull_seq`.
- BD com dados → sync normal (merge).
- Ação manual “Repor e ressincronizar”.

### 7.3 Ciclo

```
1. lock()
2. push(outbox)         // lotes de 100–500, idempotentes
3. pull(last_pull_seq)  // paginado até has_more=false
4. aplicar pull em transação + atualizar last_pull_seq
5. se outbox ficou com novos itens -> repetir push
6. unlock() / registar sync_log
```

### 7.4 Merge e conflitos

- Inserções com UUID: sem conflito.
- Updates: `version` esperada (`base_version`); igual → aplica e incrementa; diferente → conflito.
- Deletes: `deleted_at` (tombstone); nunca `DELETE` físico antes de todos sincronizarem.

| Entidade | Política |
|---|---|
| `departments`, `roles`, `events` | LWW com `version` (`updated_at` + `device_id` como desempate) |
| `employees` (contactos/notas) | LWW por campo; `department_id`/`role_id` LWW |
| `attendance` | LWW / append-only |
| `leave_requests` (aprovações) | **Servidor autoritativo** |
| `payroll_entries` | **Servidor autoritativo** (ou online-only) |
| `users`/permissões | **Servidor autoritativo** |

Conflitos não resolvidos automaticamente → ecrã **“Conflitos”** para o admin decidir (guardando ambos os valores).

---

## 8. Correções à ideia inicial (“adicionar só o que falta”)

| Problema | Porquê | Correção |
|---|---|---|
| Só inserir | Edições/eliminações nunca propagam | Outbox com `upsert` + tombstones |
| IDs numéricos | Dois dispositivos criam `id=7` diferentes | **UUIDv7** gerado no cliente |
| Relações por nome | Renomear quebra tudo | FKs por `id` |
| Contadores guardados | Ficam errados após sync | Derivar por query |
| “Fonte de verdade” ambígua | Dois lados divergem | Autoridade por entidade |
| Relógio dos dispositivos | `updated_at` inconsistente | Cursor por `seq`; desempate por `device_id` |
| Eliminações | Registos “ressuscitam” | Soft delete + filtro `deleted_at IS NULL` |
| Multi-tenant | Fuga de dados entre empresas | `tenant_id` + RLS + BD por tenant no desktop |

---

## 9. Plano por fases

### Fase 0 — Decisões (1–2 dias)
- Backend online: Supabase/Postgres, API Node/Nest, etc.
- Autenticação (JWT/OAuth) e modelo `tenants`/`memberships`.
- Política de conflitos; `payroll` online-only?
- Encriptação em repouso (dados de RH).

### Fase 1 — Fundação SQLite (3–5 dias)
- `@tauri-apps/plugin-sql` + `tauri-plugin-http`; plugins e capabilities.
- Migrações (`src-tauri/migrations/0001_init.sql`, `0002_seed.sql`).
- `src/lib/db/client.ts` (abrir BD, pragmas, migrações).
- Repositórios por entidade com CRUD transacional.
- UUIDv7 (`crypto.randomUUID()` ou lib `uuidv7`).
- Migrar componentes de `MOCK_*` para hooks/repositórios (Employees, Departments, Roles primeiro).
- **BD por tenant** + tenant “default” para os mocks.

### Fase 2 — Outbox e escrita local (2–3 dias)
- `withOutbox()`: linha + outbox na mesma transação.
- Coalescer alterações.
- `settings` na BD.
- Remover contadores guardados; queries derivadas.

### Fase 3 — Motor de sync (4–6 dias)
- Cliente HTTP + token no keychain.
- Bootstrap, push, pull, merge, cursor, retries com backoff.
- Lock de sync, `sync_state`, `sync_log`.
- Conflitos (automático + fila manual).
- Testes de merge (Vitest): só local, só remoto, ambos, delete vs update, versão antiga.

### Fase 4 — UX offline (2–3 dias)
- Conectividade, pendentes, última sync.
- “Sincronizar agora”, erros, “Repor e ressincronizar”.
- Ecrã de conflitos.

### Fase 5 — Segurança e robustez (3–5 dias)
- Encriptação da BD (SQLCipher) se exigido.
- RBAC (admin/employee) na BD/API.
- Auditoria de payroll/aprovações.
- Backups (exportar/importar `.db`), migrações testadas.
- **Testes de isolamento multi-tenant**.

### Fase 6 — Packaging (1–2 dias)
- `npm run desktop:build` → `.exe` NSIS.
- Assinatura de código, auto-update (`tauri-plugin-updater`).

---

## 10. Estrutura de ficheiros proposta

```
src/lib/db/
  client.ts                 # abrir BD, pragmas, migrações
  schema.ts                 # tipos + mapeamento
  uuid.ts                   # UUIDv7
  tenant.ts                 # tenant ativo, BDs por tenant
  repositories/
    employees.ts
    departments.ts
    roles.ts
    attendance.ts
    shifts.ts
    events.ts
    leave.ts
    payroll.ts
  sync/
    engine.ts               # ciclo push/pull
    api.ts                  # cliente HTTP
    merge.ts                # resolução de conflitos
    outbox.ts
    types.ts
  hooks/
    useEmployees.ts
    useSyncStatus.ts
src-tauri/
  migrations/
    0001_init.sql
    0002_seed.sql
```

---

## 11. Segurança

- **Tokens** no keychain do SO (`tauri-plugin-keyring`/Stronghold), nunca `localStorage`.
- **BD encriptada** em repouso (SQLCipher) ou, no mínimo, depender de BitLocker (documentar).
- **RBAC** na API e refletido localmente (perfil `employee` não lê payroll).
- **Auditoria** de alterações sensíveis (`origin_device`, utilizador).
- **Validação** em 3 camadas: UI, repositório e constraints SQL (`CHECK`, `NOT NULL`, FKs).
- **PII** fora dos logs (`sync_log` sem payloads sensíveis).
- **Isolamento multi-tenant**: RLS no servidor; BD por tenant no desktop.

---

## 12. Testes e observabilidade

- **Unit tests** do merge (Vitest) com cenários de conflito.
- **Integration tests** com BD SQLite real (ou `better-sqlite3` em Node para testes).
- **Testes de isolamento**: tentar ler dados de outro tenant deve falhar.
- **`sync_log`** + ecrã de diagnóstico (última sync, erros, pendentes).
- **Métricas**: tempo de sync, nº de alterações, conflitos.

---

## 13. Sugestões finais

1. Delta sync por `seq`, nunca full sync a cada arranque.
2. **UUIDv7** (ordenação temporal + índices).
3. **Soft delete** sempre.
4. **Contadores derivados**.
5. **Payroll/aprovações** servidor autoritativo (ou online-only).
6. Uma conexão SQLite por tenant + `WAL` + `busy_timeout`.
7. Migrações versionadas e testadas com BD antiga.
8. Estado de sync visível na UI.
9. Sync com a app fechada não acontece num Tauri normal (requer serviço de background — complexidade extra).
10. Migração dos mocks: como é protótipo, **reset** na primeira execução; se houver dados reais, mapear nome→UUID.
11. Limitar o MVP: `departments`, `roles`, `employees` → depois `attendance`, `leave`, `payroll`, `events`.

---

## 14. Decisões pendentes

1. BD/API online? (Supabase, Postgres + API própria, Firebase…)
2. Autenticação? (JWT próprio, Supabase Auth, OAuth)
3. Modelo de tenants/memberships e seletor de tenant.
4. `payroll`/aprovações: offline com merge ou **online-only**?
5. Encriptação da BD local desde já?
6. Confirmar **BD por tenant** no desktop.

---

## 15. Comandos úteis (Tauri)

```bash
# Desenvolvimento desktop
npm run desktop:dev

# Verificação do ambiente Tauri
npx tauri info
```

### Build do `.exe`

Existem dois caminhos, conforme a toolchain disponível:

| Toolchain | Pré-requisitos | Comando | Saída |
|---|---|---|---|
| **MSVC** (oficial) | Rust + Visual Studio C++ Build Tools (admin) | `npm run desktop:build` | `src-tauri/target/release/` |
| **GNU / MinGW** (sem admin) | Rust (host GNU) + MinGW-w64 | `npm run desktop:build:gnu` | `src-tauri/target/x86_64-pc-windows-gnu/release/` |

O script `scripts/build-exe.ps1` (usado por `desktop:build:gnu`):

- localiza o MinGW (winget/WinLibs, `C:\mingw64`, `msys64` ou PATH);
- garante a toolchain `stable-x86_64-pc-windows-gnu`;
- define `RUSTUP_TOOLCHAIN` e compila com `--target x86_64-pc-windows-gnu`.

Instalação das ferramentas sem administrador:

```powershell
winget install --id Rustlang.Rustup -e --source winget
winget install --id BrechtSanders.WinLibs.POSIX.UCRT -e --source winget
```

Saídas do build GNU:

- Executável: `src-tauri/target/x86_64-pc-windows-gnu/release/kima-rh.exe`
- Instalador: `src-tauri/target/x86_64-pc-windows-gnu/release/bundle/nsis/Kima RH_0.1.0_x64-setup.exe`

> **Nota:** o target GNU gera um aviso `multiple non-default manifests` no linker. É inofensivo (a app arranca normalmente), mas para distribuição pública recomenda-se MSVC + assinatura de código.
