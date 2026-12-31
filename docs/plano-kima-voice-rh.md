# Plano — Kima Voice para o Kima RH (browser + Tauri, 100% free)

> **Estado: PARA APROVAÇÃO.** Nada disto está implementado.
> Adaptado de "Kima Voice + Tiny NLU" para a realidade verificada deste repo.
> Regra deste plano: **a voz é uma camada de entrada nova sobre o cérebro que já existe**
> — não se reconstrói NLU, permissões nem handlers.

## 0. Veredicto em 30 segundos

O plano genérico propõe ~40 ficheiros, um encoder semântico de 23 MB e um
`CommandRegistry` novo. Neste repo isso seria desperdício e risco:

| Já existe (verificado) | Onde | Consequência para a voz |
|---|---|---|
| 58 intenções tipadas + handlers completos de leitura/simulação | `src/lib/assistant/engine.ts:25-83`, `runAssistantQuery` `engine.ts:469` | O "Command Registry" **é** este código. Voz só produz texto → `sendQuery` |
| Classificador por regras PT + extractores (período, funcionário, departamento, limiar, montante) | `engine.ts:211-428` (`normalizeText`, `extractPeriod`, `findEmployeeInQuery`…) | Cascata nova embrulha estas funções exportadas; não as duplica |
| Permissões por módulo com `canView/canEdit`, `payroll`/`settings` sensíveis | `src/lib/permissions.ts:105-118,242` | Filtro de intenções **antes** de classificar (precisão + segurança) |
| Entrada única de conversa texto/voz, snapshot `hr` injectado | `src/components/AssistantContext.tsx:62-147` (`sendQuery`) | Voz chama o mesmo caminho que o teclado |
| Motor salarial/frequência oficiais, testados | `src/lib/payroll/`, `src/lib/attendance/` | Simulação por voz usa o mesmo motor; nunca calcula "na resposta" |
| PWA (VitePWA/Workbox) + Tauri v2, CSP `null` | `vite.config.ts:36-58`, `src-tauri/tauri.conf.json:27` | Modelos pequenos via cache runtime; workers/WASM sem bloqueio de CSP |
| Decisão 2026-12-17: sem persistência local de dados da empresa | `docs/plano-micromind-kima-rh.md:26` | Modelos = assets versionados (não IndexedDB de dados); só preferências de voz em `localStorage` por tenant+user |

**Três cortes ao plano genérico (deliberados):**

1. **Sem encoder semântico ONNX de 23 MB.** Domínio fechado (58 intenções,
   entidades = snapshot da empresa) não precisa de embeddings para ser preciso;
   precisa de gazetteer + classificador esparso + desempate BM25. Zero MB,
   latência de microssegundos, corre em PC de 4 GB e no WebView2.
2. **Sem `src/modules/kima-voice/` com 40 ficheiros.** ~7 ficheiros novos em
   `src/lib/voice/` + 1 componente, encaixados nas convenções actuais.
3. **Wake word não bloqueia o lançamento.** Push-to-talk entra primeiro
   (funciona em todo o lado no dia 1); «Assistente Kima» contínuo entra só
   depois de passar o gate de falsos positivos com vozes reais (§8).

## 1. Arquitectura alvo (só o que é novo está em **negrito**)

```
Micrófono ──► AudioWorklet (16 kHz mono, anel 2 s) ──► VAD barato (energia+ZCR)
                                                            │ só com voz provável
Usuário ──► **Push-to-talk OU WakeWord (DS-CNN ONNX <0,6 MB)**
                    │
                    ▼
        **VoiceSession (FSM única)** ──► **SpeechProvider**
                    │                       ├─ Web Speech API (web, 0 MB)
                    │                       └─ Whisper.cpp WASM (fallback/Tauri, lazy)
                    ▼ texto (editável se confiança baixa)
        **PT-AO Normalizer** ──► **Cascata de intenções** ──► classifyQuery/runAssistantQuery (existente)
                    │                  │ 1. gazetteer/entidades (snapshot)
                    │                  │ 2. LinearSVM/LogReg TF-IDF esparso (pesos .json)
                    │                  │ 3. BM25 sobre exemplos (desempate)
                    ▼                  ▼
        **TTS (speechSynthesis)**   AssistantContext.sendQuery → resultado visual + voz opcional
```

