# Plano — Text-to-speech do Assistente no browser: Piper int8 (default) + fallback nativo

> Documento de aprovação e acompanhamento. Mantém o contrato público actual
> (`speakPt(text, { onEnd })` / `stopSpeaking()`), troca o motor predefinido
> para **Piper quantizado int8 a correr no browser** e mantém a voz nativa
> (`speechSynthesis`) como fallback automático. Sem servidor, sem instalador:
> 100% web, custo de hosting zero. Base: [rhasspy/piper](https://github.com/rhasspy/piper)
> (MIT) e vozes `rhasspy/piper-voices` no Hugging Face.

## 1. Ponto de partida

- TTS actual: `src/lib/voice/speak.ts` — `speechSynthesis` com watchdog
  frágil (handles de `onend` que não disparam em várias vozes, caps de
  15–60 s, `activeToken` anti-corrida). Voz: melhor `pt-*` instalada; em
  Angola tipicamente **não há voz PT instalada** e cai-se na voz do sistema,
  inconsistente entre máquinas — é essa a lacuna que este plano fecha.
- Quem chama: `AssistantContext.tsx` (opção `speak` pós-resposta) e
  `VoiceOverlay.tsx` (conversa contínua depende de `onEnd` — 10+ sítios com
  `stopSpeaking()`). Nenhum deles muda.
- Preparação de texto reutiliza-se sem alteração na v1:
  `normalizeTextForSpeech` em `src/lib/voice/speechText.ts` (Markdown fora,
  números por extenso PT-AO, siglas soletradas «I N S S», moeda, fracções;
  máx. 2 frases / 420 caracteres) e `toSpeechText` no `normalizer.ts`.
- Guarda a manter: nunca falar quando o resultado é `denied`
  (`AssistantContext` já só chama `speakPt` fora desse caso) — o TTS nunca
  lê salários sem `payroll: view` (plano Kima Voice §4).
- App: **só web** (`web:build` + Vercel). Qualquer modelo tem de correr no
  browser do utilizador — por isso o critério decisivo é o peso do download.

## 2. Decisão: Piper int8 predefinido, nativo como fallback

| Motor | Download (1×) | Qualidade | Veredicto |
| --- | --- | --- | --- |
| **Piper int8** (`pt_BR-faber-medium` quantizado) | **~18 MB** voz (+ ~34 MB de runtimes WASM em CDN) | Clara, prosódia neutra; RTF ≈ 0,41 medido em browser | **Predefinido** |
| Voz nativa (`speechSynthesis`) | 0 MB | Depende do SO; pode não haver PT | **Fallback automático** |
| Kokoro q8 (`pf_dora`, via `kokoro-js`) | ~88 MB | Mais natural/expressiva | Opcional futuro, só se a audição reprovar o Piper |
| MMS-TTS-POR quantizado | ~38 MB | Boa (VITS 16 kHz) | Fora: licença CC-BY-NC (não comercial) |
| Piper fp32 original | ~63 MB/voz | Idem int8 para leitura de resultados | Só fonte para gerar o int8 |

- Voz predefinida: `pt_BR-faber` (CC0 — uso comercial livre; candidatas
  equivalentes CC0: `cadu`, `jeff`). Vozes com licença NC/ND ficam de fora.
- O int8 (~17 MB contra 63 MB) mantém a inteligibilidade nas medições
  públicas disponíveis; mesmo assim passa pelo gate de audição da Fase 0.
- Runtime no browser: onnxruntime-web (`/wasm`, 1.31.1) + fonetizador espeak-ng
  em WASM, dentro de um Web Worker (a UI nunca bloqueia). A 1.18 não tinha
  kernel WASM para `ConvInteger` (ops do int8) e a sessão não abria; a 1.31.1
  executa o modelo. O fonetizador é um script clássico (`createPiperPhonemize`,
  não módulo ES) e é carregado por `new Function` no worker, uma única vez
  (o módulo WASM do espeak-ng tem ~18 MB de dados e é reutilizado em todas as
  frases). Com threads WASM (COOP/COEP: `same-origin` + `credentialless` em
  Vite e `vercel.json`) o RTF medido no browser é ≈ 0,55 (≈ 1,4 s para gerar
  2,6 s de fala, primeiro áudio em ~1,0–1,5 s); sem isolamento cai para 1
  thread e RTF ≈ 1,7 (só em ambientes sem headers, ex.: webview Tauri).
- Ficheiro int8 gerado por nós a partir do ONNX oficial (quantização
  dinâmica int8, script versionado), servido de CDN pública com revisão
  pinada + SHA-256 verificado no cliente: Hugging Face (repo do projecto ou
  espelho pinado do upstream) de preferência; nunca `latest` em runtime.
  O utilizador descarrega uma vez (~17 MB), fica em Cache API e nunca mais
  usa rede para falar.

## 3. Objectivos e métricas de aceitação

| Métrica | Meta |
| --- | --- |
| Inteligibilidade PT-AO (20 frases RH, 3 ouvintes) | ≥ 90% das palavras-chave percebidas |
| Download na primeira utilização | Voz ~18 MB + runtimes ~34 MB (uma vez, depois cache), com progresso visível e cancelável |
| Primeiro áudio (voz em cache) | < 300 ms (desktop) / < 800 ms (telemóvel modesto) |
| RTF de síntese | < 1,0 nos aparelhos-alvo |
| Fallback para nativo | 100% dos casos de falha testados (sem rede, sem WASM, voz corrompida) |
| `onEnd` | exactamente 1× por pedido, incluindo cancelamentos |
| Testes existentes | suite completa verde |

## 4. Fases

### Fase 0 — Spike: voz int8, runtime e gate de audição (1–2 dias)

- Descarregar `pt_BR-faber-medium.onnx` (+ `.onnx.json`) da revisão pinada
  de `rhasspy/piper-voices`; gerar o int8 com onnxruntime
  (`quantize_dynamic`, pesos int8) num script descartável em `tools/tts/`;
  confirmar tamanho (~17 MB) e registar o SHA-256.
- Protótipo descartável no browser (espeak-ng WASM + onnxruntime-web, ou
  sherpa-onnx se ganhar em bundle/API): gerar as mesmas 20 frases RH da
  audição — já passadas por `normalizeTextForSpeech` (nomes angolanos,
  montantes por extenso, «I N S S», percentagens, datas) — com a voz faber
  int8, a faber fp32 (referência) e a voz nativa actual.
- Audição por 3 pessoas (pelo menos uma angolana): transcrição das
  palavras-chave + preferência. Medir RTF e pico de RAM num telemóvel
  modesto e num desktop típico; medir tamanho real do bundle do runtime.
- **Gate:** int8 ≥ 90% e RTF < 1 nos dois aparelhos → Piper int8 é o
  predefinido. Se o int8 falhar mas o fp32 passar → predefinido fp32 (63 MB)
  com aviso de tamanho. Se ambos falharem → parar e reportar; Kokoro q8
  (secção 7) entra como alternativa, não se disfarça voz má como «boa».

### Fase 1 — Motor Piper no browser atrás do contrato actual (2–3 dias)

- Novo worker (`src/lib/voice/piper.worker.ts`) com o runtime escolhido:
  recebe texto já normalizado, devolve amostras 22,05 kHz por frase.
  `speak.ts` passa a orquestrar: fila por frase — sintetiza a seguinte
  enquanto a actual toca (`Audio` + object URL), com o mesmo token
  anti-corrida de hoje.
- Descarregamento da voz: na primeira fala com motor Piper, com progresso
  reportado por callback (UI mostra «A descarregar voz (17 MB)…» com
  cancelar); SHA-256 verificado antes de usar; gravação em Cache API
  (`kima-tts-v1`) para as seguintes. Falha de rede/hash → marca a voz como
  indisponível nesta sessão e segue para o nativo.
- `stopSpeaking()`: cancela a vaga actual (abort + pausa do áudio); síntese
  em curso no worker não é interrompível — o worker e a sessão ONNX ficam
  vivos (recriá-los custa ~3 s) e só a fila pendente é descartada.
- Cadeia, sempre nesta ordem: Piper (voz em cache) → Piper (descarregar) →
  nativo → silêncio com `onEnd` 1×. Timeout curto por frase: Piper lento
  demais num aparelho fraco desiste para o nativo nessa sessão.

### Fase 2 — Configuração (1 dia)

- Definições de voz (onde já existir secção de voz; senão, mínimo em
  Configurações): motor `Piper (predefinido) | Nativo | Desligado`, voz
  (faber/cadu/jeff, só CC0, cada uma o seu descarregamento com tamanho
  indicado), velocidade (length scale 0,8–1,2).
- Persistência em localStorage (`kima.tts.*`). «Remover voz descarregada»
  para libertar os ~17 MB. Primeira descarga automática só quando o
  utilizador activar a fala (botão de voz) — nunca em segundo plano no
  arranque da app.

### Fase 3 — Texto falado específico do Piper (0,5–1 dia)

- Manter `normalizeTextForSpeech`/`toSpeechText` (v1). Ajustar só o que a
  audição mostrar: espeak-ng erra siglas e nomes estrangeiros — a camada
  actual já soletra «I N S S», expande kz/percentagens e escreve números
  por extenso; acrescentar só entradas comprovadas pela audição, sempre em
  `speechText.ts` com os testes dessa camada actualizados.
- Manter o tecto de 2 frases/420 caracteres: frases curtas sintetizam mais
  depressa e a fila por frase mantém a conversa contínua fluida.

### Fase 4 — Testes e aceitação (1 dia)

- Unitários: cadeia de fallback com worker/rede simulados (sem rede,
  hash errado, WASM indisponível, cancelamento durante descarga e durante
  síntese), `onEnd` exactamente 1×, cache hit não volta à rede, definições
  persistem.
- Repetir a audição da Fase 0 com a voz final empacotada (gate assinalado
  neste plano) e medir primeiro áudio/RTF nos aparelhos-alvo.

### Fase 5 — Opcional: Kokoro se o Piper não passar

- Só se o gate reprovar o Piper: `kokoro-js` com `pf_dora` q8 (~88 MB
  opt-in, download do Hugging Face `onnx-community/Kokoro-82M-ONNX`),
  mesmo contrato e mesmo fallback nativo. Fora do caminho crítico e sem
  servidor (o pacote Python nazdridoy/kokoro-tts não corre no browser).

## 5. Ficheiros

- Novos: `src/lib/voice/piper.worker.ts`, `tools/tts/` (script de
  quantização int8 + registo de hashes), registo da audição da Fase 0
  neste ficheiro.
- Alterados: `src/lib/voice/speak.ts` (orquestração + fallback, mesmo
  contrato), `src/lib/voice/session.ts` ou settings existentes (config
  TTS), `src/lib/voice/speechText.ts` (só ajustes da audição),
  `docs/plano-kima-voice-rh.md` (Fase 4 «TTS configurável» passa a apontar
  para este plano).
- Documento: `docs/plano-tts-piper-kima-rh.md` (este).

## 6. Riscos e controlo

- **Qualidade do int8** — pode degradar vozes específicas: gate de audição
  por voz antes de ela entrar (só CC0 entram na lista).
- **Fonetizador** — espeak-ng erra siglas/nomes: mitigado pelo
  `speechText.ts`; a audição inclui deliberadamente nomes angolanos e
  siglas de RH.
- **Aparelhos fracos / Safari** — WASM single-thread pode ficar lento e o
  Safari despeja caches sob pressão: timeout por frase com queda para o
  nativo, `navigator.storage.persist()`, e remoção manual da voz.
- **CDN do modelo** — depender de ficheiro pinado em CDN pública (revisão +
  SHA-256 no cliente); se o espelho falhar, o fallback é a voz nativa, nunca
  uma app muda.
- **Licenças** — código Piper MIT; vozes por licença própria: só CC0
  (faber/cadu/jeff) são distribuíveis aqui; cada voz nova exige leitura da
  sua licença antes de entrar na lista.

## 7. Esforço

| Fase | Estado | Esforço |
| --- | --- | --- |
| 0 Spike int8 + runtime + audição | Feita (técnica); audição pendente | 1–2 dias |
| 1 Motor Piper no browser | Feita | 2–3 dias |
| 2 Configuração | Feita | 1 dia |
| 3 Texto falado | Feita (sem ajustes novos) | 0,5–1 dia |
| 4 Testes e aceitação | Feita (automáticos); audição pendente | 1 dia |
| 5 Kokoro (opcional, se reprovar) | Por fazer | separado |

Total previsto: 5,5–8 dias (sem a Fase 5), custo corrente zero. Spike
medido: int8 gerado com 18,6 MB sintetiza 11,7 s de frases RH em 1,5 s
(RTF ≈ 0,13 em CPU desktop, RMS ≈ fp32). Falta só a audição humana do
gate — se reprovar, a Fase 5 entra.
