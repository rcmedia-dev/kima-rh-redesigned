# Plano — Linguagem natural do Assistente Kima RH

> Documento de aprovação e acompanhamento. Adapta o plano Python/FastAPI
> proposto à arquitectura real do Kima RH: React + TypeScript, assistente no
> browser (`AssistantContext` → `classifyQuery` → `runAssistantQuery`), sem
> backend Python e sem repositórios genéricos.

## 1. Ponto de partida

- `src/lib/assistant/engine.ts`: tipo `AssistantIntent` (278 intenções), cascata
  `classifyQuery` (regras por módulo, por ordem) e `runAssistantQuery`.
- Handlers por módulo: `overviewHandlers`, `approvalsHandlers`,
  `employeesHandlers`, `rolesHandlers`, `departmentsHandlers`,
  `attendanceHandlers`, `shiftsHandlers`, `leaveHandlers`, `eventsHandlers`,
  `payrollHandlers`, `activityHandlers`, `extendedHandlers`.
- Voz: `src/lib/voice/` (`normalizer.ts`, `classifier.ts` BM25 sobre o catálogo
  `intentCatalog.ts` com 278 entradas, `clarify.ts`, `speech.ts`).
- Testes: `src/lib/assistant/__tests__/` (14 ficheiros) e
  `src/lib/voice/__tests__/` (2 ficheiros).

O que já existe e se mantém: regras de intenção, handlers de cálculo (fonte de
verdade dos números), permissões por módulo, 4 sugestões visíveis por ecrã.

## 2. Objectivos e métricas de aceitação

| Métrica | Meta | Medido |
| --- | --- | --- |
| Top-1 no dataset dourado (frases canónicas) | ≥ 95% | 98,4% (732/744) |
| Top-1 em variações informais | ≥ 85% no fim da Fase 1 | 94,9% à mão (56/59); 98,5% geradas (541/549) |
| Entidades (funcionário, departamento, período, limiar) | ≥ 97% | Casos dedicados verdes em `nlu.test.ts` (sem corpus rotulado de entidades) |
| Execuções sem permissão | 0 | 0 (testes por módulo + portão `activity.*`) |
| Sugestões inválidas (intenção fora da permissão) | 0 | 0 (teste de consistência) |
| Latência p95 da classificação | < 10 ms | 0,22 ms |
| Testes existentes | 60/60 verdes | 232/232 verdes (suite completa), `tsc` limpo |

## 3. Fases

### Fase 0 — Medição (dataset dourado) — FEITA

- Dataset em `src/lib/assistant/__tests__/goldenDataset.ts`:
  - 3 frases canónicas por intenção, retiradas do catálogo de voz (834 frases);
  - lista de variações informais escritas à mão (`GOLDEN_VARIANTS`).
- Teste `src/lib/assistant/__tests__/nlu.test.ts` mede top-1 das regras, lista
  as intenções que falham e serve de relatório de linha de base.
- Sem alteração de comportamento nesta fase.

### Fase 1 — Normalização, sinónimos e entidades — FEITA

- `src/lib/assistant/nlu/text.ts`:
  - `normalizeQuery`: acentos, pontuação, espaços.
  - `cleanSpokenQuery` (aplicada por `classifyQuery` antes das regras):
    wake word, números falados (`três` → `3`, `cinquenta mil` → `50000`,
    dezenas/centenas) e correções típicas de transcrição.
  - `expandSynonyms`: mapa conservador de sinónimos de RH
    (`colaborador` → `funcionario`, `ordenado` → `salario`,
    `baixa médica` → `licenca medica`, …), crescido a partir das falhas do
    dataset dourado.
- `src/lib/assistant/nlu/entities.ts`: `resolveEntities` (usado por
  `classifyQuery`): funcionário (nome, primeiro nome, número
  mecanográfico), departamento (nome, sigla ou palavra única), período (mês
  por extenso, mês passado, data ISO) e limiar (`mais de 3`, `>= 2`,
  `cinquenta mil`).
- `classifyQuery` tenta as regras no texto original. Se não houver intenção,
  tenta uma segunda vez com o texto normalizado + sinónimos. As regras nunca
  são substituídas; só há um segundo caminho quando o primeiro falha.
- As entidades são extraídas do texto original e das variantes, para não se
  perder nomes próprios ao normalizar.

### Fase 2 — Esquema de campos e consulta genérica — FEITA

- `src/lib/assistant/fields.ts`:
  - `FIELD_SCHEMA`: campos simples por módulo (funcionários, departamentos,
    cargos, folha), com etiqueta, tipo, módulo de permissão e acessor.
  - `parseFieldQuery`: extrai módulo, campo, operador (`acima de`, `abaixo de`,
    `vazio`, `preenchido`, `igual`) e valor.
  - `runFieldQuery`: devolve um `AssistantResult` com tabela e rodapé, só para
    consultas de leitura e depois de verificar a permissão.
- Ligado em `runAssistantQuery` como último recurso antes do esclarecimento:
  se as intenções conhecidas não responderem, tenta esta consulta genérica.