Nenhum módulo de voz escreve na BD: o âmbito v1 continua **só leitura/simulação**
(decisão do `plano-micromind`), logo a voz herda `guardActions`, RLS e auditoria
existentes sem código novo de autorização.

## 2. Porque é que isto é ridiculamente rápido (orçamento por fase)

| Fase | Técnica | Orçamento p95 | Custo em standby |
|---|---|---|---|
| Captura | AudioWorklet, ring buffer, sem meter áudio na thread principal | <16 ms/janela | ≈0 (só copia PCM) |
| VAD gate | Energia RMS + zero-crossing em blocos de 20 ms no worklet | <0,1 ms/bloco | <1% CPU |
| Wake word | DS-CNN INT8 só sobre janelas com voz provável, inferência a cada 100 ms | detecção <350 ms após o fim da frase | 0 inferências em silêncio |
| STT (web) | Web Speech API streaming, parciais | primeiro parcial <500 ms | modelo não carregado |
| STT (fallback) | Whisper tiny WASM **só a pedido**, worker dedicado | <3 s por frase de 5 s | 0 MB residentes |
| Normalizer + entidades | Mapas de tokens sobre o snapshot (pré-computado) | <2 ms | 0 |
| Classificação | Dot-product esparso sobre pesos top-k por intenção | <3 ms | 0 |
| Execução | `runAssistantQuery` existente sobre snapshot em memória | <50 ms (folha simulada: a mais lenta) | 0 |
| **Total voz→resposta visual** | | **<1,5 s web · <4 s com Whisper** | |

Regras que garantem o orçamento: workers e `import()` dinâmico para tudo o que
é modelo (bundle inicial +0 KB); **sem COOP/COEP** (single-thread WASM+SIMD —
perde ~30% de pico do Whisper, ganha compatibilidade total com Supabase/Fontes
externas e Tauri); nenhum encoder neuronal no caminho quente.

## 3. Porque é que a precisão é extrema (domínio fechado, não "IA geral")

A precisão não vem de um modelo maior; vem de restringir o problema:

1. **Universo fechado:** 58 intenções (`engine.ts:25-83`). O classificador nunca
   inventa intenções — só escolhe entre as que o utilizador pode ver:
   o catálogo é filtrado por `canView(permissions, móduloDaIntenção)` **antes**
   da classificação. Quem não tem `payroll: view` nem pode ser classificado
   como `payroll.*` (corrige de raiz a classe de erros mais grave).
2. **Entidades contra o snapshot real:** nomes de funcionários, departamentos e
   cargos da empresa em causa (Map token→IDs, reconstruído quando o snapshot
   muda), com desempate por distância de edição ≤2 só em tokens ≥5 chars e
   `findEmployeeInQuery` existente como árbitro. "Cremilde" nunca vira outra pessoa.
3. **Períodos determinísticos:** `extractPeriod` existente + relativos
   ("este mês", "mês passado", "semana passada", "próximo mês") e números por
   extenso em PT ("três", "doze", "cinquenta mil") no normalizer.
