# Plano de implementação — Tela de Funcionários

**Versão:** 1.0 · **Data:** 11/12/2026
**Âmbito:** `src/components/Employees.tsx`, importador (`EmployeeImportDialog` + `importRows`), store de RH e ficha do colaborador.
**Objectivo:** reduzir o trabalho (overhead) do RH, melhorar a experiência e tornar a migração Excel/caderno → Kima tão fácil que deixar o Kima passe a ser um risco, não uma opção.

---

## 0. A tese

> **A lista de funcionários não é uma tabela. É o posto de trabalho do RH.**

Hoje o ecrã está desenhado como um **formulário de cadastro** (42 campos, 28 obrigatórios) com uma tabela ao lado. O RH que vem do Excel quer o contrário: **entrar com o que tem, ver o que falta e resolver cada falta em segundos** — sem perder o fio, sem reescrever, sem voltar ao ficheiro.

Três promessas que este plano tem de tornar verdadeiras:

1. **Ninguém fica preso por não ter todos os dados.** Um registo incompleto é um estado normal e visível, não um erro que bloqueia a gravação.
2. **A migração é um fluxo, não um evento.** Importar → completar → acompanhar → fechar, tudo dentro do Kima.
3. **Trabalho em massa é um clique.** O que se repete em 50 pessoas faz-se uma vez.

---

## 1. Diagnóstico — o que está no código hoje

| # | Constatação | Evidência |
|---|---|---|
| 1 | **A ficha é enorme.** 42 campos num único scroll com 8 secções; 28 marcados como obrigatórios e 37 regras de validação. | `Employees.tsx`, `EmployeeForm` (L150–L420) |
| 2 | **O importador aceita nomes, mas a ficha não os deixa gravar.** O import só exige `name`; o `validate()` da ficha exige NIF, NISS, documento, morada, habilitações, profissão, categoria, centro de trabalho, horas e salário. | `importRows.ts` L128–L176 vs. `Employees.tsx` `validate()` |
| 3 | **Consequência: beco sem saída.** Um colaborador importado só com nome é criado, mas **qualquer edição futura falha** até preencher ~20 campos. É o maior bloqueio à migração e o mais invisível. | `saveEmployee` → `updateEmployee`; `validate()` |
| 4 | **Paginação falsa.** A tabela renderiza **todas** as linhas e o rodapé escreve "Mostrando 1–N de N". Com 500–2.000 colaboradores isto é scroll infinito e render pesado. | `visibleEmployees.map(...)`, rodapé L~1990 |
| 5 | **Pesquisa pobre.** Só nome, e-mail e cargo. Não encontra por NIF, NISS, telefone, nº de colaborador, departamento ou província; não ignora acentos; não ordena. | `visibleEmployees` `useMemo` L~1700 |
| 6 | **Sem acções em massa.** Mudar departamento, contrato ou estado de 40 pessoas = 40 edições completas. | lista e `EmployeeProfile` |
| 7 | **Sem noção de "por completar" na lista.** O RH não sabe quem está incompleto nem o que falta, até abrir a ficha e tentar gravar. | lista, `EmployeeProfile` |
| 8 | **Importador sem memória.** Não guarda lotes, não desfaz, não actualiza existentes (só ignora duplicados por e-mail), não detecta duplicados por NIF/NISS. | `importEmployees`, `buildImportPreview` |
| 9 | **Erros obrigam a sair do Kima.** As linhas com erro têm de ser descarregadas em CSV, corrigidas no Excel e reimportadas. Exactamente o ciclo que queremos eliminar. | passo `preview`, `downloadRejected` |
| 10 | **Perfil recalcula tudo a cada render.** Filtra ponto, férias e folha de todos os registos dentro do componente, sem memoização nem paginação. | `EmployeeProfile` L~700 |
| 11 | **Ficheiro monolítico.** 2.023 linhas, três ecrãs (lista, formulário, perfil) e 42 campos no mesmo ficheiro — difícil de evoluir sem regressões. | `Employees.tsx` |
| 12 | **O que já está bom e deve ser preservado:** numeração automática `RH-####`, criação automática do lançamento de folha em rascunho, associação automática de colunas com confiança, normalização de datas/moeda Angola, exportação do mapa de caracterização com 43 colunas. | `hr.tsx`, `importRows.ts`, `exportVisible` |

