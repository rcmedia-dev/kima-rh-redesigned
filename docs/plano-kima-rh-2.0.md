# Plano Kima RH 2.0 — o sistema onde o RH deixa de sair

**Versão:** 2.0 · **Data:** 11/12/2026
**Âmbito:** desktop (gestor de RH), portal web do colaborador e app mobile.
**Tese:** o Kima RH não deve ser "mais uma ferramenta do RH". Deve ser **o único sítio onde um gestor de RH abre o computador de manhã e o fecha ao fim do dia sem tocar no Excel, no papel, no WhatsApp pessoal ou num PDF perdido numa pasta**.

Este plano substitui o anterior em três pontos: (1) a inteligência passa a ser **local, determinística e explicável**, sem LLM externo nem modelo pesado; (2) o produto ganha um **catálogo de automações** que trabalham sem o RH pedir; (3) a experiência ganha um **loop diário** desenhado para criar dependência saudável — quanto mais o RH usa, menos consegue viver sem.

---

## 0. A frase que resume o produto

> **"Entra no Kima. O trabalho já está feito."**

O gestor não deve perguntar "onde está a folha de Excel?". Deve perguntar "o que é que o Kima já resolveu desde ontem?". Esta inversão — de **ferramenta que se usa** para **operação que se antecipa** — é o que torna o produto difícil de abandonar.

Três promessas públicas do produto:

1. **Nada é escrito duas vezes.** Um dado entra uma vez; aparece em todos os módulos, cálculos e documentos.
2. **Nada fecha sozinho sem revisão humana.** O Kima propõe, prepara e pré-valida; o RH aprova com um clique.
3. **Nada sai do computador sem o RH saber.** Offline-first, sem IA externa, sem telemetria de conteúdo.

---

## 1. O que mudou face ao plano anterior

| Antes | Agora (2.0) | Porquê |
|---|---|---|
| IA opt-in via proxy server-side | **Motor de Regras + Estatística local**, 100% no dispositivo | Sem chave, sem custo por chamada, sem latência, sem dados fora de Angola |
| Assistente "por intenções" simples | **Assistente de acções** que executa fluxos reais com confirmação | "Fechar dezembro" tem de fazer algo, não só responder |
| Plano de features por módulo | **Catálogo de automações** orientado a gatilhos | O valor não está no ecrã; está no que acontece sem abrir o ecrã |
| Sucesso = funcionalidades entregues | **Sucesso = folhas fechadas sem exportar e perguntas ao RH a cair** | Métrica de dependência real, não de roadmap |

O que se mantém: importar o Excel em vez de pedir reescrita; fechar os ciclos (folha, assiduidade, documentos, portal); dados offline em SQLite/snapshot; orçamento de instalador ≤ 90 MB; português de Angola (AOA, INSS 3%/8%, IRT por escalões).

---

## 2. Princípios de desenho

1. **Local-first, sempre.** O produto funciona com a rede desligada. A nuvem sincroniza, não bloqueia.
2. **Determinístico por defeito.** Toda a "inteligência" é uma regra, uma estatística ou uma pesquisa que o RH consegue explicar a um auditor.
3. **Explicável ou não existe.** Cada sinal mostra **porque apareceu**, **que dados usou** e **que acção sugere**.
4. **Silêncio por defeito.** O Kima só interrompe quando há dinheiro, prazo legal ou risco de erro. O resto vai para o resumo diário.
5. **Tudo reversível.** 30 segundos de "Desfazer" em todas as acções destrutivas + trilho de auditoria imutável.
6. **Zero re-escrita, zero exportação obrigatória.** O Excel entra e sai, mas o ciclo fecha dentro do Kima.
7. **Profissionalismo visível.** Permissões, fecho de período, hash de auditoria, backup testado — coisas que um director vê e confia.

---

## 3. O loop diário — "Hoje" (o ecrã que cria hábito)

Substituir o dashboard de números por um **centro de operações** com três blocos, por esta ordem:

### 3.1 "Precisa de ti" (máx. 5 itens, priorizados por risco)
- Fecho de folha à espera de aprovação · prazo INSS em 2 dias · contrato expira amanhã · anomalia de horas extra · colaborador sem IBAN.
- Cada item: **1 linha de contexto + 1 acção primária** ("Rever", "Aprovar", "Corrigir") + link para a evidência.
- Regra de ouro: **nunca mais de 5**. O resto vive na Caixa de Entrada (Inbox).

