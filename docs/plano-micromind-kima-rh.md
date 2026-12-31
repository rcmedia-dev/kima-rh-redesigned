# Plano — Assistente Kima (MicroMind adaptado ao Kima RH)

> **Estado: PARA APROVAÇÃO (aguarda decisão final).** Nada disto está implementado.
> Decisões já tomadas nesta revisão: entrada por **aba + painel Ctrl+K**,
> âmbito v1 **só leitura/simulação**, nome visível **"Assistente Kima"**,
> backend **Supabase JSONB actual + 2 tabelas `ai_*`**.
> Origem: proposta "NEXUS RH MicroMind" adaptada à realidade do código actual.
> Princípio mantido: **a IA interpreta, o orquestrador coordena, os agentes
> analisam, o backend (código existente) executa, o utilizador aprova.**

## 1. O que muda em relação à proposta NEXUS

A proposta foi escrita para um projecto Next.js a começar do zero. O Kima RH
já tem a maior parte da fundação pronta — **não se migra nada**.

| Proposta NEXUS | Kima RH hoje (verificado no código) | Decisão adaptada |
|---|---|---|
| Next.js App Router + API routes | Vite + React 18 SPA, router por `#tab` (`src/App.tsx`, `src/lib/router.ts`), Web (Vercel/PWA) + Desktop Tauri v2 com updater | Manter. Nova aba `intelligence`, lazy-loaded |
| Monorepo `apps/ packages/` | `src/` único, `src/components`, `src/lib`, `src/store`, `src/portal` | Manter. Novo código em `src/lib/micromind/` + `src/components/intelligence/` |
| Zustand + TanStack Query | `HrProvider` (`src/store/hr.tsx`, ~2850 linhas) com snapshot em memória hidratado por hooks `useRemote*` | Manter. Tools lêem o snapshot já carregado; sem nova camada de estado na v1 |
| PostgreSQL relacional (Supabase Auth/Storage) | Supabase já activo: tabelas JSONB genéricas (`tenant_id, data, version, deleted_at`) + RLS por `tenant_memberships` (`supabase/migrations/20261215000000_init.sql`) | Manter JSONB. Adicionar só `ai_tasks`/`ai_approvals` no mesmo padrão genérico |
| Permissões por papel (tabela nova) | `owner`/`rh`/`colaborador`, níveis `none/view/edit` por módulo (`src/lib/permissions.ts`), `guardActions` no `hr.tsx` | Reutilizar. Novo `ModuleId 'intelligence'` mapeado para os módulos de cada intent |
| Motor de folha a construir | Angola pronto e testado: `src/lib/payroll/` (`angolaTaxEngine`, `payrollCalculationEngine`, `rulesEngine`, IRT, `decimal.js`) | Reutilizar como Calculation Agent. IA nunca calcula salário por fora |
| Assiduidade a construir | `src/lib/attendance/` (`computeAttendance`, `parsePunchFile`, `matchEmployees`), importação de ponto biométrico | Reutilizar como Calculation/Retrieval |
| OCR futuro (Tesseract) | Já em uso na criação de funcionário por BI (`src/lib/employees/ocr.ts`, `ocrFields.ts`, `tesseract.js`) | Reutilizar na fase de documentos |
| IndexedDB para memória local | Decisão de 2026-12-17: **sem persistência local**, Supabase é a fonte de verdade (`bd_implementation.md`) | Manter. Conversa só em memória; preferências em `localStorage` por tenant+user; dados de funcionário nunca guardados localmente |
| n8n opcional | Não existe | Continua fora do caminho principal |

**Consequência:** as Fases 1–2 da proposta NEXUS (fundação + RH Core) já estão
feitas no Kima. O trabalho novo é só a camada MicroMind por cima.

## 2. Âmbito do MVP (v1) — só leitura e simulação

Cinco intenções, todas sem escrita na BD e sem nenhum modelo descarregado
(0 MB de IA, corre em qualquer PC de 4 GB, no browser e no Tauri/WebView2):