**Diagnóstico em uma frase:** o Kima já sabe importar o Excel, mas ainda não sabe **conviver com o Excel pela metade** — e é sempre pela metade que um RH migra.

---

## 2. Métricas de sucesso (medidas localmente, sem telemetria)

| Métrica | Hoje (estimativa) | Meta |
|---|---|---|
| Campos a preencher para criar 1 colaborador | 42 (28 obrigatórios) | **5** no quick-create |
| Cliques para corrigir 1 linha importada | 7+ (download, Excel, reimport) | **1** (edição inline) |
| Tempo até ao 1.º lote importado | ~10 min + preparação | **< 3 min** |
| % de registos com dados essenciais completos | desconhecido | **≥ 95% em 14 dias** |
| Editar 50 colaboradores (mesmo departamento) | 50 formulários | **1 acção em massa** |
| Pesquisa com 1.000 colaboradores | sem paginação | **< 100 ms por tecla, 50 linhas/página** |
| Exportações para Excel por mês | linha de base | **a descer** (sinal de que o ciclo fecha dentro) |

---

## 3. Princípios de desenho

1. **Progressivo, não obrigatório.** Primeiro o que identifica a pessoa (nome, função, departamento, salário, admissão). O resto completa-se depois, com contexto.
2. **O que falta é visível e acionável.** Badge "Por completar 4" na linha, agrupado por impacto (dinheiro → legal → contacto).
3. **Nunca obrigar a sair.** Corrigir, completar e desfazer acontecem no Kima.
4. **Tudo em massa quando se repete.** Selecção múltipla + acções em lote em todos os níveis.
5. **A lista responde antes de se clicar.** Filtros guardados, contagens, avisos de contrato/documento, ordenação.
6. **Performance é UX.** Paginação real, índices de pesquisa, memoização. 1.000 colaboradores sem lag.
7. **Reversível.** Importações e eliminações com "Desfazer" e histórico auditável.

---

## 4. Fases de implementação

### F0 — Destravar a migração e o modelo de completude (bloqueante) · 4–6 dias

Sem isto, tudo o resto amplifica um beco sem saída.

**a) Modelo de completude derivado (sem migração de dados)**
- Novo `src/lib/employees/completeness.ts`:
  - `CORE_FIELDS`: nome, e-mail **ou** telefone, departamento, cargo, salário > 0, admissão.
  - `LEGAL_FIELDS`: NIF, NISS, documento + validade.
  - `PAYMENT_FIELDS`: IBAN, dependentes.
  - `CONTACT_FIELDS`: telefone, morada/província, contacto de emergência.
  - `computeCompleteness(employee)` → `{ percent, groups, missing, severity }` — calculado, nunca guardado (evita migração SQLite e dados antigos inválidos).
  - `nextBestField(employee)` para sugerir a próxima correcção.
- **Nenhum campo novo no modelo** nesta fase.

**b) Ficha que grava sempre**
- `validate()` passa a ter dois níveis:
  - **Erro** (bloqueia): nome ≥ 3, e-mail válido se preenchido, telefone válido se preenchido, salário ≥ 0, datas coerentes.
  - **Aviso** (não bloqueia): tudo o resto, apresentado como pendência.
- Botão principal muda para **"Guardar"**; secundário **"Guardar e completar depois"** (igual, mas fecha e mantém badge).
- Bloco no topo do formulário: barra de completude + "Faltam 6 dados essenciais" com links que fazem scroll/focam o campo.
- `NIF/NISS/documento` deixam de ser obrigatórios na gravação; continuam a ser exigidos para **emitir documentos** e **fechar folha** (validação no sítio certo, não no cadastro).