### 3.2 "O Kima já fez" (o orgulho diário)
- "3 recibos gerados", "2 ausências descontadas na folha", "1 contrato preparado", "backup das 02:00 verificado".
- É a prova visível de que o produto trabalha. Sem isto, a automação é invisível e o valor não se sente.

### 3.3 "Hoje na empresa"
- Quem falta, quem está de férias, quem entra, quem faz anos, quem termina período experimental.
- Custo do mês a correr em tempo real vs. orçamento aprovado.

**Ritual semanal (segunda, 08:30):** resumo de 7 dias — presenças, atrasos, horas extra, custos, pendentes — gerado automaticamente, partilhável em PDF/WhatsApp.
**Ritual mensal (fecho):** wizard "Fechar [mês]" com pré-condições, correcções assistidas, bloqueio e pacote de auditoria.

---

## 4. Catálogo de automações (o coração do "uau")

Legenda de prioridade: **P0** = sem isto o produto não substitui o Excel; **P1** = diferencia; **P2** = encanta.

### 4.1 Entrada de dados — "o importador que aprende"
| # | Automação | Gatilho | O que faz | P |
|---|---|---|---|---|
| A01 | Mapeamento inteligente de colunas | Ficheiro carregado | Reconhece cabeçalhos por semelhança (nome, NIF, IBAN, salário…) com pontuação de confiança | P0 |
| A02 | Memória de mapeamento | Mesma empresa/ficheiro | Guarda o mapeamento aceite e aplica-o nas próximas importações | P0 |
| A03 | Deduplicação por identidade | Linha analisada | Compara NIF, IBAN e nome normalizado; mostra "já existe" com diff lado a lado | P0 |
| A04 | Detecção de alteração de salário | Linha analisada | Pergunta "actualizar salário ou criar histórico?" e regista a alteração | P0 |
| A05 | Validação em lote | Pré-visualização | NIF/IBAN/telefone/datas inválidos, campos obrigatórios, duplicados — com contagem e filtro | P0 |
| A06 | Importação com desfazer | Confirmar | Grava tudo numa transacção lógica e oferece "Desfazer importação" durante 24h | P1 |
| A07 | Importação de folha histórica | Ficheiro de folha | Cria períodos passados sem recalcular, marcados como "importado/auditado" | P1 |
| A08 | Exportação de ida-e-volta | Pedido | Exporta com os mesmos cabeçalhos que o Kima lê, para o ciclo nunca quebrar | P2 |

### 4.2 Assiduidade e tempo
| # | Automação | Gatilho | O que faz | P |
|---|---|---|---|---|
| A09 | Ponto → variáveis de folha | Fecho de assiduidade | Converte faltas, atrasos, horas extra e férias em linhas de cálculo do período | P0 |
| A10 | Detecção de duplicado diário | Registo de ponto | Bloqueia segundo registo do mesmo colaborador/dia com sugestão de correcção | P0 |
| A11 | Atraso calculado | Hora de entrada | Compara com o horário da escala; nunca é escolhido à mão | P0 |
| A12 | Horas extra com tecto e regra | Registo acima do horário | Aplica limite legal/configurado, factor de pagamento e alerta de excesso | P1 |
| A13 | Padrões de ausência | Fim de semana de dados | Sinaliza faltas recorrentes às segundas/sextas ou após feriados (sem julgar, só mostrar) | P2 |
| A14 | Férias com saldo vivo | Pedido ou mês novo | Acumula direito mensal, valida sobreposição, bloqueia saldo negativo, mostra mapa da equipa | P0 |
| A15 | Feriados e dias úteis | Calendário do ano | Calcula dias úteis automaticamente; nenhum prazo cai em feriado | P1 |
| A16 | Escala que atribui pessoas | Criar escala | Sugere colaboradores por função/disponibilidade e evita dupla alocação | P1 |
| A17 | Turno noturno e tolerância | Configuração | Aplica regras diferentes por turno, com tolerância em minutos | P1 |

