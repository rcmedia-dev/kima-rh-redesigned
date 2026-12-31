# VIDEO.md — Kima RH · «Do ponto ao recibo»

> Guia do vídeo promocional **Kima RH** em Remotion.
> Estado atual: 108,10 s · 1280×720 · 30 fps · 16:9 · música lo-fi + efeitos sonoros.
> Locução VoiceStudio **adiada** (não incluída nesta versão).

---

## Versão atual — HyperFrames (substitui o Remotion)

> Vídeo focado nas telas **Geral** (Visão Geral, Aprovações) e **Pessoas** (Funcionários, Cargos, Departamentos), com **gravações reais da app** (cursor + ações reais).
> Projeto: `promo-videos/geral-pessoas/` · **79 s · 1920×1080 · 30 fps** · música lo-fi reutilizada · H.264/AAC.
> Versão **benefícios** (menos tour de funcionalidades): «Rapidez, eficiência e modernidade no seu RH.» → Visão Geral → «Cadastre os seus funcionários em minutos.» → formulário real → «Folha calculada automaticamente. INSS e novo IRPS incluídos.» → detalhe real da folha (IRPS −22.500 AOA visível) → «Salário pago. Recibo gerado na hora.» → fluxo real Aprovar→Marcar como pago → **mockup mobile**: «O colaborador, com tudo no bolso.» → ponto por **QR** (scan + «Entrada registada») → «Férias pedidas no telemóvel.» → «O RH aprova num clique.» (Aprovações real) → «Recibo pronto, no telemóvel dele.» (INSS/IRPS/líquido 491.600 Kz) → outro «Rapidez. Eficiência. Modernidade.» + `rh.kima.ao`. Enquadramento texto-centrado→UI mantido; `<video>` arranca quando a moldura entra. Clips novos: `employee-new`, `payroll-detail`, `payroll-pay` (script `capture.mjs`).
> Clips: `promo-videos/geral-pessoas/scripts/capture.mjs` (Playwright + Chrome do sistema; requer app em `localhost:5173`) → `assets/clips/*.mp4` (1280×720). Regravar: `node scripts/capture.mjs [dashboard|approvals|employees|roles|departments]`.
> Registry/skills HyperFrames usados: `browser-device-stage`, `cinematic-zoom`, `blur-in` descarregados com `hyperframes add` (ficam em `compositions/components/`); as cenas usam moldura de browser própria + receita blur-in, porque montar o stage ×5 colide ids/timeline.
> Comandos: `cd promo-videos/geral-pessoas && npm run check` · `npx hyperframes snapshot --at 2,9,20,30,39.5,48.5,57` · `npm run render` → `renders/*.mp4`.
> Cópias publicadas: `promo-videos/kima-rh-geral-pessoas.mp4` e `public/video-kima-rh-preview.mp4` (substitui a prévia do Remotion).
> O Remotion em `video-kima-rh/` fica como **legado** — não apagar: guarda `audio/narration.json` e o SFX da versão de 108 s. MCP hosted do HyperFrames configurado em `~/.config/opencode/opencode.jsonc` (requer login HeyGen: `opencode mcp auth hyperframes` + reiniciar o OpenCode).

---

## Camada 0 · Card

| Campo | Valor |
|---|---|
| Título | **Kima RH — Do ponto ao recibo, tudo no lugar.** |
| Duração | 108,10 s (3243 frames a 30 fps) |
| Formato | 1280×720, 30 fps, H.264, AAC 44,1 kHz estéreo |
| Língua | Português de Angola (pt-AO) no ecrã |
| Público | Donos de PME e diretores de RH em Angola (20–250 colaboradores) |
| Dor | Folha em Excel, faltas sem justificação, férias em conflito, horas extras esquecidas, défice de tesouraria |
| Promessa | Uma plataforma para pessoas, frequência, ausências, escalas e folha — com portal do colaborador no telemóvel |
| Prova | 7 ecrãs reais da app Kima RH (Visão Geral, Aprovações, Funcionários, Frequência, Licenças e Férias, Escalas, Folha de Pagamento) + fluxos animados |
| Tom | Direto, calmo, confiante. Mostra produto, não stock. |
| CTA final | «Peça uma demonstração.» · `rh.kima.ao` |
| Nota legal | Sem água «Video made by Impact Frames», sem assets nem logótipo SmartWorking. |

