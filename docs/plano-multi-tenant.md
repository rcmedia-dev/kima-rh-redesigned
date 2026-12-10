# Plano técnico — multi-tenant real (uma empresa por conta)

Estado: **implementado no código** (F1–F4); falta publicar a função e correr o backfill.
Âmbito: desktop (gestor), app mobile (colaborador), backend Appwrite e função `accept-invite`.

Decisões tomadas: signup livre · um único projeto Appwrite para todos os clientes ·
`kima-demo` mantido como tenant do piloto (sem movimento de dados).

---

## 1. Diagnóstico do estado atual

Existem hoje **dois identificadores de tenant diferentes**, usados para fins diferentes:

| Identificador | Onde nasce | Valor | Uso |
|---|---|---|---|
| Tenant da sessão | `tenantIdForEmail()` em `src/lib/auth.ts` | `empresa-<hash do e-mail>` | Chave do snapshot local (`kima-rh-snapshot:<id>`) e `setActiveTenant()` |
| Tenant do servidor | `APPWRITE_TENANT_ID` em `src/lib/appwrite/client.ts` | constante de build (`VITE_DEFAULT_TENANT_ID`, default `kima-demo`) | Todas as queries, `tenantId` dos documentos, `Role.team(...)`, branding, QR do mobile |

Consequências verificadas no código:

1. **Isolamento por permissão de utilizador, não por tenant.** Os documentos são criados com `Permission.*(Role.user(<id>))` e, só se o autor for membro da equipa, também com `Role.team(APPWRITE_TENANT_ID)` (`src/lib/appwrite/permissions.ts`).
2. **Equipa global.** `scripts/appwrite-setup.mjs` cria uma única equipa (`TEAM_ID = 'kima-demo'`). Todas as empresas partilham o mesmo `tenantId` nos documentos.
3. **Convites juntam toda a gente à mesma equipa.** `functions/accept-invite/src/main.js` faz `teams.createMembership({ teamId: invite.tenantId })`, e `invite.tenantId` é sempre `'kima-demo'`. A partir daí, o colaborador tem `Role.team('kima-demo')` — a mesma permissão com que os documentos de qualquer empresa podem ser partilhados.
4. **Branding global.** `getCompanyBranding()` no mobile lê `tenant-<TENANT_ID>` e o desktop publica sempre no mesmo documento → nome/logótipo iguais para todos.
5. **Realtime sem filtro.** `subscribeToCollection()` subscreve o canal da coleção inteira (`databases.kima_rh.collections.X.documents`) e entrega todos os eventos ao handler, sem comparar `payload.tenantId`.
6. **Bucket `media`.** `create("team:kima-demo")` → uma empresa nova (que não é membro dessa equipa) não consegue carregar logótipo/fotos.

Resultado: um cliente novo vê a base **vazia** (correto, não vê dados demo, porque `seedSnapshot()` só corre no tenant local `demo`), mas o modelo não serve para dois clientes no mesmo projeto Appwrite.

---

## 2. Modelo proposto

**O tenant passa a ser a equipa Appwrite da empresa**, e o `tenantId` dos documentos passa a ser o ID dessa equipa.

- **ID da equipa**: `emp-<userId>` (24 caracteres; válido para Appwrite, ≤36). Determinístico a partir do criador da empresa → sem colisões e sem PII.
- **Documento do tenant**: `tenant-<teamId>` na coleção `tenants` (convenção já usada pelo mobile).
- **Documentos por empresa** (`company_settings`, `payroll_rules`, `attendance_settings`): continuam com `documentId = tenantId` (como hoje); como o ID muda por empresa, deixam de colidir.
- **Fonte da verdade do tenant ativo**: `account.prefs.tenantId`, escrito no provisionamento.
- **`VITE_DEFAULT_TENANT_ID`** deixa de ser o tenant de produção: fica apenas como valor de desenvolvimento e como fallback de contas antigas (`kima-demo`).
- **Piloto atual**: a equipa/tenant `kima-demo` é promovida a tenant real da primeira empresa. **Não há movimento de dados.**

---

## 3. Backend

### 3.1 Nova função `provision-company`

Função Appwrite (Node), executada com JWT do utilizador, com scopes de API key: `teams.write`, `users.write`, `databases.write`.

Entrada:
```json
{ "companyName": "...", "nif": "...", "companyEmail": "...", "responsibleName": "..." }
```