### 4.3 Folha de pagamento
| # | Automação | Gatilho | O que faz | P |
|---|---|---|---|---|
| A18 | Pré-fecho com 12 verificações | Abrir fecho | Salário em falta, IBAN inválido, líquido negativo, duplicado, período aberto, regra em falta… | P0 |
| A19 | Cálculo por motor de regras versionado | Abrir período | INSS, IRT, subsídios e descontos com versão de regras e memória de cálculo | P0 (existe) |
| A20 | Recibo gerado e arquivado | Fecho | PDF/HTML com número sequencial, hash e data; disponível no portal | P0 |
| A21 | Ficheiro bancário | Fecho | Exportação normalizada (IBAN, valor, referência) para o banco | P1 |
| A22 | Mapa INSS e resumo AGT | Fecho | Totais por trabalhador/entidade prontos a submeter | P1 |
| A23 | Correcção por ajuste, nunca por reescrita | Período fechado | Cria linha de ajuste no período seguinte; histórico imutável | P0 |
| A24 | Alerta de variação anómala | Cálculo | "Líquido +38% vs. mediana de 3 meses" com explicação | P1 |
| A25 | Simulação "e se?" | Pedido | Aumento, admissão ou despedimento → impacto no custo e no líquido, sem gravar | P2 |
| A26 | Custo total em tempo real | Qualquer alteração | Salário + INSS entidade + subsídios + Seguro/outros, por pessoa e por departamento | P1 |
| A27 | Orçamento de pessoal | Mês novo | Compara custo real com orçamento e alerta antes de ultrapassar | P2 |

### 4.4 Documentos e conformidade
| # | Automação | Gatilho | O que faz | P |
|---|---|---|---|---|
| A28 | Documento a partir de modelo | Pedido | Contrato, declaração, recibo, carta de férias com dados preenchidos | P0 |
| A29 | Cofre com validade | Upload/geração | Avisa 60/30/7 dias antes de expirar (BI, contrato, certificado, seguro) | P1 |
| A30 | Pacote de auditoria | Fecho | ZIP com folha, recibos, mapa INSS, log de alterações e hashes | P1 |
| A31 | Assinatura simples local | Pedido | Registo de aceitação com hash do documento, utilizador, data/hora e IP local | P2 |
| A32 | Calendário de obrigações | Configuração | Prazos INSS/AGT/seguros no calendário com responsável e estado | P1 |
| A33 | Retenção e expurgo | Política | Alerta o que pode ser eliminado e o que tem de ser guardado por lei | P2 |

### 4.5 Onboarding e offboarding
| # | Automação | Gatilho | O que faz | P |
|---|---|---|---|---|
| A34 | Checklist de admissão | Novo colaborador | Documentos, contrato, IBAN, equipamento, acessos, formação — com dono e prazo | P1 |
| A35 | Período experimental | Data de admissão | Aviso 30/15/5 dias antes do fim, com decisão registada | P0 |
| A36 | Contrato pré-preenchido | Admissão | Gera contrato com função, salário, local e data; falta só assinar | P1 |
| A37 | Offboarding calculado | Pedido de saída | Pré-aviso, férias não gozadas, subsídios, acerto final e revogação de acessos | P1 |
| A38 | Transferência de responsabilidades | Saída | Lista o que fica pendente e para quem passa | P2 |

### 4.6 Comunicação e portal
| # | Automação | Gatilho | O que faz | P |
|---|---|---|---|---|
| A39 | Recibo no portal | Fecho | Colaborador vê e descarrega sem pedir ao RH | P0 |
| A40 | Pedido de férias com saldo | Pedido | Mostra saldo, conflitos e estado da aprovação em tempo real | P0 |
| A41 | Mensagem pronta para WhatsApp | Aprovação/pedido | Texto curto e formal, copiável, com link para o documento | P1 |
| A42 | Resumo semanal do gestor | Segunda-feira | Um PDF/email com o que mudou e o que precisa de decisão | P1 |
| A43 | Auto-serviço de dados | Portal | Colaborador actualiza telefone/IBAN/documento; RH aprova a alteração | P1 |
| A44 | Notificações com disciplina | Qualquer evento | Agrupadas, sem duplicados, sem ruído; horário de silêncio configurável | P1 |