- Os handlers de cálculo continuam a ser a fonte de verdade. O esquema cobre
  apenas campos simples; não calcula totais nem substitui intenções.

### Fase 3 — Confiança e esclarecimento — FEITA

- Cada resultado traz `confidence` (`high` / `medium` / `low`) conforme o
  caminho: regra directa = high, sinónimos e consulta de campos = medium,
  catálogo BM25 = high se confiança ≥ 0,8, medium se ≥ 0,6, low abaixo disso
  (`AssistantClassification.confidenceLevel`/`confidenceSource` →
  `AssistantResult.confidence`, com selo na mensagem do assistente).
- `low` do catálogo → `runAssistantQuery` não executa: devolve pergunta
  curta de esclarecimento com opções válidas (sugestões filtradas por
  permissão); intenções ambíguas nunca executam.
- Usar `confidence` já devolvido por `classifyByCatalog` e `clarify.ts`.

### Fase 4 — Autocomplete — FEITA

- `src/lib/assistant/autocomplete.ts`: sugestões em tempo real na caixa de
  pergunta (`Assistant.tsx`, Tab ou clique): funcionários, departamentos,
  meses e cargos.
- Ranking por correspondência + frequência de uso (perguntas anteriores) +
  ecrã/contexto actual (parâmetro `screen` e palavras do texto); filtrado
  por permissão de cada módulo.

### Fase 5 — Testes de consistência — FEITA

- `goldenDataset.ts` expandido: 549 variações geradas (até 3 por intenção)
  além das 59 à mão; top-1 fixado em ≥ 95% (canónicas) e ≥ 85% (variações).
- Teste automático: exemplos do catálogo classificados pela cascata de
  produção (≥ 95%; frases duplicadas entre intenções no próprio catálogo
  impedem 100% determinístico); sugestões visíveis sempre permitidas e
  executáveis.
- Teste de permissões: uma amostra por módulo (+ `activity.*`, que ganhou
  portão `settings` no motor) nunca executa sem `canView`. A visão geral
  agrega por secções com permissão própria, como já desenhado.

### Fase 6 — Re-ranker de candidatos — FEITA (por confiança)

- Disparada pela medição: regras isoladas = 73,0% e regras→BM25 = 86,0% de
  top-1, abaixo dos 95%. Implementado em `src/lib/assistant/rerank.ts`:
  re-ranking dos candidatos (catálogo expandido/original com portão de
  confiança ≥ 0,6, regras sobre texto expandido, regras, BM25 restante)
  atrás do mesmo contrato de `classifyByCatalog`; regressão medida pelo
  dataset dourado em cada execução da suite.
- LogReg esparso **não** implementado: a meta foi atingida sem ele e o
  dataset distinto rotulado (744 canónicas + 59 à mão = 803) está abaixo
  dos ≥ 2 000 exigidos; fica como evolução futura se o vocabulário crescer.

## 4. Ficheiros

- Novos: `src/lib/assistant/nlu/text.ts`, `src/lib/assistant/nlu/entities.ts`,
  `src/lib/assistant/fields.ts`, `src/lib/assistant/rerank.ts`,
  `src/lib/assistant/autocomplete.ts`,
  `src/lib/assistant/__tests__/goldenDataset.ts`,
  `src/lib/assistant/__tests__/nlu.test.ts`,
  `src/lib/assistant/__tests__/fields.test.ts`,
  `src/lib/assistant/__tests__/autocomplete.test.ts`.
- Alterados: `src/lib/assistant/engine.ts` (segunda tentativa de classificação,
  confiança por caminho, ligação de `runFieldQuery` e portão `activity.*`),
  `src/components/AssistantContext.tsx` e `src/components/VoiceOverlay.tsx`
  (cascata completa), `src/components/Assistant.tsx` (autocomplete),
  `src/components/AssistantMessageView.tsx` (selo de confiança).
- Documento: `docs/plano-linguagem-natural-kima-rh.md`.

## 5. Riscos e controlo

- **Colisões entre intenções**: o dataset dourado corre em cada alteração e
  mostra as regressões.
- **Sinónimos a mudar o sentido**: o mapa é conservador e só actua quando as
  regras falham; qualquer sinónimo novo passa pelo dataset.
- **Permissões**: `runFieldQuery` e os handlers usam sempre `canView`.
- **Sem backend**: tudo corre no cliente; não há migração nem deploy novo.

## 6. Esforço

| Fase | Estado | Esforço |
| --- | --- | --- |
| 0 Medição | Feita | 0,5–1 dia |
| 1 Normalização/entidades | Feita | 1–1,5 dias |
| 2 Esquema de campos | Feita | 1,5–2 dias |
| 3 Confiança/esclarecimento | Feita | 1–1,5 dias |
| 4 Autocomplete | Feita | 1–2 dias |
| 5 Consistência | Feita | 1–1,5 dias |
| 6 Re-ranker (opcional) | Feita (confiança; LogReg não necessário) | 2–3 dias |

Total previsto: 9–12 dias. Todas as fases concluídas e medidas: suite
completa 232/232 verde, `tsc --noEmit` limpo, top-1 canónico 98,4%.
