# Plano de melhorias — Tela de Funcionários (importação e manipulação)

**Objetivo:** reduzir a resistência do RH. A equipa não deve sentir que tem de
recomeçar do zero. A folha de Excel que já usam continua a ser a porta de
entrada. O Kima deve importar, rever e corrigir sem medo de duplicar ou perder
dados.

**Âmbito:** só a tela de Funcionários — importação, lista, ficha e edição em
massa. Outros módulos ficam fora deste plano.

---

## 1. Onde estamos hoje (o que já existe)

A importação já resolve o básico. Isto deve ser preservado e mostrado ao RH:

| Capacidade | Estado |
|---|---|
| Arrastar `.xlsx`/`.csv` ou colar células do Excel | Existe |
| Reconhecer colunas com nomes diferentes ("Vencimento", "Telemóvel", "Admissão"…) | Existe — aliases + sugestões por conteúdo |
| Memorizar o mapeamento de colunas para a próxima vez | Existe, mas só neste dispositivo/navegador (`importMappingMemory.ts`, `localStorage`) |
| Pré-visualizar linha a linha antes de gravar | Existe, mas só mostra as primeiras 100 linhas |
| Corrigir linhas com erro na própria janela ou descarregar CSV de erros | Existe |
| Ignorar ou atualizar quem já existe (por e-mail) | Existe — atualização só toca nos campos preenchidos |
| Não duplicar departamentos/cargos com diferenças de acento | Existe (`matchKnownName`) |
| Datas e salários em vários formatos, várias abas, cabeçalho na linha 2/3 | Existe |
| Modelo Excel com instruções e listas de valores | Existe (`importTemplate.ts`) |
| Exportar a lista atual para Excel | Existe, mas com colunas diferentes das da importação |
| Criar nº RH-xxxx e lançamento de folha em rascunho por importado | Existe (efeito a rever — ver P0-3) |

## 2. Diagnóstico — porque o RH resiste

A resistência não é à ideia. É a quatro medos concretos:

1. **"Vou duplicar funcionários."** Hoje a deteção de duplicados é só por
   e-mail (`buildImportPreview`, `importEmployees`). Se a folha não tem e-mail,
   ou tem um e-mail diferente, cria uma segunda ficha da mesma pessoa. Sem
   NIF/NISS na folha, nada impede o duplicado.
2. **"Se correr mal, não consigo voltar atrás."** Não há "anular esta
   importação". A importação grava logo e cria folha em rascunho para todos.
   Quem tem 200 pessoas não quer experimentar sem rede de segurança.
3. **"Vou importar e depois completar ficha a ficha."** A importação só exige
   o nome, mas o formulário manual exige cerca de 25 campos (documentos,
   morada, habilitações, profissão…). Quem entra pelo Excel fica marcado
   "Salário base por completar" e não há filtro "por completar", nem edição em
   massa para fechar essas lacunas. Completar 200 fichas, uma a uma, é o
   trabalho que o RH teme — com razão.
4. **"Não vejo o que vai mudar."** No modo "Atualizar fichas" a pré-visualização
   mostra linhas, não mostra campo a campo o que muda (valor atual → valor
   novo), nem exclui linhas concretas (é tudo ou nada), nem filtra "só os
   problemas" quando há centenas de linhas.

## 3. Princípios da transição

1. **A folha do RH é válida.** Nunca pedir para reescrever a folha. O Kima
   adapta-se a ela, não o contrário.
2. **Primeiro importar, completar depois.** Importar com nome é aceitável.
   Completar é uma tarefa progressiva, com lista de pendências — não um portão.
3. **Nada se grava sem revisão clara.** Mostrar antes, gravar depois.
4. **Toda a importação tem saída.** Anular, descarregar relatório e reimportar
   a mesma folha sem duplicar devem ser sempre possíveis.
5. **Excel e Kima convivem durante a transição.** Exportar do Kima em Excel
   editável mantém o hábito antigo enquanto a confiança cresce.

---

## 4. Fase 0 — Confiança: "não pode correr mal" (fazer primeiro)

Sem isto, não apresentar a importação em massa ao RH.