Passos (idempotentes):
1. `GET /account` a partir do JWT → `userId`.
2. `teamId = "emp-" + userId`.
3. Criar equipa `teamId` se não existir (nome = empresa).
4. Garantir membership do utilizador na equipa com role `owner`.
5. Criar/atualizar `tenants/tenant-<teamId>` (`name`, `slug = teamId`, `teamId`, `status: 'Ativo'`).
6. Criar `company_settings/<teamId>` com `DEFAULT_SETTINGS` se não existir.
7. Escrever `prefs.tenantId = teamId` no utilizador (server-side, via Users API).
8. Devolver `{ tenantId }`.

Repetir a chamada não duplica nada — serve também para **reparar** contas criadas antes da migração ou cuja chamada falhou a meio.

### 3.2 Alterações em `scripts/appwrite-setup.mjs`

- `TEAM_ID` deixa de ser constante global do seed: passa a ser parâmetro (`--tenant` ou `VITE_DEFAULT_TENANT_ID`), usado só para semear o piloto.
- Bucket `media`: trocar `create("team:kima-demo")` por `create("users")` e passar a guardar em `tenant/<tenantId>/...` (ver 4.5).
- Acrescentar ao script a criação da equipa/membership do piloto + backfill de `prefs.tenantId` para a conta existente.
- O script continua a ser a única forma de provisionar dados de demonstração; empresas reais são criadas pela função.

### 3.3 `functions/accept-invite`

- Mantém `teamId: invite.tenantId` (já está correto).
- Validar que `invite.tenantId` existe e que quem criou o convite é membro dessa equipa (já garantido pelas permissões do documento, mas vale o erro explícito `invalid_tenant`).
- `MEMBERSHIP_ROLES = ['colaborador']` mantém-se.

---

## 4. Cliente desktop

### 4.1 Contexto de tenant (novo módulo)

`src/lib/appwrite/tenantContext.ts`:
```ts
let current: string | null = null;
export function setRemoteTenant(id: string | null) { current = id; }
export function getRemoteTenant(): string {
  return current || import.meta.env.VITE_DEFAULT_TENANT_ID?.trim() || '';
}
```
Substituir a constante `APPWRITE_TENANT_ID` em: `permissions.ts`, `hrRepository.ts`, `organizationRepository.ts`, `payrollRulesRepository.ts`, `jornadaRepository.ts`, `activityRepository.ts`, `circularsRepository.ts`, `attendanceSettingsRepository.ts`, `invites.ts`, `attendanceSettings.tsx` (e `client.ts`, que passa a exportar só `APPWRITE_DATABASE_ID`).

`const TENANT = APPWRITE_TENANT_ID` em topo de módulo tem de passar a leitura **por chamada** (`getRemoteTenant()` dentro das funções), senão o valor fica congelado antes do login.

### 4.2 Sessão

- `AuthSession.tenantId` passa a ser o **teamId** devolvido por `prefs.tenantId`, não `tenantIdForEmail()`.
- `sessionFromAppwriteUser()` lê `prefs.tenantId`. Se faltar:
  - chamar `provision-company` (reparação) e continuar; ou
  - se a conta for a do piloto, usar `VITE_DEFAULT_TENANT_ID` e escrever a pref.
- `signUpWithAppwrite()`: depois de `account.create` + sessão, executar `provision-company` e só então devolver a sessão. Se a função falhar, a conta fica criada sem empresa → o login seguinte repara.
- `App.tsx` chama `setRemoteTenant(session.tenantId)` antes de montar os providers e `setRemoteTenant(null)` no logout.

### 4.3 Snapshot local

O snapshot local passa a ser chaveado pelo teamId. Migração única no arranque: se existir `kima-rh-snapshot:<empresa-hash>` e não existir o do teamId, copiar (o remoto continua a ser a fonte de verdade).

### 4.4 Realtime

Em `subscribeToCollection`, descartar eventos com `payload.tenantId !== getRemoteTenant()`.

### 4.5 Media

- Upload para `<tenantId>/logos/...` e `<tenantId>/employees/...`.
- Bucket: leitura `any` (como hoje), criação `users`, e o cliente só escreve dentro do prefixo do seu tenant. Nota: `read("any")` mantém as imagens públicas por URL — aceitável hoje, mas fica registado como risco.
- Alternativa mais estrita (fora de âmbito agora): bucket por empresa ou `fileSecurity: true`.

---

## 5. App mobile