---

## Camada 1 · Visão geral

**Estrutura em 3 atos**

1. **Ato 1 — A dor (0:00–0:43,3).** A empresa cresce, o RH continua em folhas de cálculo. Excel com 180 linhas, défice no fim do mês, erros e horas extras esquecidas.
2. **Ato 2 — O produto (0:43,3–1:04,6).** Vitrine da UI real: quatro módulos, aprovação num clique com atualização da folha, equipa no sistema. Depois, os ganhos sem números inventados.
3. **Ato 3 — O resultado (1:04,6–1:48,1).** Sem retrabalho, fluxo Ponto → Frequência → Folha → Recibo, posicionamento, mapa de Angola, cartões da UI real, cortes de prova, marca e convite.

**Mensagem única:** *O Kima RH liga o ponto, as ausências e a folha num só sítio — e o colaborador acompanha no telemóvel.*

**Lógica do produto a respeitar no vídeo**
- Um só registo de colaborador alimenta todos os módulos.
- Aprovar uma ausência atualiza a frequência e a folha.
- A folha calcula INSS, IRT e faltas com regras configuráveis e emite recibo.
- O portal do colaborador funciona no telemóvel: férias, recibos, escalas, comunicados e ponto.
- O ponto por QR só existe na app **Android**; o vídeo mostra o telemóvel, sem prometer leitura de QR em desktop.
- Valores sempre em **Kz (AOA)**. Empresa de demonstração: **Kima Serviços, Lda.**, com **6 colaboradores** e **7 módulos**.
- Folha de referência: **2 966 400 Kz** de total líquido, 6 colaboradores (valores reais da UI de demonstração).

---

## Camada 2 · Kit de identidade Kima RH

### Cores (tokens reais do design system)

| Uso | Token | Hex |
|---|---|---|
| Marca principal | `--ds-brand` | `#7C3AED` |
| Marca forte | `--ds-brand-strong` | `#6D28D9` |
| Texto marca sobre claro | `--ds-brand-ink` | `#5B21B6` |
| Gradiente assinatura | `--ds-gradient` | `135° #7C3AED → #6366F1` |
| Índigo de apoio | `--ds-indigo` | `#6366F1` |
| Tinta / fundo escuro | `--ds-ink` | `#0F172A` |
| Superfície clara | `--ds-surface` | `#FFFFFF` |
| Tela | `--ds-canvas` | `#F4F5F9` |
| Sucesso (dinheiro, aprovação) | `--ds-success` | `#10B981` |
| Alerta (pendente) | `--ds-warning` | `#F59E0B` |
| Erro (rejeição, atraso) | `--ds-danger` | `#F43F5E` |
| Informação | `--ds-info` | `#3B82F6` |

**Substituições face ao original:** laranja/vermelho → roxo/índigo. Verde mantém-se para poupança e confirmação. Preto quente → azul-tinta `#0F172A`. Sem emojis; ícones Lucide.

### Tipografia
- Família única: sans geométrica do sistema (a mesma da app).
- Pesos: 800 para números e títulos de impacto; 600–700 para texto de interface; 500 para legendas.
- Números sempre com `tabular-nums` (datas, Kz, percentagens, horas).
- Legibilidade mínima em 720p: 28 px para legendas, 90 px+ para palavras-âncora, 160 px+ para números heróis.
- Contraste: texto claro só sobre fundo escuro; nada de lilás sobre branco nem branco translúcido sobre UI clara.