| # | Melhoria | O que muda para o utilizador | Onde |
|---|---|---|---|
| P0-1 | **Deteção de duplicados por várias chaves**: NIF, NISS, nº do documento, nome+telefone. Se dois identificadores apontam para pessoas diferentes, parar e explicar. | Importar muitas vezes a mesma folha nunca duplica ninguém. | `importRows.ts` (`buildImportPreview`), `hr.tsx` (`importEmployees`) |
| P0-2 | **Anular importação** (com confirmação): cada lote guarda lista de IDs criados/atualizados, e remove/restaura. Guarda também o ficheiro e a hora. | "Experimenta; se não gostares, desfaz." Remove o maior medo. | `hr.tsx` (novo `importBatchId` + `undoImport`), `EmployeeImportDialog.tsx` |
| P0-3 | **Importação não cria folha por omissão** (ou cria só após confirmação separada). Hoje cria um lançamento em rascunho do período atual por pessoa — efeito que surpreende e suja a folha. | Importar pessoas ≠ gerar folha. Cada ação só faz o que o nome diz. | `hr.tsx` (`importEmployees`), opção na pré-visualização |
| P0-4 | **Pré-visualização por problemas**: filtros "Todas / Com erro / Por completar / Já existe"; navegar por todas as linhas (pesquisa + paginação), não só 100. | Com 300 pessoas, revê-se em minutos, não em horas. | `EmployeeImportDialog.tsx` |
| P0-5 | **Selecionar linhas** a importar (checkbox por linha + selecionar só as prontas). Hoje é tudo-ou-nada. | Excluir a linha duvidosa e importar o resto já. | `EmployeeImportDialog.tsx`, `importRows.ts` |
| P0-6 | **Diferença campo a campo** no modo atualizar: "Salário 480.000 → 520.000" antes de gravar. | RH confirma mudanças reais, não linhas abstratas. | `buildImportPreview` (guardar valor atual), diálogo |
| P0-7 | **Relatório da importação** descarregável (Excel): criados, atualizados, ignorados e com erro, com nº RH e motivo. Fica guardado no histórico. | Prova do que entrou; base para conferir contra o Excel antigo. | `EmployeeImportDialog.tsx`, `excel.ts` |

**Critério de saída da Fase 0:** importar a mesma folha duas vezes = 0
duplicados; anular = base volta ao estado anterior; relatório descarregável.

## 5. Fase 1 — Transição suave: "o Excel continua a acompanhar-me"

| # | Melhoria | O que muda | Onde |
|---|---|---|---|
| P1-1 | **Exportação de ida e volta**: exportar a lista com exatamente as mesmas colunas do modelo de importação. Editar no Excel → reimportar = sincronizar. | O hábito antigo passa a ser uma função do Kima, não um concorrente. | `Employees.tsx` (`exportVisible`), `importTemplate.ts` |
| P1-2 | **Estado "Por completar" visível**: selo na lista e na ficha, contador no topo, filtro dedicado. Calculado pelos campos essenciais em falta (salário, NIF/NISS, admissão, departamento/cargo), não só salário. | O trabalho pendente fica visível e finito — não escondido ficha a ficha. | `Employees.tsx`, `importRows.ts` |
| P1-3 | **Completar em massa**: selecionar vários "por completar" e aplicar departamento, cargo, centro de trabalho, horas (8h/40h) e situação a todos de uma vez. | Fechar 200 fichas com 4 ações, não 200 formulários. | `Employees.tsx` (novo), `hr.tsx` (ação em lote) |
| P1-4 | **Mapeamento guardado por empresa** (servidor), não só por navegador. Segunda pessoa do RH, outro computador = mesmo mapeamento. Aceitar também quando só muda a ordem das colunas. | "Configura uma vez" vale para a equipa inteira. | `importMappingMemory.ts` → repositório da empresa |
| P1-5 | **Tolerância a folhas reais**: ignorar linhas de total/subtotal e linhas vazias repetidas, cabeçalhos com células unidas, e reutilizar a aba nomeada pelo utilizador quando há escolha real entre abas. | A folha "tal como está hoje" importa sem limpeza prévia. | `importFile.ts`, `importRows.ts` |
| P1-6 | **Assistente de primeira importação**: ecrã inicial quando há 0 funcionários — 3 passos (arrastar folha → confirmar colunas → rever), com botão "Usar folha de exemplo" e progresso ("37 de 182 completos"). | Primeira vez não é um formulário gigante; é um caminho guiado. | `Employees.tsx` (estado vazio), `EmployeeImportDialog.tsx` |
| P1-7 | **Aceitar `.xls` antigo** com conversão, ou pelo menos manter a mensagem atual com passos de 10 segundos e imagem. Prioridade baixa se a Fase 0 estiver feita. | Ninguém fica bloqueado num formato de 2003. | `importFile.ts` |

**Critério de saída da Fase 1:** piloto com a folha real do RH importa em menos
de 5 minutos, com relatório, e pelo menos 80% das fichas completas ao fim de
uma semana (via P1-2/P1-3).

## 6. Fase 2 — Manipulação agradável no dia a dia

Hoje só dá para editar uma ficha de cada vez, abrir o formulário completo e
paginar de forma decorativa (a lista mostra tudo e o rodapé diz "1–N de N").