- `TENANT_ID` em `mobile/src/lib/appwrite/client.ts` deixa de ser constante lida do build: `tenantId` vem de `prefs.tenantId` no `account.get()`, com fallback para `VITE_DEFAULT_TENANT_ID`.
- `toSession()` devolve esse valor; `repository.ts` usa `session.tenantId` em vez da constante (atenção: `tenantQueries()` e `tenant-<id>` do branding).
- `PortalAttendance` recebe o tenant da sessão no `parseAttendanceQr`.
- Compatibilidade: uma instalação 0.1.0 antiga continua a apontar para `kima-demo`; por isso o **mobile tem de subir de versão antes de existir uma segunda empresa** (ver 7).

---

## 6. Migração de dados

**Piloto (empresa atual):**
1. Criar membership da conta gestora na equipa `kima-demo` (via script/API).
2. Backfill `prefs.tenantId = 'kima-demo'` nessa conta.
3. Documentos existentes já têm `tenantId = 'kima-demo'` → **nada a mover**.
4. `tenants/tenant-kima-demo` já existe.

**Empresas novas:** criadas já no tenant correto; nada a migrar.

**Renomear o tenant do piloto para `emp-<userId>`** (opcional, só por consistência): exige script que atualize `tenantId` em todas as coleções, `teamId` no documento do tenant, IDs dos documentos de settings e as permissões (`Role.team`). Recomendo **não** fazer agora.

---

## 7. Fases e ordem de execução

| Fase | Entrega | Critério de conclusão |
|---|---|---|
| F0 | Correção do ecrã branco + validação estrita de configuração no CI (0.1.2) | Release instalável, build falha sem `VITE_*` obrigatórias |
| F1 | Função `provision-company` + alterações no setup (bucket, parâmetro de tenant) | Duas contas de teste recebem teams distintos e `prefs.tenantId` |
| F2 | Contexto de tenant no desktop + sessão + repositórios + realtime | Desktop grava/lê com o teamId da conta |
| F3 | Convites e mobile a ler o tenant da sessão | Colaborador da empresa A só vê dados de A |
| F4 | Backfill do piloto e migração do snapshot local | Conta do piloto mantém os dados que já tem |
| F5 | Testes de isolamento e release 0.2.0 (desktop + mobile) | Checklist da secção 8 toda verde |

**Nota sobre a 0.1.2:** é compatível com o modelo atual (mesmo tenant do piloto) e resolve o ecrã branco. Publicá-la não atrasa nem conflitua com esta migração; a migração sai como 0.2.0. Se preferires um único lançamento, a 0.1.2 fica retida.

---

## 8. Critérios de aceitação

Com duas empresas A e B provisionadas:

1. `listDocuments` de `employees` autenticado como B devolve 0 documentos de A.
2. `getDocument` por ID de um documento de A devolve 403/404 para B.
3. Documentos de B não têm `Role.team` de A (inspeção das permissões na consola).
4. Convite gerado por A cria membership na equipa de A.
5. Mobile de um colaborador de A mostra apenas funcionários/frequência/circulares de A.
6. Branding (`tenant-<id>`) e logótipo carregado são específicos de cada empresa.
7. Realtime: evento de B não provoca refetch em A.
8. Conta nova (signup) entra com base vazia e tenant próprio; segunda sessão no mesmo dispositivo recupera os mesmos dados.
9. Conta antiga do piloto faz login e mantém todos os dados.
10. Falha da função de provisionamento não deixa a app bloqueada: login seguinte repara.

---

## 9. Riscos e pontos em aberto

| Risco | Mitigação |
|---|---|
| Mobile 0.1.0 com tenant fixo | Subir o mobile em conjunto com a 0.2.0; manter fallback `VITE_DEFAULT_TENANT_ID` |
| Conta criada sem empresa (função falhou) | Provisionamento idempotente no login + aviso claro se o tenant não resolver |
| Desktop 0.1.1 com ecrã branco | Reinstalação manual da 0.1.2 (o updater não corre numa app branca) |
| Imagens públicas por URL (`read("any")`) | Aceite no curto prazo; revisitar com `fileSecurity` por empresa |
| Limites do plano Appwrite (equipas, execuções de função) | Medir antes de onboarding em volume; functions têm quota mensal |
| Snapshot local antigo | Migração única por chave; remoto prevalece |
| Apagar empresa | Fora de âmbito; definir depois (soft delete em `tenants`) |

**Decisões que precisam do teu aval:**
1. Signup livre (qualquer pessoa cria empresa) ou só por convite/ativação manual? Isto muda o abuso e o custo.
2. Uma única base/projeto Appwrite para todos os clientes (recomendado) ou um projeto por cliente?
3. Manter `kima-demo` como tenant do piloto (recomendado) ou renomear tudo para `emp-<userId>`?