### Marca e componentes
- Logótipo: quadrado arredondado com gradiente da marca e as letras **RH**; wordmark «Kima RH».
- Cartões: raio 16–24 px, contorno `#E6E8EF`, sombra suave, fundo branco; variante escura translúcida com contorno `rgba(255,255,255,0.12)`.
- Pílulas de estado: Pendente (âmbar), Aprovada (verde), Rejeitada (rosa), Rascunho (âmbar), Pago (verde).
- Ícones: traço 1,75–2 px, estilo Lucide.
- Interface: 7 capturas reais da aplicação em `video-kima-rh/public/ui/*.png` (dados fictícios da Kima Serviços, Lda.).

### Movimento
- Easing padrão: `cubic-bezier(0.22, 1, 0.36, 1)`; entradas 240–320 ms; números 1,2–1,8 s.
- Micro-movimento de UI: hover, preenchimento de barras, roll de valores, cartões a encaixar, cursor com clique.
- Cursor apresentador: seta em gradiente roxo, com leve mola (spring). Aparece em S01 (gancho) e S13 (clique em Aprovar).

---

## Camada 3 · Mapa e linha temporal

27 sequências na timeline (`video-kima-rh/src/KimaVideo.tsx`), 3243 frames a 30 fps.

| Seq. | Tempo (s) | Texto no ecrã (pt-AO) | Visual Kima RH | Movimento | Módulo / prova |
|---|---|---|---|---|---|
| S01 | 0:00,0–0:05,9 | «Vamos falar da sua equipa.» → «da sua empresa.» → «Cresceu. E o RH acompanhou?» | Tinta + halo violeta; grelha de folha em perspetiva; cursor | Palavras entram por palavra; cursor desliza | Dor |
| S02 | 0:05,9–0:07,9 | «Ganha mais trabalho.» → «Mas…» | Gradiente roxo/índigo; ícone de folha faz *flip* e vira «RH» | Flip 3D com mola | Dor |
| S03 | 0:07,9–0:11,5 | «folha_pagamento.xlsx·Sheet1»; estados Pago / Pendente / Atrasado; alerta «O dinheiro não chega para a folha» | Folha Excel escura com 180 linhas em scroll; rodapé: Linhas, Folha processada, Disponível, Défice (Kz) | Scroll imenso; 78 % pagos; alerta final; contas fecham | Folha (AOA) |
| S04 | 0:11,5–0:15,1 | Cartões «Ponto 08:02», «Faltas por justificar 6», «Férias em conflito 2» | Três cartões escuros translúcidos | Stagger 180 ms; contadores; barras | Frequência, Licenças |
| S05 | 0:15,1–0:17,1 | Roda «A preparar a folha…» → «Folha de Dezembro · Kima Serviços, Lda. · 6 colaboradores» | Cartão escuro com linhas de tabela a esqueleto | Roda para; cartão sobe | Folha |
| S06 | 0:17,1–0:21,8 | «a preencher…»; «6» «Colaboradores»; lista de funções | Leque de 7 cartões «Vaga Técnica»; número 6 grande | Leque abre; funções entram em cascata | Equipa (6 colaboradores) |
| S07 | 0:21,8–0:24,1 | «todos fazem assim» → «até deixar de funcionar.» | Tinta escura; linha de progresso | Fade + slide curto | Dor |
| S08 | 0:24,1–0:31,1 | «o seu tempo» → «a fugir — erros na folha» → «horas extras esquecidas» | Fita 3D índigo; cartões «Horas do mês 214 h», «Erros na folha 12 %», «Horas extras» | Valores em odómetro; linhas e barras; 3.º cartão entra a tempo | Frequência → Folha |
| S09 | 0:31,1–0:33,1 | «2 966 400 Kz — de folha processada à mão, todos os meses» | Fundo branco; número herói em gradiente de tinta | Contador rola e assenta | Folha (AOA) |
| S10 | 0:33,1–0:40,1 | Cartão «Erros ▲12 ◆6 ●0»; «Em 1 minuto» | Máscara triângulo → estrela → círculo; etiquetas «Rascunho»; círculo verde «0 erros» | Morph de máscara; typewriter | Folha |
| S11 | 0:40,1–0:43,3 | «E o pior?» → «Agora» → «imagine» | Roxo liso → tinta → palavra 3D «imagine» com halo roxo | Corte + revelação luminosa; 1,6 s de leitura | Transição |
| S12 | 0:43,3–0:52,1 | «Tudo no mesmo sítio» + chips Frequência / Licenças / Escalas / Folha | 4 ecrãs reais: Frequência, Licenças e Férias, Escalas, Folha de Pagamento | 2,2 s por ecrã; chips acendem; zoom lento | UI real: Frequência, Licenças, Escalas, Folha |
| S13 | 0:52,1–0:58,5 | «Pedidos com motivo e anexo.» → «Aprova num clique.» → «A folha atualiza-se sozinha.» | Ecrã real de Aprovações; cursor clica em Aprovar; toast «Pedido aprovado» → ecrã real da Folha; toast «Folha atualizada» | Cursor com mola; anel de clique; troca de ecrã; push-in na folha | UI real: Aprovações → Folha |
| S14 | 0:58,5–1:01,5 | «Dentro da sua equipa» → «Tudo no sistema.» | Ecrã real de Funcionários | Janela sobe com mola; pílula escura «6 colaboradores · 7 módulos» | UI real: Funcionários |
| S15a | 1:01,5–1:04,6 | «Menos trabalho manual»; «Horas — poupadas em tarefas manuais» | Fundo tinta + halo; palavra herói em gradiente | Palavra cresce com mola; zoom lento | Retorno |
| S15b | 1:04,6–1:07,6 | «De repente, a sua folha»; «2 966 400 Kz — todos os meses» → «Folha paga · 2 966 400 Kz · dentro do prazo» | Valor verde → cartão verde «Folha paga» com cursor | Contador; troca para cartão | Folha |
| S16 | 1:07,6–1:09,6 | «Produtividade»; «Sem retrabalho — Um só registo, do ponto ao recibo.» | Blob roxo no canto; barras a subir; «A sua vantagem competitiva» | Blob cresce; barras sobem | Retorno |
| S17a | 1:09,6–1:11,6 | «Aprovar num clique» / «Folha sem erros» / «Tudo em ordem» | Ecrã dividido roxo/índigo em três colunas com ícones | Wipe diagonal de entrada | Produto |
| S17b | 1:11,6–1:14,0 | «Um só registo.» → «Do ponto ao recibo, sem reescrever dados.» | Fundo gradiente; ícones de Excel, WhatsApp, papel e agenda espalham-se; logótipo «RH» | Ícones caem e somem; logótipo assenta | Produto |
| S18 | 1:14,0–1:18,5 | «Simples.» → «Feito a tempo.»; «O mesmo dado alimenta a frequência, a folha e o recibo.» | Branco; token central com padrão QR; 3 anéis com 4 chips de perfil; barra «Ponto · Frequência · Folha · Recibo» | Anéis abrem; chips em órbita lenta sem sobrepor; barra enche | Frequência / Folha |
| S19 | 1:18,5–1:23,2 | Kima RH «não é só software de RH.» → «Mais um Excel? Não.» → «É outra forma de gerir pessoas.» | Tinta; logótipo; ícone Excel com selo vermelho «X»; cartões de 4 colaboradores | Logótipo entra; cartões sobem | Posicionamento |
| S20 | 1:23,2–1:27,6 | «Do ponto ao recibo.» → «A sua equipa, em qualquer lugar.»; «Portal do Colaborador no telemóvel» | Mapa estilizado de Angola (continente + Cabinda) com pinos em Luanda, Cabinda, Benguela e Huambo | Mapa entra; pinos surgem em sequência; pílula aparece | Portal do Colaborador |
| S21 | 1:27,6–1:33,2 | «O Kima trata do resto.» | Gradiente roxo; 4 cartões com UI real caem inclinados (Aprovações «6 por decidir», Folha «100 % processada», Frequência «5 registos hoje», Licenças «Pedidos, saldos e regras») | Cartões caem e assentam à volta do texto | Produto completo |
| S22 | 1:33,2–1:39,4 | «Aprovações num clique» → «Folha pronta a pagar» → «Portal no telemóvel» → «Pronto para auditoria» | Cortes rápidos sobre tinta; ícone + frase em branco/verde | Tipografia cinética de 1,5 s por frase | Prova |
| S23 | 1:39,4–1:41,8 | Logótipo Kima RH + «rh.kima.ao»; «Kima RH: gestão de pessoas, frequência e folha.» | Tinta com halo violeta | Logótipo assenta; pílula do site surge | Marca |
| S24 | 1:41,8–1:47,3 | «Peça uma demonstração.» → «Do ponto ao recibo, tudo no lugar.» + `rh.kima.ao` | Tinta lisa | 2,4 s na primeira frase; segunda parte fixa até ao fim | CTA |
| S25 | 1:47,3–1:48,1 | — | Preto | Fim | — |