1. `attendance.threshold` — "Quem faltou mais de três vezes em Dezembro?"
   → tabela dinâmica: funcionário · faltas · estado. Distingue falta
   justificada/injustificada/atraso/**sem registo** (nunca infere falta por
   ausência de registo, regra já presente em `computeAttendance`).
2. `attendance.employeeSummary` — "Quantos dias a Cremilde trabalhou em Dezembro?"
   → cartões de métrica + resumo.
3. `employees.search` — "Mostra os funcionários do departamento X / com cargo Y"
   → tabela/lista a partir do snapshot.
4. `leave.list` — "Quem está de férias este mês? Que pedidos estão pendentes?"
   → reutiliza `leave_requests` e o cálculo de saldo existente no `hr.tsx`.
5. `payroll.simulate` — "Simula a folha deste mês / quanto ficava com +50 000 Kz?"
   → **só simulação** via `simulatePayroll` existente, com lista de
   inconsistências. Nunca grava, nunca processa.

Fora do MVP (fases seguintes, só com aprovação separada): escritas com
aprovação (registar falta, criar pedido de férias, actualizar funcionário),
documento de justificação com OCR, classificador ONNX, qualquer LLM.

## 3. Arquitectura v1 (sem modelos)

```
src/lib/micromind/
├── types.ts          # NexusContext, AgentResult<T>, estados (contrato da proposta §5.2)
├── intent.ts         # regras PT-AO: normaliza acentos, sinónimos ("faltou/atraso/férias")
├── entities.ts       # datas ("este mês", "Dezembro", "semana passada"), nomes via
│                     # matchEmployees sobre o snapshot, thresholds ("mais de três")
├── tools.ts          # Tool Registry: cada tool = {input/output Zod, módulo exigido, nível}
├── orchestrator.ts   # máquina de estados RECEIVED→CLASSIFYING→…→COMPLETED,
│                     # callback onStep para a UI mostrar o progresso real
├── agents.ts         # Retrieval (snapshot), Calculation (attendance/payroll existentes),
│                     # Validation (permissions + Zod), Response (templates PT)
└── __tests__/        # vitest: intenções, entidades, permissões, transições de estado

src/components/intelligence/
├── IntelligenceWorkspace.tsx   # aba: input persistente, histórico, progresso, resultado
├── AssistantPanel.tsx          # painel lateral global (Ctrl+K), reutiliza o mesmo workspace
├── DynamicResult.tsx           # renderer fechado (switch validado por Zod, nunca JSX livre)
└── dynamicSchemas.ts           # DataTable | MetricCards | EmployeeList | Clarification | Alert
```

Entrada dupla (decisão desta revisão): aba **"Assistente Kima"** na sidebar
(`tab='assistente'`, lazy) **e** painel lateral aberto com **Ctrl+K** a partir
de qualquer ecrã de gestão — ambos montam o mesmo `IntelligenceWorkspace`
(estado da conversa partilhado via contexto local do módulo, não persistido).

Estava ao lado: adicionar dependência directa `zod` (hoje só transitiva);
nada mais. Recharts e `write-excel-file`/`src/lib/excel.ts` já existem para
gráfico/exportar na fase 2.

### Tools (Registry) — exemplos v1

| Tool | Módulo/permissão exigida | Fonte de dados existente |
|---|---|---|
| `attendance.getRecords(periodo, employeeId?)` | `attendance: view` | snapshot + `computeAttendance` |
| `attendance.countAbsences(periodo, threshold)` | `attendance: view` | idem |
| `employees.search(filtros)` | `employees: view` | snapshot |
| `leave.list(periodo/pendentes)` | `leave: view` | snapshot |
| `payroll.simulate(periodo, alterações?)` | `payroll: view` (sensível) | `payrollCalculationEngine.simulatePayroll` |

Regras: sem SQL livre, sem escrita directa ao Supabase — a tool chama funções
que já existem; escritas futuras passam pelas acções do `useHr()` (que já
aplicam `guardActions`, auditoria via tabela `activity` e sync).

### Segurança herdada (não recriar)

- RLS + `tenant_id` já isolam empresas; a IA corre **dentro** da sessão do
  utilizador, com as permissões dele (`permissionsForRole`).
- Níveis 0–4 da proposta mapeados para o modelo actual: leitura/análise =
  `view`; preparação/simulação = `view` (+ sensível em folha); alteração =
  `edit` + pré-visualização + confirmação; crítica (processar folha) =
  fora do assistente na v1.
- Novo módulo `intelligence` em `permissions.ts`: `owner` tudo; preset `rh`
  recebe `view` por omissão; `colaborador` sem acesso na v1 (portal pessoal
  fica para depois, só com tools dos próprios dados).

### Persistência nova (mínima)

Migração nova `supabase/migrations/<data>_ai_tasks.sql` a acrescentar
`ai_tasks` e `ai_approvals` à lista genérica de tabelas JSONB (mesmas
políticas RLS/member): regista intent, inputs, estado, resultado resumido e
aprovações — separado da auditoria existente (`activity`).

## 4. Fases de execução (estimativas-padrão, dev único)

| Fase | Conteúdo | Entrega verificável |
|---|---|---|
| **1 — MVP leitura** (≈4–6 dias) | `types/intent/entities/tools/orchestrator` + workspace + painel Ctrl+K + DynamicResult + testes das 5 intenções; `zod` directo; aba `assistente` lazy com permissão | Pedir por texto (na aba ou Ctrl+K) e ver tabela/métricas com origem dos dados; `npm test` verde |
| **2 — Escritas com aprovação** (≈1 semana) | Tools de escrita atrás de `ApprovalPanel`: registar ocorrência, criar pedido de férias, actualizar funcionário; exportar Excel; comparar períodos | Nada grava sem pré-visualização + confirmar (`edit`); auditoria em `activity` |
| **3 — Avaliação ONNX (gate, não compromisso)** | Dataset de 200 frases PT-AO; só adoptar classificador ONNX (`onnxruntime-web`, WASM) **se** bater as regras em precisão E <150 MB em PC de 4 GB sem WebGPU | Relatório de benchmark; regras continuam a ser o caminho de recurso |
| **4 — Documentos** | Justificação de ausência: OCR existente → sugestão de classificação → aprovação humana | IA sugere, RH decide (nunca valida justificações sozinha) |

LLM generativo (WebLLM/SmolLM) e IA em cloud: **fora das fases acima**.
Entram só se a Fase 3 mostrar limite real das regras — e custam download,
RAM e manutenção de updates (Tauri) que a v1 evita por completo.

## 5. Critérios de aceitação do MVP

- Intenção reconhecida nas 5 frases-teste de cada tipo (dataset em teste).
- Sem uma única escrita à BD a partir do assistente na v1.
- Utilizador `rh` com `payroll: none` não vê valores salariais nas respostas.
- Bundle inicial não cresce (aba `intelligence` carregada sob demanda).
- Funciona offline de modelos: sem rede de IA, sem WebGPU, Tauri e browser.
- `tenant` errado / sem permissão → erro claro, zero dados vazados.

## 6. Riscos próprios do Kima (a ter em conta desde já)

1. **`hr.tsx` monolito (2850 linhas):** tools recebem o snapshot/acções por
   injecção a partir do componente — não se escreve lógica nova dentro dele.
2. **JSONB sem esquema relacional:** pesquisas complexas fazem-se sobre o
   snapshot em memória (já é assim que a app funciona), não com joins SQL.
3. **Dois clientes** (web + portal colaborador partilham tipos mas não UI):
   v1 só no cliente de gestão; portal excluído de propósito.
4. **Tauri/WebView2:** qualquer modelo futuro falha primeiro em WASM; a v1
   sem modelos elimina esse risco da distribuição desktop/updater.

## 7. Decisões desta revisão (2026-12-28)

1. **Entrada na UI:** ✅ aba na sidebar **+ painel Ctrl+K** (ambos).
2. **Âmbito v1:** ✅ só leitura/simulação; escritas com aprovação na Fase 2.
3. **Nome visível:** ✅ **"Assistente Kima"** (sem marca NEXUS no produto).
4. **Backend:** ✅ manter Supabase JSONB actual + 2 tabelas `ai_*`.

**Pendente:** aprovação final para arrancar a Fase 1 (`micromind` + workspace
+ painel Ctrl+K + testes). Até lá, nenhuma implementação.