### 4.7 Operação e confiança
| # | Automação | Gatilho | O que faz | P |
|---|---|---|---|---|
| A45 | Backup automático verificado | Diário 02:00 | Cópia cifrada + teste de integridade + aviso se falhar | P0 |
| A46 | Trilho de auditoria em cadeia | Toda a escrita | Registo encadeado por hash, exportável, à prova de edição silenciosa | P1 |
| A47 | Detecção de conflito de sync | Sincronização | Mostra os dois lados e deixa o RH escolher; nunca perde em silêncio | P1 |
| A48 | Diagnóstico num clique | Suporte | Gera pacote sem dados sensíveis (versão, erros, estado da BD) | P2 |
| A49 | Modo apresentação | Demonstração | Dados demo isolados, ecrã limpo, reposição num clique | P2 |
| A50 | Desfazer universal | Acção destrutiva | 30 segundos para reverter eliminação, fecho, importação ou aprovação | P2 |

**Regra de produto:** cada automação do catálogo tem de responder a três perguntas numa frase: *o que evita*, *quanto tempo poupa*, *como se desfaz*. Se não responder, não entra.

---

## 5. Inteligência sem IA pesada (o "cérebro" local)

Nada aqui precisa de GPU, API, chave ou internet. Tudo corre em milissegundos sobre o snapshot local.

### 5.1 Motor de sinais (o núcleo)
Cada sinal é um objecto com `id`, `severidade`, `evidência`, `explicação`, `acção sugerida`, `confiança`. Exemplos:

| Sinal | Regra determinística | Explicação mostrada |
|---|---|---|
| `PAY_NEGATIVE_NET` | líquido < 0 | "Descontos excedem o bruto em 12.400 Kz; verificar adiantamento e INSS" |
| `PAY_SALARY_JUMP` | variação > 30% vs. mediana de 3 meses | "Aumento de 45% sem alteração de cargo registada" |
| `PAY_DUPLICATE` | mesmo colaborador + período | "Já existe lançamento pago neste período" |
| `EMP_MISSING_BANK` | IBAN vazio/inválido | "Não é possível gerar o ficheiro bancário" |
| `ATT_OVERTIME_SPIKE` | z-score > 3 na mediana móvel de 90 dias | "18h extra esta semana; média das últimas 12 semanas: 3h" |
| `ATT_ABSENCE_PATTERN` | ≥ 3 faltas nas mesmas segundas-feiras em 8 semanas | "Padrão temporal; pode ser escala ou motivo pessoal" |
| `LEAVE_OVERLAP` | duas pessoas da mesma função no mesmo intervalo | "Cobertura mínima da equipa em risco" |
| `DOC_EXPIRING` | validade ≤ 30 dias | "Contrato do João expira a 09/01/2027" |
| `PROBATION_END` | admissão + 90/180 dias | "Decisão de efectivação até 28/12" |
| `COMPLIANCE_DUE` | calendário legal | "INSS de Dezembro vence em 10/01" |
| `DATA_QUALITY` | campos obrigatórios em falta | "7 colaboradores sem NIF; 3 sem contrato anexado" |

O **índice de risco** do mês é a soma ponderada de sinais abertos — sempre decomponível: o RH clica e vê exactamente quais regras contribuíram. Nunca há uma caixa negra.

### 5.2 Estatística leve (sem ML)
- **Mediana e MAD** para definir "normal" por pessoa e por equipa (robusto a outliers).
- **Média móvel de 3/6 meses** para custo, absentismo e horas extra.
- **Z-score modificado** para anomalias (limiar 3.0, explicado em linguagem natural).
- **Projecção simples** do custo do mês até ao fim (run-rate diário), com intervalo, não com promessa.
- **Dias úteis e feriados** como base de todos os prazos.

Isto cobre 90% do que um RH pediria a um modelo: "isto está estranho?", "quanto vai custar?", "quando vence?".

### 5.3 Correspondência difusa local
- Normalização (minúsculas, sem acentos, sem pontuação) + **Levenshtein/Jaro-Winkler** para nomes e cabeçalhos de Excel.
- Confiança visível: **verde ≥ 90%**, **amarelo 70–89%** ("confirmar"), **vermelho < 70%** (não importar).
- Dicionário de sinónimos pt-AO: "vencimento/salário base", "BI/documento", "contacto/telefone", "Nº/Número".
- **Aprendizagem local**: guarda as escolhas do utilizador por empresa e usa a frequência como desempate. Sem modelo, sem ficheiro de pesos.