**c) Quick-create (o caso do caderno)**
- Novo `EmployeeQuickCreate` (diálogo ou drawer): **Nome, Cargo, Departamento, Salário, Data de admissão** → cria com `RH-####` e lançamento de folha em rascunho (comportamento já existente).
- Liga "Adicionar outro" para entrada sequencial de uma lista do caderno.
- Campo "colar lista" opcional: uma linha por pessoa (`Nome; Cargo; Salário; Admissão`), pré-visualização e criação em lote.

**Aceitação F0**
- Importar um CSV só com nomes e conseguir **editar e gravar** um desses colaboradores sem preencher mais nada. (Hoje falha.)
- Criar colaborador em ≤ 5 campos e ≤ 2 cliques após abrir o diálogo.
- Lista mostra badge de completude por linha.
- Testes: unidade para `completeness.ts`; teste de integração do formulário com registo mínimo.

---

### F1 — Lista operacional: performance e controlo · 6–8 dias

**a) Paginação e virtualização**
- 50 linhas por página (configurável), paginação **real** (a UI actual já tem o desenho, falta a lógica).
- Para listas > 300, virtualização simples (janela de render) ou paginação mantida — decidir por medição, não por moda.
- Cabeçalho de tabela sticky, colunas com largura estável, densidade compacta/confortável.

**b) Pesquisa e filtros**
- Novo `src/lib/employees/search.ts`:
  - normalização (minúsculas + remoção de diacríticos);
  - índice em memória construído com `useMemo` sobre `[name, email, phone, nif, niss, employeeNumber, role, department, province, workCenter]`;
  - `useDeferredValue` na query para escrita fluida;
  - destaque do termo encontrado.
- Filtros: departamento, estado, **completude** (completo / por completar / sem salário / sem NIF), **contrato a expirar em 60 dias**, **admissão no mês**, centro de trabalho.
- **Vistas guardadas** (chips): "Activos", "Por completar", "Contratos a expirar", "Sem IBAN", "Admissões do mês". Persistidas em `localStorage` por utilizador.
- Contagem correcta: "Mostrando 1–50 de 312" + total filtrado.

**c) Ordenação e colunas**
- Ordenar por nome, admissão, salário, departamento (asc/desc), com `aria-sort`.
- Selector de colunas (nome, contacto, departamento, cargo, salário, estado, admissão, completude, alertas) persistido.

**d) Acções em massa**
- Checkbox por linha + "seleccionar todos os N filtrados".
- Barra flutuante: **Alterar departamento**, **Alterar contrato**, **Activar/Desactivar**, **Convidar para o portal**, **Exportar selecção**, **Eliminar** (com confirmação por nome).
- Novas acções no store: `updateEmployees(ids, patch)` e `deleteEmployees(ids)`, com um único `setSnapshot` e um único evento de actividade/auditoria.

**e) Performance do perfil**
- Índices `useMemo`: `attendanceByEmployee`, `leaveByEmployee`, `payrollByEmployee` no store (ou selectors memoizados), em vez de filtrar arrays completos no render.
- Carregar apenas os últimos 12 registos de ponto no resumo; histórico completo só no separador "Jornada".
- `React.lazy`/render condicional dos separadores pesados.

**Aceitação F1**
- 1.000 colaboradores: escrita na pesquisa < 100 ms, mudança de página < 50 ms, sem scroll infinito.
- Alterar departamento de 25 colaboradores em uma acção; auditoria regista o lote.
- Encontrar "Joana" por "joao"? Não — mas "JOÃO" por "joao" sim, e por NIF/NISS/telefone sim.

---

### F2 — Migração Excel/caderno → Kima (o coração) · 10–14 dias

**a) Importação com memória e reversão**
- Novo `importBatches` (snapshot existente, sem migração destrutiva): `{ id, createdAt, fileName, createdIds, mode }`.
- **Desfazer importação** durante 24 h (ou até haver alterações posteriores nesses registos) → remove os criados e os lançamentos de folha associados.
- Registo do lote na actividade: "Importou 48 colaboradores de quadro.xlsx".