4. **Margem, não só vencedor:** cascata regista top-1, top-2 e margem
   (softmax calibrado). Margem < limiar ou entidade ambígua ("aquele
   funcionário" com 2+) → **não executa**: pergunta "Qual deles?" com chips
   clicáveis/dizíveis ("o primeiro", "o segundo") — máx. 2 esclarecimentos.
5. **Transcrição visível e corrigível:** confiança STT baixa ou intenção
   sensível (folha) mostra a frase reconhecida **editável** antes de enviar;
   TTS nunca lê salários sem `payroll: view`.
6. **Normalizer PT-AO de erros de STT:** correcções frequentes observadas em
   testes reais ("assistente quima/kima", "ferias→férias" via remoção de
   acentos já existente, "salário/folha/ponto" homófonos, separadores de milhar
   falados) — dicionário versionado em código, coberto por testes.

### Gates de aceitação (go/no-go, medidos — não promessas)

| Métrica | Gate |
|---|---|
| Intenção top-1 (conjunto de teste disjunto por falante) | ≥ 98% |
| Entidade funcionário (F1) | ≥ 98% |
| Execução errada em confiança alta | 0 nos testes de segurança |
| Operação sem permissão via voz | 0 (teste com `payroll: none`) |
| Latência NLU completa | < 10 ms p95 |
| Wake word: falsos acordares FAR | ≤ 1 por 8 h de conversa/ruído contínuo |
| Wake word: rejeição FRR (30 falantes PT-AO, disjuntos do treino) | ≤ 5% |
| Standby: CPU média / RAM de modelos residentes | ≤ 2% / ≤ 30 MB |

## 4. Speech Engine — decisão por plataforma (honesta)

| Contexto | Provider primário | Fallback | Nota obrigatória na UI |
|---|---|---|---|
| Web (Chrome/Edge) | `SpeechRecognition` `pt-PT`, streaming | Whisper.cpp WASM lazy | Badge "transcrição pode usar serviço do navegador" — a API **não garante** processamento local |
| Web (Firefox/Safari) | Whisper.cpp WASM lazy (Firefox não tem a API) | texto digitado | "descarregar modelo de voz (~31 MB, uma vez)" só após clique |
| Tauri/WebView2 (desktop) | Whisper.cpp WASM lazy | texto digitado | `SpeechRecognition` não é fiável no WebView2 — não prometer |

Whisper: binário `whisper.cpp` (MIT) compilado a WASM, modelo `tiny` quantizado
q5_0 ≈ 31 MB (ggml, MIT), **nunca** no bundle inicial nem no precache PWA
(`vite.config.ts:37,42` exclui >8 MB de qualquer forma): descarregado uma vez
para Cache Storage com `CacheFirst` em `/models/**`. `pt-PT` testado primeiro
com falantes angolanos recolhidos na Fase 2; `language: 'pt'` forçado.

## 5. Wake Word Engine — o único modelo neuronal novo

Só entra em modo contínuo **opt-in** ("Detecção por voz: activada"), desligado
por defeito até passar os gates FAR/FRR da §3.

- **Modelo:** DS-CNN pequena (conv 3×3→32, 4 blocos depthwise-separable
  64/128/128/256, pooling global) sobre log-mel 40 bandas, janela 1 s @16 kHz
  (25 ms/10 ms). Saídas: `KIMA` / `OUTRO` / `SILÊNCIO`. Alvos: ≤600 KB INT8
  (teto duro 2 MB), treino Keras/TensorFlow livre, exportação **ONNX**,
  inferência `onnxruntime-web` (Apache-2.0) em worker, WASM CPU (sem WebGPU:
  determinístico em WebView2).
- **Anti-falso-positivo (mais importante que velocidade):** inferência só com
  VAD=voz; exige 3 janelas `KIMA ≥0,80` em 600 ms; cooldown 3 s pós-sessão;
  detector suspenso durante STT/TTS (eco da própria voz nunca acorda);
  limiar guardado em `localStorage` por utilizador (sensibilidade ajustável).
- **Dataset (treino fora da app, grátis):** recolha guiada **dentro do
  Assistente** (modo treino escondido): 20–30 voluntários × 30–50 repetições
  "Assistente Kima" (2 distâncias, 2 velocidades) + negativos ("Olá Kima",
  "assistente" sozinho, conversas, TV) + ruído ambiente (ventoinha, teclado,
  trânsito). Augmentação: ruído, reverb simulada, pitch/velocidade ±10%,
  volume. **Split disjunto por falante** — sem isto a precisão é teatro.
  Scripts em `scripts/voice-training/` (Python: TF/Keras, NumPy, librosa),
  artefactos copiados para `public/models/`; o utilizador final nunca instala nada.

## 6. Tiny NLU — cascata exacta (treino offline, inferência em TS puro)

```
texto STT → normalizer PT-AO → entidades-gazetteer (snapshot)
        → classificador esparso TF-IDF (palavras 1–2g + char_wb 3–5g)
        → BM25 sobre ~40 exemplos/intenção (só desempate top-3)
        → score final + confiança calibrada → executar | esclarecer | recusar
        → AssistantClassification (tipo existente) → runAssistantQuery
```

- **Treino (sklearn, BSD):** LogisticRegression balanceada sobre TF-IDF;
  dataset JSONL versionado (`scripts/voice-training/dataset.jsonl`):
  58 intenções × 40 frases PT-AO diversas (sinónimos, ordens, erros de STT
  típicos) ≈ 2 320 frases, com split 80/20 estratificado para o relatório de
  avaliação. Sementes geradas a partir dos handlers existentes e das
  sugestões de `buildDefaultSuggestions` (`engine.ts:442`).
- **Artefacto:** pesos **esparsos top-120 por intenção** (vocab ~5k →
  ~7k coeficientes) + índice BM25 dos exemplos, num só JSON gz
  (alvo ≤500 KB) em `public/models/nlu-v1.json`, carregado lazy na primeira
  sessão de voz. Inferência = pesquisa em dicionário + soma — sem ONNX, sem worker.
- As regras actuais (`classifyQuery`) ficam como **fallback permanente** e como
  árbitro: se a cascata divergir das regras numa intenção coberta por regra
  determinística forte (ex.: nº mecanográfico exacto), ganha a regra.
- Mapa intenção→módulo para o filtro de permissões vive num único sítio
  (`intentCatalog.ts`): `payroll.*→payroll`, `settings.*→settings`,
  `attendance.*→attendance`, etc., alinhado com `permissions.ts:17-28`.

## 7. Sessão de voz (FSM única, sem `setTimeout` espalhados)

Estados: `disabled → standby → listening → processing → speaking → standby`,
com `clarifying` como subestado de `listening`. Um ficheiro
(`src/lib/voice/session.ts`), transições testadas à parte. Saída de qualquer
estado por: Esc/botão, timeout de comando 8 s, fim de fala (silêncio 1,2 s
pelo VAD), 20 s máx. Conversação contínua opt-in: sessão aberta 30 s após a
resposta, perguntas seguintes **sem** wake word; sem resposta 2× → volta a standby.

Resposta por voz: `speechSynthesis`, voz `pt-*` melhor disponível (nunca
assumir voz angolana instalada), texto = `lead` sem Markdown, máx. 2 frases,
cancelável; opção só-visual/sonora nas definições. Durante `speaking`, STT e
wake word suspensos.

## 8. Ficheiros (mínimo cirúrgico)

**Novos:**
- `src/lib/voice/normalizer.ts` — normalização PT-AO + números/relativos falados
- `src/lib/voice/intentCatalog.ts` — 58 intenções: módulo, exemplos-semente, sensibilidade
- `src/lib/voice/classifier.ts` — cascata (gazetteer→esparso→BM25), usa extractores de `engine.ts`
- `src/lib/voice/session.ts` — FSM + memória de contexto (última entidade/período/resultados p/ "e ele?", "o segundo")
- `src/lib/voice/speech.ts` — providers Web Speech / Whisper (interface única), badge de privacidade
- `src/lib/voice/audio.ts` — getUserMedia 16 kHz + worklet VAD + ring buffer
- `src/lib/voice/speak.ts` — TTS (~60 linhas)
- `src/components/VoiceMicButton.tsx` — botão + indicador de estado + transcrição editável (tokens de `assistant-redesign.css`)
- `public/audio-worklet.js`, `public/models/{manifest.json,nlu-v1.json}` (+ `wakeword.onnx` na Fase 3)
- `scripts/voice-training/{dataset.jsonl,train_nlu.py,train_wakeword.py,evaluate.py}`
- `src/lib/voice/__tests__/{normalizer,classifier,session}.test.ts` (+ golden dataset)

**Alterações pontuais:** `AssistantContext.tsx` (chamar cascata antes de
`classifyQuery`; TTS opcional pós-resultado), `Assistant.tsx` +
`AssistantDrawer.tsx` (botão de microfone na ask-bar existente),
`vite.config.ts` (runtimeCaching `CacheFirst` para `/models/**`, sem COEP),
`AssistantClassification` ganha `confidence?: number` opcional em `engine.ts`.
**Intocados:** handlers, `permissions.ts`, payroll/attendance, `App.tsx` (Ctrl+K
e aba `assistente` já existem), Supabase.

## 9. Fases, prazos e gates

| Fase | Entrega verificável | Prazo |
|---|---|---|
| **0 — Push-to-talk** | Botão mic na ask-bar (aba + Ctrl+K drawer): Web Speech em Chrome, senão digitar; transcrição → `sendQuery`; indicador de estado; testes FSM/normalizer | 3–4 d |
| **1 — Cérebro rápido** | Dataset 2 320 frases, treino sklearn, cascata com confiança/esclarecimento, filtro por permissões, relatório ≥98%/≥98% no split de teste | 4–5 d |
| **2 — Wake word** | Recolha PT-AO (20–30 falantes), DS-CNN ONNX INT8, worker+VAD, gate FAR≤1/8h e FRR≤5% disjunto; opt-in só se passar | 6–10 d (depende de pessoas, não de código) |
| **3 — Whisper fallback** | WASM lazy q5_0, worker, Cache Storage; desbloqueia Firefox e Tauri; badge de privacidade | 3–4 d |
| **4 — Produção** | TTS configurável, modo contínuo, benchmark p95 em PC 4 GB, manifesto+hash dos modelos, docs de operação | 2–3 d |

Total típico **18–26 dias** de dev único — mas a Fase 2 é calendário de
recolha de áudio, não de programação. Sem dataset real, o wake word fica
**desligado** e o produto continua completo com push-to-talk.

## 10. Segurança e privacidade (herdadas, não reinventadas)

Áudio de standby processado só localmente e nunca gravado/transmitido; STT web
remoto sinalizado na UI sempre que activo; nenhuma escrita via voz na v1
(aprovação de escritas é fase separada do `plano-micromind`); modelo devolve
só intenção+entidades tipadas — nunca SQL/código; salários só com
`payroll: view` também na voz; microfone desligável num clique (tracks
paradas, estado `disabled`); HTTPS/localhost já exigidos pelo browser/Tauri.

## 11. Testes

Vitest (padrão actual): normalizer (acentos/erros STT/números falados),
classificador contra golden dataset (58×40, inclui frases ambíguas e
parafraseadas), ligação de nomes homónimos→esclarecimento, filtro de
permissões (utilizador sem folha nunca classifica `payroll.*`), transições da
FSM, micro-benchmark NLU <10 ms. Playwright/manual: mock de microfone não
valida wake word — validação acústica faz-se com ficheiros WAV do dataset
reproduzidos no harness `evaluate.py`, nunca "funcionou no meu PC".

## 12. Riscos assumidos

1. **Chrome `pt-PT` pode ser remoto** → transparência na UI + Whisper local como alternativa real, não promessa.
2. **WebView2 sem `SpeechRecognition` fiável** → desktop depende do Whisper (Fase 3); até lá, desktop usa push-to-talk com texto corrigível.
3. **Wake word com sotaques PT-AO diversos é o risco nº1 do produto** → gate FAR/FRR disjunto por falante; fail-safe = botão.
4. **Aba em background suspende áudio** (limitação do browser) → standby só com app visível/activa; sem promessa de background.
5. **`hr.tsx` monolito** → voz recebe snapshot por injecção via `AssistantContext`, zero lógica nova dentro dele.