### 5.4 Pesquisa global instantânea (Ctrl+K)
- Índice em memória sobre nome, NIF, função, departamento, documento, período.
- Pesquisa sem acentos, por prefixo e por tokens; resultados agrupados por tipo.
- **Acções, não só navegação**: "fechar dezembro", "criar declaração para…", "exportar mapa INSS", "admitir colaborador".
- Tudo executável por teclado; cada acção mostra o atalho.

### 5.5 Assistente de acções (substitui o chatbot)
Comandos em linguagem natural **mapeados por regras** para fluxos reais:

| O RH escreve | O Kima faz |
|---|---|
| "fecha a folha de dezembro" | Corre as 12 verificações, lista bloqueios, pede confirmação, fecha e gera recibos |
| "quem falta hoje?" | Lista presenças/faltas do dia com link para o ponto |
| "quanto custou o mês?" | Custo total decomposto por rubrica, com comparação ao orçamento |
| "prepara declaração do João" | Gera documento pré-preenchido e coloca em revisão |
| "férias do João" | Saldo, pedidos, conflitos e botão de aprovação |

Sem geração de texto livre: respostas são **template + dados**. Um auditor consegue reproduzir cada resposta. Se o comando não existir, o assistente diz o que sabe fazer — não inventa.

---

## 6. Experiências "uau" (o que se mostra numa demo e fica na memória)

1. **Fecho de mês em 3 minutos.** Wizard com barra de progresso: 12 verificações → correcções em lote → pré-visualização → fechar → pacote (recibos + banco + INSS + auditoria). Cronómetro visível no ecrã.
2. **Excel ao contrário.** Arrasta-se o ficheiro desactualizado do cliente; o Kima identifica 38 alterações, mostra o diff, importa em 20 segundos e oferece "Desfazer".
3. **Timeline do colaborador.** Uma linha do tempo única: admissão → contrato → aumentos → férias → documentos → recibos → ocorrências. É a resposta a "conta-me tudo sobre esta pessoa".
4. **Caixa de Entrada única.** Aprovações, anomalias, documentos a expirar e mensagens num só sítio, com acções em linha e teclado.
5. **Command palette (Ctrl+K)** que executa o produto inteiro sem rato.
6. **Custo em tempo real.** Muda-se um salário e vê-se o impacto no custo do mês e no orçamento antes de gravar.
7. **Modo apresentação.** Um clique esconde dados reais, carrega demo coerente e repõe tudo no fim — para vender sem receio.
8. **Portal que cala o telefone.** Recibo, férias, dados e documentos resolvidos sem o RH responder: o objectivo é **menos mensagens**, não mais notificações.
9. **Pacote de auditoria num clique.** ZIP com tudo o que um inspector pede, incluindo a cadeia de hashes.
10. **Offline com orgulho.** Badge "Offline · tudo guardado localmente"; ao voltar a rede, "3 alterações sincronizadas". A confiança vê-se.

---

## 7. Profissionalismo (o que faz um director assinar)

### 7.1 Permissões reais
- Papéis: **Proprietário, Administrador, RH, Gestor de equipa, Colaborador**.
- Permissão **por acção**, não por menu: ver salário, editar salário, fechar folha, aprovar férias, ver documento, exportar.
- O portal do colaborador só vê o que é dele; o gestor de equipa só vê a sua equipa.

### 7.2 Integridade financeira
- Período com estados: **Aberto → Em revisão → Fechado**; fechado é imutável.
- Correcções = **lançamento de ajuste** no período seguinte, com motivo e autor.
- Numeração sequencial de recibos por empresa/ano.
- Regras de cálculo **versionadas** (já existe motor de regras): cada recibo guarda a versão usada.

### 7.3 Auditoria e confiança
- Registo de quem fez o quê, quando, com valores antes/depois.
- **Cadeia de hash** por registo: alterar uma linha antiga quebra a cadeia e o Kima denuncia.
- Exportação do trilho em CSV/PDF para o auditor.
- Backups diários cifrados, com restauro testado (não basta "ter backup").