**b) Modo "actualizar existentes"**
- Detecção de correspondência por **NIF → NISS → e-mail → nome+admissão**, por ordem.
- Pré-visualização em três grupos: **Novos**, **Actualizações** (com diff campo a campo), **Conflitos** (dados diferentes que exigem decisão).
- Nunca sobrescrever silenciosamente: mostrar "NIF: 001… → 002…" e permitir aceitar/rejeitar por linha.
- Isto transforma o export/import num ciclo seguro: o RH pode exportar, corrigir no Excel e **voltar a importar para actualizar**.

**c) Correção sem sair do Kima**
- Na pré-visualização, cada erro tem **"Corrigir aqui"**: edição inline da célula (nome, e-mail, data, salário, enum) e recálculo imediato.
- "Descarregar linhas com erro" mantém-se, mas deixa de ser o único caminho.
- Pré-visualização por excepção: mostrar primeiro os erros e avisos; linhas prontas colapsadas num resumo.
- Filtro "Só com problemas" e pesquisa dentro da pré-visualização.

**d) Menos decisões no mapeamento**
- Painel **"Valores por defeito"** aplicado a todas as linhas vazias: departamento, contrato, centro de trabalho, horas, data de admissão, estado.
- Aviso claro de **colunas com dados ignoradas** ("3 colunas com dados não vão entrar: 'Obs. RH', 'Nº antigo', 'Morada 2'") — evita perda silenciosa.
- Mapeamento guardado por "perfil de origem" (ex.: "Folha do contabilista", "Quadro interno"), reutilizável no próximo mês.
- Suporte a múltiplas folhas do mesmo `.xlsx` e a múltiplos ficheiros numa só sessão.

**e) Modo caderno (sem ficheiro)**
- **Colar tabela**: o RH copia do Excel/Word/WhatsApp e cola; o parser detecta tabulações, `;`, `|` e espaços múltiplos, e mostra a mesma pré-visualização.
- **Introdução rápida sequencial** (F0) com teclado: `Enter` cria e abre a linha seguinte.
- Sem OCR nesta fase (peso, custo e fiabilidade não justificam).

**f) Plano de completude pós-importação**
- Ecrã final deixa de ser um "obrigado" e passa a ser um **plano**:
  - "48 importados · 12 completos · 36 com dados em falta".
  - Lista priorizada: **sem salário** (bloqueia folha), **sem NIF/NISS** (bloqueia INSS), **sem IBAN** (bloqueia pagamento), **sem contacto**.
  - Acção **"Completar em série"**: drawer que percorre os pendentes campo a campo, com "Guardar e próximo" e barra de progresso.
  - Acção **"Pedir ao colaborador"**: gera convites de portal em lote para os que faltam dados (reutiliza `EmployeeInviteDialog`).

**Aceitação F2**
- Importar 200 linhas de um Excel real com cabeçalhos diferentes, corrigir 5 erros inline e concluir sem abrir outro programa.
- Reimportar o mesmo ficheiro após editar 3 salários no Excel: 3 actualizações propostas, 0 duplicados criados.
- Desfazer uma importação repõe exactamente o estado anterior (contagem de colaboradores, folha e departamentos criados).
- Colar 10 linhas do caderno e criar 10 rascunhos.

---

### F3 — Fazer o RH não querer sair · 8–10 dias

Objectivo: o custo de sair passa a ser **perder a história e o contexto**, não perder o Excel.

**a) Ficha como centro de operações**
- Cabeçalho com completude, alertas (documento a expirar, contrato a terminar, sem IBAN) e acções contextuais.
- **Linha temporal** unificada: admissão, alterações de salário, férias, ponto, documentos emitidos, convites, importações — com autor e data.
- Separador "Documentos": contratos, declarações e comprovativos **gerados dos dados** (não anexos soltos), com estado emitido/por emitir.
- "Imprimir ficha" limpa, com os dados essenciais e assinatura.

**b) Menos idas ao Excel**
- Exportação sempre disponível (confiança, não prisão), mas com **"Exportar apenas o que mudou desde…"**.
- Cópia rápida: "Copiar lista" (nome, cargo, salário) para usar em e-mail/WhatsApp sem abrir Excel.