---

## Camada 4 · Detalhe por cena (spec de animação)

### S01–S03 · Gancho e dor
- **S01:** tinta `#0F172A` com halo radial roxo; grelha de folha translúcida em perspetiva; cursor 3D roxo com mola. Três frases com ~2 s cada.
- **S02:** gradiente roxo → índigo; ícone de folha 3D faz *flip* e transforma-se no quadrado «RH».
- **S03:** folha `folha_pagamento.xlsx` com 180 linhas em scroll (34 px por linha); estados Pago (78 %), Pendente, Atrasado (40 linhas). Salários em Kz (320 000–720 000). Rodapé: `Linhas 180/180`, `Folha processada`, `Disponível` (82 % da folha) e `Défice` (18 %) — as contas fecham. Alerta final: «O dinheiro não chega para a folha» + «40 funcionários em atraso · défice de … Kz».

### S04–S08 · O caos operacional
- **S04:** 3 cartões escuros translúcidos com stagger de 180 ms; contadores; barras de estado.
- **S05:** roda de carregamento → cartão «Folha de Dezembro · Kima Serviços, Lda. · 6 colaboradores» com linhas em esqueleto.
- **S06:** oval roxo; leque de 7 cartões «Vaga Técnica»; número «6» em 228 px; lista de 5 funções que espelham os 6 colaboradores da app.
- **S07:** tinta; «todos fazem assim» → «até deixar de funcionar.»; linha de progresso.
- **S08:** fita 3D índigo; cartões «Horas do mês 186 → 214 h», «Erros na folha 12 %» e «Horas extras» (entra 3,5 s antes do fim); linhas e barras a preencher.