### 7.4 Privacidade e dados
- Sem IA externa, sem envio de conteúdo para terceiros.
- Cifra do snapshot em repouso com chave no cofre do sistema operativo.
- Minimização: o portal recebe só os campos necessários.
- Política de retenção configurável e expurgo assistido.
- Conformidade com a lei angolana de protecção de dados (Lei n.º 22/11) por desenho, não por promessa.

### 7.5 Engenharia
- Orçamento: instalador **≤ 90 MB**; arranque **< 2 s**; listas de 5.000 linhas virtualizadas.
- Testes obrigatórios no motor de folha/IRT/INSS, importação, saldos de férias, fecho e permissões.
- Observabilidade local: erros registados com contexto, sem PII; pacote de diagnóstico.
- Actualizações assinadas e canal de release com changelog.
- Migrações de BD testadas com dados reais anonimizados do piloto.

---

## 8. Porque nunca mais se volta ao Excel/papel

| O Excel/papel faz… | O Kima faz… | Efeito |
|---|---|---|
| Cálculo manual de INSS/IRT | Motor versionado com memória de cálculo | Menos erros, auditável |
| Uma folha por mês, versões `final_v3` | Período único, fechado e imutável | Fim das versões |
| Férias em folha à parte | Saldo vivo, conflitos e portal | Fim das disputas |
| Documentos em pastas e WhatsApp | Cofre com validade e geração automática | Nada expira sem aviso |
| "Pergunta à Maria" | Portal + pesquisa + assistente | Menos interrupções |
| Backup = pen drive | Backup diário verificado | Sono tranquilo |
| Relatório demora um dia | Relatórios prontos + pacote de auditoria | Decisões no momento |

O ponto de não-retorno é simples: quando o **histórico**, os **saldos** e os **documentos** vivem no Kima, voltar atrás significa reconstruir anos de dados. A migração de entrada é fácil; a saída é que é cara — e isso é justo, desde que os dados sejam sempre exportáveis.

---

## 9. Arquitectura de produto (como tudo se liga)

```
                 ┌─────────────────────────────────────────┐
                 │        Snapshot local (SQLite/sync)      │
                 │  employees · attendance · leave · payroll│
                 │  documents · shifts · audit · settings   │
                 └───────────────┬─────────────────────────┘
                                 │
        ┌────────────────────────┼────────────────────────┐
        │                        │                        │
┌───────▼────────┐      ┌────────▼────────┐      ┌────────▼────────┐
│ Motor de Regras │      │ Motor de Sinais │      │ Pesquisa/Índice │
│ folha, férias,  │      │ anomalias, risco│      │ Ctrl+K, difusa  │
│ prazos, alertas │      │ explicação      │      │ acções          │
└───────┬────────┘      └────────┬────────┘      └────────┬────────┘
        └──────────────┬─────────┴──────────────┬─────────┘
                       ▼                        ▼
              ┌─────────────────┐      ┌─────────────────┐
              │  "Hoje" + Inbox │      │ Portal/Mobile   │
              │  decisões       │      │ autosserviço    │
              └─────────────────┘      └─────────────────┘
```

Regra de ouro: **um único snapshot é a fonte de verdade**. Nenhum ecrã tem estado próprio que se perca ao navegar; nenhuma automação escreve fora do repositório com auditoria.

Base já existente a aproveitar: `src/store/hr.tsx`, `src/lib/db/snapshot.ts`, motor de regras em `src/lib/payroll/rulesEngine.ts`, cálculo em `payrollCalculationEngine.ts`, importação em `src/lib/employees/importRows.ts` + `EmployeeImportDialog.tsx`, ponto/QR em `attendancePoint.ts`, aprovações em `Approvals.tsx`, funções `accept-invite`/`push-notify`/`provision-company`.

---

## 10. Roadmap (por valor, não por ecrã)

### F0 — Fundação silenciosa (1–2 semanas)
Snapshot único para todos os módulos; período e estados; trilho de auditoria; Inbox; atalhos; migração do que hoje vive em `useState`.
**Aceite:** criar funcionário, registar ponto, pedir férias e fechar folha sem perder nada ao navegar ou reiniciar.

### F1 — O ciclo fecha (3–4 semanas)
A01–A06, A09–A14, A18–A21, A23, A28, A39–A40, A45.
**Aceite:** importar Excel real com 100 linhas, corrigir 3 erros, fechar um mês, gerar recibos, ver no portal e desfazer uma importação.