**c) Portal como extensão do cadastro**
- Estado do convite visível na lista (não convidado / convidado / activo).
- **"Pedir dados em falta"** em massa: o colaborador preenche no portal e o RH aprova a alteração (diff), em vez de digitar por ele.
- Registo de quem alterou o quê (auditoria já existente no store; expor na ficha).

**d) Encantar sem ruído**
- Detecção de duplicados por NIF/NISS ao criar/importar, com **"Unir registos"** (escolher o principal, preservar histórico).
- Numeração `RH-####` visível e pesquisável; ID copiável.
- Atalhos: `/` foca pesquisa, `N` novo colaborador, `Ctrl/⌘+K` já existente com deep-link para a ficha.
- Estados vazios úteis: "Ainda não importou nenhum ficheiro" com CTA para o modelo e para colar tabela.

**Aceitação F3**
- Toda a história de um colaborador numa única linha temporal.
- Pedir 20 dados em falta sem escrever 20 e-mails.
- Duplicado detectado e unido sem perder ponto, férias ou folha.

---

### F4 — Endurecer · 4–5 dias

- **Divisão do ficheiro**: `src/components/employees/` com `EmployeeList.tsx`, `EmployeeForm.tsx`, `EmployeeProfile.tsx`, `EmployeeQuickCreate.tsx`, `ImportWizard.tsx`; `Employees.tsx` passa a orquestrador (< 200 linhas).
- **Testes**: `completeness`, `search` (acentos/NIF), `importBatches`/rollback, `updateEmployees` em massa; manter os testes existentes de `importRows`.
- **Acessibilidade**: foco no quick-create, `aria-sort`, anúncio de contagem após filtro, navegação por teclado na tabela (↑↓/Enter).
- **Orçamento de performance**: teste com 1.000 registos sintéticos (tempo de render da lista e da pesquisa).
- **Migração de dados**: nenhuma migração obrigatória; campos derivados. Se algum dia for preciso `profileStatus`, entra como coluna opcional com default `completo` para registos antigos.

---

## 5. Backlog priorizado

| Prio | Item | Fase | Esforço | Impacto |
|---|---|---|---|---|
| P0 | Gravar registos incompletos (fim do bloqueio) | F0 | 1–2 d | Desbloqueia toda a migração |
| P0 | Badge + modelo de completude | F0 | 1–2 d | Torna o trabalho visível |
| P0 | Quick-create 5 campos | F0 | 1–2 d | Elimina a fricção do caderno |
| P0 | Paginação real | F1 | 1 d | Performance e orientação |
| P1 | Pesquisa por NIF/NISS/telefone + acentos | F1 | 1–2 d | Encontrar em segundos |
| P1 | Acções em massa + `updateEmployees` | F1 | 2–3 d | Corta trabalho repetido |
| P1 | Desfazer importação | F2 | 1–2 d | Confiança para importar |
| P1 | Modo actualizar existentes (diff) | F2 | 3–4 d | Ciclo Excel seguro |
| P1 | Corrigir erros inline na pré-visualização | F2 | 2 d | Fim do vai-e-vem |
| P2 | Valores por defeito no import | F2 | 1 d | Menos edições |
| P2 | Colar tabela / modo caderno | F2 | 2 d | Migração sem ficheiro |
| P2 | Plano de completude pós-importação | F2 | 3 d | Fecha o ciclo |
| P2 | Linha temporal na ficha | F3 | 2 d | Retenção |
| P2 | Pedir dados em falta via portal | F3 | 3 d | Menos digitação |
| P3 | Unir duplicados | F3 | 2–3 d | Qualidade de dados |
| P3 | Perfis de mapeamento guardados | F2 | 1–2 d | Reutilização mensal |
| P3 | Selector de colunas / ordenação | F1 | 1–2 d | Controlo fino |

**Sequência recomendada:** F0 inteira → paginação + pesquisa (F1a/b) → gravação em massa (F1d) → desfazer + actualizar existentes + correção inline (F2a/b/c) → plano de completude (F2f) → F3.

---

## 6. Fluxo-alvo da migração (o que o RH vive)