### S09–S11 · A viragem
- **S09:** fundo branco; `2 966 400 Kz` em 186 px; contador rola em 1,4 s.
- **S10:** cartão branco mascarado (`triângulo → estrela → círculo`); etiquetas «Rascunho»; círculo verde «0 erros»; legenda typewriter.
- **S11:** «E o pior?» (roxo liso) → «Agora» (tinta) → «imagine» em 3D com halo roxo; 96 frames (~3,2 s).

### S12–S14 · UI real
- **S12 (8,8 s):** 4 ecrãs reais em sequência, 2,2 s cada, com chips de módulo no topo e zoom lento de 2,5 %.
- **S13 (6,3 s):** Aprovações reais com cursor a clicar em «Aprovar» (anel de clique + toast «Pedido aprovado»); troca para a Folha de Pagamento com push-in e toast «Folha atualizada»; três legendas de ~2 s.
- **S14 (3,0 s):** Funcionários reais; «Dentro da sua equipa» → «Tudo no sistema.»; pílula escura `6 colaboradores · 7 módulos` no canto inferior direito.

### S15–S18 · Retorno e prova
- **S15a:** «Menos trabalho manual»; «Horas» em 220 px com gradiente; «poupadas em tarefas manuais»; zoom lento.
- **S15b:** «De repente, a sua folha»; `2 966 400 Kz` verde → cartão «Folha paga · 2 966 400 Kz · dentro do prazo»; cursor.
- **S16:** blob roxo; «Produtividade»; «Sem retrabalho — Um só registo, do ponto ao recibo.»; barras decorativas; «A sua vantagem competitiva».
- **S17a:** split diagonal roxo/índigo: «Aprovar num clique» / «Folha sem erros» / «Tudo em ordem».
- **S17b:** ícones de Excel, WhatsApp, papel e agenda espalham-se e caem; logótipo «RH»; «Um só registo.» → «Do ponto ao recibo, sem reescrever dados.»
- **S18:** branco; token central com padrão QR; 3 anéis; 4 chips de perfil em órbita lenta, separados 90°; «Simples.» → «Feito a tempo.» em tinta/roxo forte; barra com marcos «Ponto · Frequência · Folha · Recibo».