---

## 10. Fora de âmbito

- Faturação/planos por empresa.
- Permissões granulares (gestor vs colaborador) — hoje `resolveRole()` devolve sempre `admin`.
- Eliminação/exportação de dados de uma empresa.
- Multi-empresa na mesma conta (um utilizador em duas empresas).

---

## 11. Estado da implementação

### Backend
- `functions/provision-company/` — nova função idempotente: equipa `emp-<userId>`, membership `owner`, documento `tenant-<teamId>` e `prefs.tenantId`. Identifica o utilizador pelo header `x-appwrite-user-id`.
- `functions/accept-invite/` — passou a gravar `prefs.tenantId` na conta do colaborador (antes só criava a membership; o mobile ficaria no tenant por omissão).
- `scripts/appwrite-setup.mjs` — `TEAM_ID` parametrizável (`TENANT_ID`/`TENANT_NAME`), bucket `media` com `create("users")` e PATCH para buckets já existentes, e passo opcional `OWNER_EMAIL` que associa a conta do piloto à equipa e grava `prefs.tenantId`.

### Desktop
- `src/lib/appwrite/tenantContext.ts` — `getRemoteTenant()` lido por chamada; a constante `APPWRITE_TENANT_ID` foi removida de `client.ts` e de todos os repositórios.
- `src/lib/auth.ts` — sessão remota usa `prefs.tenantId`; sem pref, provisiona; contas antigas (com `companyNif` e sem pref) ficam no tenant do piloto em vez de ganharem uma empresa vazia.
- `src/lib/appwrite/auth.ts` — signup chama `provision-company` antes de devolver a sessão.
- `permissions.ts` — cache por tenant; `Role.team(<tenant da sessão>)`.
- `realtime.ts` — descarta eventos de outro `tenantId`.
- `App.tsx` — `setRemoteTenant()` no login/restauro/logout e migração do snapshot local (`empresa-<hash>` → teamId).
- `AttendanceSettings.tsx` — QR passa a codificar o tenant da sessão.

### Mobile
- `mobile/src/lib/appwrite/tenantContext.ts` — tenant da sessão; `TENANT_ID` removido de `client.ts`.
- `auth.ts` — lê `prefs.tenantId` (o `accept-invite` grava-o) com fallback para o valor por omissão.
- `repository.ts` — queries, permissões e `tenant-<id>` passam a ler `getTenantId()`.
- `PortalAttendance.tsx` — valida o QR com o tenant da sessão.
- `client.ts` — deixou de rebentar sem endpoint (mesmo problema do ecrã branco no desktop).

### Publicação no Appwrite (concluída em 2026-12-10)
1. ✅ `provision-company` criada (**node-22**, entrypoint `src/main.js`, execução `users`, ativa) e com deployment `ready`.
2. ✅ `accept-invite` reimplantada com o código novo (grava `prefs.tenantId`), deployment `ready`.
3. ✅ `npm run db:setup` com `OWNER_EMAIL` — conta gestora já era membro da equipa e ficou com `prefs.tenantId=kima-demo`.
4. ✅ Bucket `media`: `$permissions` atualizadas para `create("users")` (necessário para empresas que não pertencem à equipa do piloto).
5. ✅ Teste ponta-a-ponta: conta descartável → `provision-company` → equipa `emp-<userId>`, membership `owner`, documento `tenant-<teamId>` e `prefs.tenantId` corretos; limpeza feita.
6. ✅ Desktop 0.2.0 compilado e assinado em CI (run `48563429270`, sucesso) e publicado como **rascunho** (`releaseDraft: true`) — falta só publicar em https://github.com/rcmedia-dev/kima-rh-redesigned/releases/tag/v0.2.0.
7. ⏳ Mobile 0.2.0 (APK) ainda não foi compilado — requer Android SDK numa máquina local (não disponível neste ambiente). Comando: `cd mobile && npm run android:build`; depois instalar manualmente via Obtainium.
8. ⏳ Testar com duas empresas reais (secção 8).

Notas de deployment (aprendidas no processo):
- A API de Appwrite usa **PUT** para atualizar funções e buckets (PATCH devolve 404 em HTML).
- Sem `commands: "npm install"` o runtime não instala dependências e falha com `Cannot find package 'node-appwrite'`.
- Sem `scopes` na função, a chave efémera não tem `users.read`/`users.write`/`teams.write` e o provisionamento devolve 401.
- `GET /users?search=` pode expirar; o script pagina `/users?limit=100&offset=` e compara o e-mail.