1. Abre **Funcionários → Importar**.
2. Arrasta `quadro-dezembro.xlsx` (ou cola a tabela do caderno).
3. O Kima associa 31 de 34 colunas; mostra **as 3 ignoradas com dados** e os **valores por defeito** (contrato Efectivo, centro Sede).
4. Pré-visualização: `38 novas · 9 actualizações · 3 com erro`.
5. Corrige os 3 erros **inline** (uma data trocada, um e-mail repetido, um salário ilegível).
6. Importa 47; o resultado é um **plano**: 31 completos, 16 por completar, ordenados por impacto.
7. "Completar em série" nos 16 — 8 têm salário em falta (resolve com o livro de salários), 8 têm NIF/NISS em falta.
8. Para os 8 legais, clica **"Pedir ao colaborador"** → 8 convites de portal.
9. Sai do ecrã com a certeza de que **nada ficou perdido** e com o botão **Desfazer importação** disponível.

Nenhum passo exige abrir o Excel. É este o fosso que torna o regresso atrás caro.

---

## 7. Especificação curta da lista (para não divergir)

```
[ Funcionários ]                         [Importar] [Exportar] [Novo]
38 colaboradores · 6 por completar · 2 contratos a expirar
[ Pesquisar nome, NIF, NISS, telefone… ]  [Departamento ▾] [Estado ▾] [Completude ▾]
Vistas: (Activos) (Por completar 6) (Contratos a expirar 2) (Sem IBAN 4)

☐ Nome            Departamento   Cargo        Salário      Estado   Admissão   Dados
☐ Joana Cardoso   Financeiro     Contabilista 480.000 AOA  Activo   12/03/24   ● 4 em falta
☐ ...
[ 25 seleccionados ]  Alterar departamento · Convidar · Exportar · Desactivar
                                              Mostrando 1–50 de 312   ‹ 1 2 3 … ›
```

Regras:
- Linha clicável abre **perfil**; duplo clique ou `Enter` idem; checkbox não abre.
- Acções rápidas aparecem ao hover e com foco de teclado, mas nunca deslocam a linha.
- "4 em falta" abre um popover com os campos e link directo para cada um.
- Eliminar nunca é acção de linha primária; vive no menu `…` e no perfil.

---

## 8. Riscos e mitigação

| Risco | Mitigação |
|---|---|
| Afrouxar validação degrada a folha | Validação obrigatória move-se para **fechar folha/emitir documento**, com lista de bloqueios explicada. O cadastro deixa de ser o guarda. |
| Importação com "actualizar" sobrescreve dados bons | Diff obrigatório, aceitar por campo, pré-visualização em três grupos. Nunca auto-aplicar. |
| Completude calculada a cada render pesa | Cálculo O(campos) por linha, memoizado por `employees`; testar com 1.000 registos. |
| Duplicados por nomes iguais | Correspondência só por NIF/NISS/e-mail é automática; nome+admissão exige confirmação. |
| Reescrever 2.023 linhas de uma vez | Fases com entrega funcional; extracção de ficheiros só em F4, sem alterar comportamento. |
| Perda de dados no rollback | Só desfaz lotes sem alterações posteriores nos registos criados; aviso explícito. |
| Scope creep (OCR, IA, importação de PDF) | Fora de âmbito até F3 terminar e as métricas provarem necessidade. |

---

## 9. Fora de âmbito (para o plano não inchar)

- OCR de folhas fotografadas ou PDFs digitalizados.
- Sincronização bidireccional automática com Excel/Google Sheets.
- Integração bancária para pagamentos.
- Reestruturação visual global (tokens e componentes `ds` mantêm-se).
- Alterações ao cálculo de INSS/IRT ou ao modelo de folha.

---

## 10. Definição de pronto (por fase)

Uma fase só fecha quando:
1. Os critérios de aceitação da fase passam em teste manual com dados reais (200+ linhas).
2. `npm run build` e os testes existentes passam; novos testes cobrem a lógica introduzida.
3. Nenhuma acção deixa o utilizador sem saída (cancelar, desfazer ou voltar).
4. O ecrã funciona com 1.000 registos dentro do orçamento de performance.
5. Texto em português de Angola, com AOA, NIF/NISS e datas no formato local.