### S19–S21 · Posicionamento e alcance
- **S19:** logótipo Kima RH; «não é só software de RH.»; ícone Excel com selo circular vermelho «X» legível; «Mais um Excel? Não.»; «É outra forma de gerir pessoas.»; 4 cartões de colaboradores.
- **S20:** mapa estilizado de Angola (continente + Cabinda) em painel índigo/roxo; pinos em Luanda, Cabinda, Benguela e Huambo; «Do ponto ao recibo.» → «A sua equipa, em qualquer lugar.»; pílula «Portal do Colaborador no telemóvel».
- **S21:** gradiente roxo; «O Kima trata do resto.» ao centro; 4 cartões com capturas reais caem à volta.

### S22–S25 · Fecho e CTA
- **S22:** 4 frases de ~1,5 s: «Aprovações num clique» → «Folha pronta a pagar» → «Portal no telemóvel» → «Pronto para auditoria»; ícone + frase; verde para resultados.
- **S23:** logótipo + «rh.kima.ao»; subtítulo 26 px a 85 % de opacidade.
- **S24:** «Peça uma demonstração.» (2,4 s) → «Do ponto ao recibo, tudo no lugar.» + pílula `rh.kima.ao` (3,2 s).
- **S25:** preto.

---

## Camada 5 · Áudio

- **Música:** `public/zephiramusic-lofi-reel-588906 (1).mp3` (lo-fi do utilizador), cortada a 108,1 s com fade-out.
- **Efeitos sonoros:** sintetizados em `video-kima-rh/audio/make_music_sfx.py` (`audio/sfx.wav`), com whooshes nos cortes e nos eventos-chave, cliques e chimes nos momentos de interface (Aprovar, Folha paga, 0 erros, fecho).
- **Mistura atual:** `video-kima-rh/audio/mix_lofi.m4a` — música a 0,55, SFX a 0,7, limiter 0,95, ~−19,2 LUFS, 108,1 s.
- **Vídeo final:** `video-kima-rh/out/video-kima-rh-music-sfx.mp4`; cópia em `public/video-kima-rh-preview.mp4`.
- **Locução:** adiada. Guião em `video-kima-rh/audio/narration.json` (24 linhas, já alinhado à timeline de 108,1 s) e gerador `video-kima-rh/audio/build_voice.py` (VoiceStudio local). Quando a voz existir, misturar voz + música com *ducking* + SFX.

---

## Camada 6 · Plano de produção

### Stack
- **Remotion (React + TypeScript)** para todas as cenas: `video-kima-rh/src/`.
- **ffmpeg** para mistura de áudio, mux e exportação.
- **Python + numpy** (`/tmp/audiovenv/bin/python`) para gerar `audio/sfx.wav`.

