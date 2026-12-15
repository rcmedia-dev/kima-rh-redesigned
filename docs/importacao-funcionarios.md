# Importar funcionários a partir do Excel

Guia rápido para a equipa de RH. O objetivo é manter a folha de cálculo que já
usam e reduzir a importação a dois cliques.

## 1. Escolher o caminho

No ecrã **Funcionários → Importar** há três formas de entrar com os dados:

| Situação | Como fazer |
| --- | --- |
| Já têm um ficheiro `.xlsx` | Arrastar o ficheiro para a janela |
| Têm um `.csv` | Arrastar (aceita `;`, `,` ou tabulação) |
| Não querem guardar ficheiro | Abrir **Colar células do Excel**, copiar o intervalo (com cabeçalhos) e colar |

Também está disponível um **Modelo Excel (.xlsx)** com três abas:

- **Funcionários** — cabeçalhos e uma linha de exemplo.
- **Instruções** — regras de datas, salários e valores aceites.
- **Listas** — tipos de contrato, géneros, estados civis, níveis académicos,
  províncias, tipos de documento, departamentos e cargos existentes.

## 2. Deixar o Kima reconhecer as colunas

O importador não exige nomes de colunas exatos. Reconhece, por exemplo:

- `Nome`, `Nome completo`, `Colaborador`, `Funcionário`
- `Vencimento`, `Salário base`, `Remuneração`, `Ordenado`
- `Admissão`, `Data de entrada`, `Início do contrato`
- `Telemóvel`, `Contacto`, `NIF`, `NUIT`, `NISS`, `INSS`, `IBAN`

Se o cabeçalho não ajudar, o conteúdo das células é usado como pista (e-mails,
telefones, NIF, datas, valores). Quando há dúvida, o Kima **sugere** em vez de
adivinhar.

**O mapeamento fica memorizado.** Na importação seguinte, com a mesma estrutura
de colunas, a associação é aplicada automaticamente. Há um botão
**Esquecer mapeamento** para recomeçar.

## 3. Rever antes de importar

A pré-visualização mostra linha a linha:

- o que vai ser criado;
- o que vai ser ignorado por já existir;
- o que tem erros e porquê.

Só o **nome completo** é obrigatório. Salário, datas ou enums em falta ficam
como aviso, não bloqueiam o lote.

- **Linhas com erro** podem ser corrigidas na própria janela (**Corrigir nesta
  janela**) ou descarregadas em CSV para acertar no Excel.
- **E-mails já existentes**: por omissão são ignorados. Ao ativar
  **Atualizar fichas**, os campos preenchidos na folha atualizam a ficha sem
  apagar o resto (salário, estado, contrato e restantes dados mantêm-se se
  vierem vazios).
- **Departamentos e cargos** com diferenças de acento, maiúsculas ou sufixo
  ("Operações" / "Operacoes" / "Operações Luanda") são associados ao registo
  existente, em vez de criar duplicados.

## 4. Detalhes que já são tratados

- Várias abas no livro: é escolhida a aba com mais cabeçalhos reconhecidos
  (capa e resumos ficam de fora).
- CSV exportado pelo Excel em Windows (ANSI/Windows-1252): os acentos são
  preservados.
- Datas em `DD/MM/AAAA`, `AAAA-MM-DD`, por extenso ou número de série do Excel.
- Salários como `750000`, `750.000,00` ou `AOA 750 000`.
- Cabeçalho a partir da linha 2 ou 3 (títulos por cima são ignorados).
- Ficheiros `.xls` antigos: a app indica o caminho **Guardar como → .xlsx**.

## 5. Se algo falhar

1. Confirmar que o ficheiro é `.xlsx` (e não `.xls` renomeado).
2. Verificar se o livro não tem palavra-passe.
3. Confirmar que a aba escolhida é a dos colaboradores (o nome da aba aparece na
   janela de mapeamento).
4. Corrigir as linhas assinaladas e repetir. As linhas já importadas podem ser
   ignoradas (ou atualizadas) na nova importação.