| # | Melhoria | O que muda |
|---|---|---|
| P2-1 | **Seleção múltipla na lista**: mudar departamento/cargo/estado, inativar, convidar — para vários de uma vez, com confirmação e resumo. | Tarefas de RH são em lote; a ferramenta também. |
| P2-2 | **Edição rápida na lista** (salário, departamento, cargo) sem abrir a ficha inteira; formulário completo só para o resto. |
| P2-3 | **Criação rápida**: "Adicionar" com 5 campos (nome, e-mail, departamento, cargo, salário) e restante "por completar". O formulário atual de ~25 obrigatórios passa a ser o modo completo. | Admitir uma pessoa leva 1 minuto; completar depois. |
| P2-4 | **Duplicar/clonar ficha** a partir de um colaborador parecido (mesmo departamento/cargo/horários). |
| P2-5 | **Paginação e ordenação reais** (50/página, ordenar por nome/admissão/salário) e **vistas guardadas**: "Ativos", "Por completar", "Sem salário", "Contratos a terminar". |
| P2-6 | **Desfazer eliminação** recente (soft delete já pensado no modelo): eliminar passa a "inativar" por omissão; recuperar em 1 clique durante X dias. |
| P2-7 | **Histórico na ficha**: quem alterou o quê e quando (a atividade global já existe; falta ligá-la à pessoa), incluindo "importado em [data] de [ficheiro]". |
| P2-8 | **Fotos em lote na importação** (pasta de fotos nomeadas por e-mail/NIF) — fase posterior, só se o RH pedir. |

**Critério de saída da Fase 2:** nenhuma tarefa repetitiva de RH (mais de 10
pessoas) exige abrir fichas uma a uma.

## 7. Fase 3 — Acompanhamento (para deixar de olhar para o Excel)

| # | Melhoria |
|---|---|
| P3-1 | Página **"Importações"**: histórico de lotes (ficheiro, data, quem, criados/atuais/erros), descarregar relatório de novo, anular lote antigo. |
| P3-2 | **Lembretes de pendências** no topo de Funcionários: "12 por completar · 3 contratos a terminar · 5 BI a expirar", cada um abre a lista filtrada. |
| P3-3 | **Checklist de admissão** por pessoa nova (documentos, IBAN, contacto de emergência) gerando pendências P1-2 automaticamente. |
| P3-4 | Importações seguintes viram **sincronização mensal**: mesma folha, zero reconfiguração, só diferenças (altas, saídas, aumentos) destacadas. É aqui que o Excel morre naturalmente. |

## 8. Plano de adoção com o departamento de RH (não é código)

A tecnologia só resolve metade. Sequência proposta:

1. **Sessão de 45 min com a folha real deles** (não com dados de exemplo):
   importar a folha verdadeira num ambiente de teste, anular, reimportar.
   Ver o "anular" a funcionar muda a conversa.
2. **Piloto com um departamento** (~20–30 pessoas). RH nomeia um "campeão"
   interno que acompanha a semana piloto.
3. **Período paralelo de 1 mês**: folha continua a existir; o Kima é
   atualizado a partir dela (P1-1). Confrontar totais (nº de pessoas, custo)
   Excel vs. Kima todas as semanas.
4. **Guia de 1 página** ao lado do botão Importar ("A tua folha serve assim
   como está — 3 passos"), já existe em `docs/importacao-funcionarios.md`;
   acrescentar captura do relatório e do botão Anular quando existirem.
5. **Critério de saída do Excel:** 4 semanas de totais iguais + pendências
   "por completar" abaixo de 5%. Só então se propõe aposentar a folha.

## 9. Métricas de sucesso

| Métrica | Alvo |
|---|---|
| Tempo: importar a folha completa (≈200 pessoas) | < 5 min |
| Duplicados criados em reimportações | 0 |
| Linhas com erro à primeira importação | < 5% |
| Fichas "por completar" ao fim de 1 semana | < 20% → < 5% ao fim de 1 mês |
| Importações que precisaram de apoio técnico | Decresce para 0 na 3.ª vez |
| Confiança do RH (pergunta direta mensal) | "Consigo desfazer/corrigir sem medo?" = Sim |

## 10. Ordem de execução sugerida

1. **Fase 0 inteira** (P0-1 a P0-7) — é trabalho pequeno face ao risco que retira.
2. **P1-2 + P1-3** (por completar + completar em massa) — transforma o pós-importação.
3. **P1-1** (exportação de ida e volta) — ponte durante o período paralelo.
4. Sessão com a folha real + piloto (§8).
5. Fase 2 conforme o uso real mostrar; Fase 3 quando a sincronização mensal (P3-4) for pedida.