### Estrutura
```
video-kima-rh/
  src/
    KimaVideo.tsx        # timeline (27 sequências, 3243 frames)
    theme.ts             # tokens --ds-*, DURATION_FRAMES=3243
    components/          # base, Phrase, Ui
    scenes/
      act1.tsx           # S01–S11 (inclui S03 folha Excel)
      demo.tsx           # S12, S13, S14, S21 com UI real
      act2.tsx           # S15a–S18 (S12–S14 antigas não usadas)
      act3.tsx           # S19–S25
  public/ui/*.png        # 7 capturas reais da app
  audio/
    make_music_sfx.py    # gera sfx.wav (e music.wav) para 108,1 s
    sfx.wav, mix_lofi.m4a
    narration.json, build_voice.py
  out/video-kima-rh.mp4
  out/video-kima-rh-music-sfx.mp4
```

### Comandos
```bash
cd video-kima-rh
npx tsc --noEmit
npx remotion render src/index.ts KimaRH out/video-kima-rh.mp4 --concurrency=4
ffmpeg -y -i out/video-kima-rh.mp4 -i audio/mix_lofi.m4a \
  -map 0:v:0 -map 1:a:0 -c:v copy -c:a copy -shortest \
  out/video-kima-rh-music-sfx.mp4
cp out/video-kima-rh-music-sfx.mp4 ../public/video-kima-rh-preview.mp4
```
Para regenerar o áudio (a partir da raiz do projeto):
```bash
/tmp/audiovenv/bin/python video-kima-rh/audio/make_music_sfx.py
cd video-kima-rh
ffmpeg -y -i "../public/zephiramusic-lofi-reel-588906 (1).mp3" -i audio/sfx.wav \
  -filter_complex "[0:a]atrim=0:108.1,volume=0.55,afade=t=out:st=105.8:d=2.3[m];[1:a]volume=0.7[s];[m][s]amix=inputs=2:duration=first:normalize=0,alimiter=limit=0.95[a]" \
  -map "[a]" -c:a aac -b:a 192k audio/mix_lofi.m4a
```

### Capturas reais usadas
`dashboard.png`, `approvals.png`, `employees.png`, `attendance.png`, `leave.png`, `shift.png`, `payroll.png`.
Pendente para uma próxima versão: captura do **Portal do Colaborador** (telemóvel) e do ecrã de **ponto por QR** (Android).

---

## Guardrails
- Nunca usar o laranja/vermelho nem o logótipo SmartWorking.
- Não copiar a água «Impact Frames».
- Todos os nomes, empresas, valores e fotos são fictícios.
- Mostrar o portal do colaborador em telemóvel; o ponto por QR só aparece associado a Android.
- Valores sempre em Kz; mencionar INSS e IRT apenas como módulos reais da app.
- Contraste mínimo 4,5:1; sem texto lilás sobre branco.
- Evitar promessas sem prova («Poupa 50 %», «Produtividade 100 %», «Pronta em 2 dias»).
- Não dizer «PWA» no ecrã; dizer «Portal do Colaborador no telemóvel».
- Coerência de dados: 6 colaboradores, folha de 2 966 400 Kz em todas as cenas com a empresa de demonstração.

---

## Checklist de entrega
- [x] Guião em pt-AO fechado para a versão sem locução
- [x] 27 sequências na timeline, 108,10 s, 1280×720, 30 fps
- [x] Paleta roxa aplicada; sem laranja, sem emojis
- [x] 7 capturas reais da app em dados fictícios
- [x] Música lo-fi + efeitos sonoros alinhados aos cortes
- [x] Contraste e coerência de dados revistos
- [ ] Locução VoiceStudio (adiada)
- [ ] Capturas do Portal do Colaborador e do ponto por QR
- [ ] Versão vertical (1080×1920)
- [ ] Legendas .srt e versão sem áudio