### F2 — O Kima trabalha sozinho (3–4 semanas)
A15–A17, A22, A24–A26, A29–A32, A34–A37, A41–A44; motor de sinais; Ctrl+K; assistente de acções.
**Aceite:** "Hoje" mostra no máximo 5 decisões correctas; cada sinal explica-se; comandos executam fluxos reais; zero falsos bloqueios no fecho.

### F3 — Encantar (2–3 semanas)
A07–A08, A27, A33, A38, A46–A50; modo apresentação; pacote de auditoria; relatórios prontos.
**Aceite:** demo de 10 minutos sem tocar em Excel; pacote de auditoria validado por alguém de fora.

### F4 — Endurecer para produção (2 semanas)
RBAC por acção, cifra em repouso, sync com conflitos visíveis, testes de folha/IRT/INSS/férios/permissões, performance, migração do piloto, canal de actualização.
**Aceite:** auditoria interna sem P0; restauro de backup cronometrado; arranque < 2 s; instalador ≤ 90 MB.

Total: **11–15 semanas** com 1–2 developers e design a tempo parcial. O protótipo HTML já valida a direcção visual e os fluxos.

---

## 11. Métricas de sucesso (o que prova a dependência)

**North star:** **% de folhas fechadas dentro do Kima sem exportar para Excel.**
Meta: 90% no 3.º mês de uso.

| Métrica | Baseline (Excel/papel) | Meta |
|---|---|---|
| Tempo de fecho mensal | 2–5 dias | **< 2 horas** |
| Linhas importadas sem correcção manual | — | **> 85%** |
| Pedidos ao RH por colaborador/mês | 3–6 | **< 1** |
| Documentos expirados sem aviso | frequente | **0** |
| Ficheiros `final_v*` criados | vários/mês | **0** |
| Aprovações dentro de 24 h | — | **> 90%** |
| Restauros de backup testados | nunca | **1/mês** |

---

## 12. Limites e anti-objectivos (para o plano não inchar)

- **Sem LLM externo, sem API de IA, sem modelo pesado.** Se um dia entrar IA generativa, será opt-in, server-side, com revisão humana — fora do caminho crítico.
- **Sem app store obrigatória.** Desktop + portal + mobile leve (APK) chegam.
- **Sem integrações bancárias/AGT automáticas na v1.** Exportação normalizada primeiro; integração depois, com cliente real.
- **Sem folha multi-país na v1.** Angola bem feito vale mais do que 10 países a meio.
- **Sem notificações por vaidade.** Cada alerta tem de evitar dinheiro, prazo legal ou erro.
- **Sem features que o RH não use duas vezes.** Validar com o piloto antes de construir.

---

## 13. Riscos e mitigação

| Risco | Sinal | Mitigação |
|---|---|---|
| Automação assusta ("vai errar") | RH confirma tudo à mão | Pré-visualização, explicação, desfazer, modo "só sugerir" |
| Dados de importação sujos | Muitos erros no 1.º ficheiro | Importador tolerante + relatório de correcções + suporte no piloto |
| Fecho bloqueado por regra mal configurada | Falso positivo | Regras com "ignorar com motivo", registado na auditoria |
| Sync gera conflitos | Edições em dois dispositivos | Conflito visível, escolha humana, nunca last-write-wins silencioso |
| Performance com 5.000+ linhas | Listas lentas | Virtualização, índices, paginação real |
| Âmbito cresce | Roadmap deriva | Catálogo fechado; nova automação exige remover outra ou provar uso |
| Confiança no cálculo | Um erro de IRT destrói credibilidade | Testes com casos reais, versão de regras, memória de cálculo por recibo |

---

## 14. Próximo passo recomendado

1. **Validar este plano** (principalmente o catálogo e as métricas).
2. **F0 + F1 em paralelo ao piloto**: importador real multi-aba no Kima (base `EmployeeImportDialog.tsx`) e snapshot único.
3. **Medir o primeiro fecho** com um cliente real: tempo, correcções, dúvidas.
4. Só depois construir F2/F3 — com os sinais que o piloto realmente pediu.

O objectivo final não é ter mais funcionalidades. É que, ao fim de três meses, o gestor de RH diga: **"já não sei trabalhar sem isto"** — e que essa frase seja verdade, não marketing.
