# Plano — Tela de Ponto (importação de assiduidade + simulação na folha)

Base: protótipo `prototipo-importacao-assiduidade.html` (já validado pelo RH).
Objectivo: o RH carrega o ficheiro do relógio de ponto (`.xls`/`.xlsx`), vê o mês em calendário, simula o impacto na folha, justifica faltas e importa para a folha.

## 1. O que existe hoje

| Peça | Onde está | Observação |
| --- | --- | --- |
| Tela de assiduidade (manual) | `src/components/Attendance.tsx` | CRUD de marcações; sem importação nem calendário. |
| Registo | `AttendanceRecord` em `src/mockData.ts` | `employeeId, date, entry, exit, status, notes`. `status`: Presente/Atraso/Ausente/Férias. |
| Funcionário | `Employee` em `src/mockData.ts` | Tem `salary`, `dailyHours`, `weeklyHours`, `code`. |
| Escalas | `Shifts.tsx`, `Shift`, `ShiftAssignment` | Cada escala tem horário e **tolerância de atraso** (`toleranceMinutes`). |
| Regras da folha | `src/lib/payroll/defaults.ts`, versões em `PayrollSettings.tsx` | Tolerância global/categoria/pessoa em `rules.lateness.toleranceMinutes`. |
| Motor da folha | `src/lib/payroll/payrollCalculationEngine.ts` | Já calcula salário/hora, salário/dia, faltas, atrasos, INSS, IRT e líquido. |
| Geração da folha | `generatePayroll(period)` em `src/store/hr.tsx` | Usa a folha do funcionário e os registos de assiduidade. |
| Detalhe da folha | `PayrollDetail.tsx` | Já mostra cada falta/atraso com tolerância e minutos efectivos, e os descontos. |
| Excel | `read-excel-file` (só `.xlsx`) | **Não lê `.xls` antigo.** Precisa de SheetJS (`xlsx`). |

## 2. Regras fechadas

- **Salário**: vem da ficha do funcionário (`Employee.salary`), depois do match pelo nome com o ficheiro. Não há salário assumido.
- **Salário/hora e salário/dia**: calculados pelo mesmo motor da folha
  (`computeHourlyRate`: salário × 12 ÷ (52 × horas semanais); `computeDailyRate`: salário/hora × horas diárias).
- **Tolerância de atraso**: não é fixa. Vem da escala aplicada ao funcionário (`shift.toleranceMinutes`) ou, se não houver escala, das regras da folha (`rules.lateness.toleranceMinutes`). Os 15 min do protótipo são só o exemplo do ficheiro.
- **Falta**: dia sem marcação. Falta justificada não desconta (`ignoreJustified`).
- **Só uma marcação** (entrou ou saiu): aviso, não é falta nem atraso.
- **Descontos na folha**: faltas (`absenceDeductions`) e atrasos (`lateDeductions`) como o motor já calcula, visíveis no detalhe da folha.
- **Antes de importar**: simular na tela de assiduidade com os mesmos cálculos da folha e mostrar se bate certo.

## 3. Estrutura nova

```
src/lib/attendance/
  parsePunchFile.ts        // ler .xls/.xlsx -> {dates, employees:[{id,name,days}]}
  matchEmployees.ts        // match por nome normalizado (sem acentos, maiúsculas, espaços) -> employeeId
  computeAttendance.ts     // atraso pela tolerância da escala, faltas, horas, avisos
  types.ts                 // PunchImport, PunchDay, Justification, PeriodSummary
  __tests__/
    parsePunchFile.test.ts
    matchEmployees.test.ts
    computeAttendance.test.ts
src/lib/payroll/
  attendancePreview.ts     // prepara o mesmo input de generatePayroll para simular
src/components/
  AttendanceImportDialog.tsx   // escolher/arrastar ficheiro, pré-visualizar, confirmar match
  AttendanceCalendar.tsx       // cartões, filtros, busca, calendário com header fixo
  AttendancePersonDialog.tsx   // detalhe dia a dia, justificar falta, importar
  AttendancePayrollSimulation.tsx // resumo "Simular na folha" (por pessoa e total)
```

`Attendance.tsx` mantém os registos manuais e ganha:
- botão **Importar ficheiro** (abre `AttendanceImportDialog`);
- a vista **Calendário do mês** como vista principal (com filtros e busca);
- botão **Simular na folha** (abre `AttendancePayrollSimulation`);
- ligação ao detalhe da pessoa.

## 4. Match pelo nome e salário

1. Normalizar nome do ficheiro e nome do funcionário no app: minúsculas, sem acentos, espaços simples, remover prefixos/sufixos comuns (ex.: "Sr.", "Sra.").
2. Casar por nome exacto normalizado. Usar `Employee.code`/`Employee ID` só como ajuda.
3. Casos duvidosos (dois funcionários com o mesmo nome, nome parecido, sem correspondência): mostrar na pré-visualização e obrigar o RH a escolher ou ignorar.
4. Do funcionário escolhido, ler:
   - `salary` (salário base da folha);
   - `weeklyHours` e `dailyHours` (para salário/hora e salário/dia);
   - escala aplicada no período (`shiftAssignments`/`shifts`) e respectiva `toleranceMinutes`.
5. Funcionário sem salário: aviso na pré-visualização. O desconto dessa pessoa fica a zero e o ecrã di-lo.
6. Funcionário inactivo no ficheiro: aviso, não importa sem confirmação.

## 5. Persistência

1. `AttendanceRecord` ganha campos opcionais: `source: 'manual' | 'importado'` e `justification?: string`.
   Mantém compatibilidade: registos antigos ficam `manual`.
2. Novo registo de importações no snapshot (`snapshot.ts`): `punchImports: {id, fileName, importedAt, dates, employeeIds}`.
   Subir `SNAPSHOT_VERSION` para 10 e migrar (versões antigas aceites em `SUPPORTED_VERSIONS`).
3. Repositórios: `src/lib/db/hrRepository.ts`, `src/lib/supabase/hrRepository.ts` e migração SQL em `supabase/migrations/` para os campos novos.
4. Acções no store (`src/store/hr.tsx`):
   - `importPunchFile(payload)` — grava marcações do período e o registo de importação;
   - `justifyAttendance(employeeId, date, reason)` — grava/limpa justificação;
   - `importAttendanceToPayroll(employeeId, period)` — marca a pessoa como importada para a folha do período.

## 6. Simulação na folha (antes de importar)

Objectivo: ver números iguais aos da folha sem gravar nada.

1. Extrair de `generatePayroll` a parte pura que monta o pedido de cálculo (salário, subsídios, faltas, atrasos, regras resolvidas) para `src/lib/payroll/attendancePreview.ts`.
   `generatePayroll` e a simulação usam a **mesma** função. Assim os valores não divergem.
2. Para cada pessoa com marcações importadas, a simulação chama `calculatePayroll` (ou `simulatePayroll`) com:
   - faltas do período: horas = horas diárias dessa pessoa × nº de faltas não justificadas;
   - atrasos: minutos efectivos = `max(0, entrada − hora prevista − tolerância da escala)`, calculados como em `generatePayroll`;
   - regras resolvidas para o período (global, categoria, pessoa).
3. Ecrã de simulação:
   - por pessoa: salário base, salário/hora, salário/dia, faltas (dias e horas), minutos de atraso, desconto de faltas, desconto de atrasos, INSS, IRT, líquido;
   - total da empresa (soma dos descontos e dos líquidos);
   - se já existe lançamento na folha do período: mostrar lado a lado e destacar diferenças;
   - se não existe: indicar "será criado ao gerar a folha".
4. **Justificar falta** na tela de assiduidade actualiza a simulação em tempo real (a falta deixa de descontar).
5. Simulação não grava nada. O botão **Importar** grava as marcações; a folha é gerada depois com `generatePayroll`.

## 7. Folha salarial

1. **Atrasos**: manter a tolerância da escala/regras como está em `generatePayroll` (`shift?.toleranceMinutes ?? resolved.rules.lateness.toleranceMinutes`). Não fixar 15 min no código.
2. **Faltas**: dias sem marcação entram em `attendance` com `status: 'Ausente'`.
   Justificadas levam `justification` preenchido. `generatePayroll` passa a usar `record.justification` (hoje usa `record.notes.trim()`) para `justified`.
3. **Descontos**: já aparecem em `PayrollEntry` (`absenceDeductions`, `lateDeductions`) e em `PayrollDetail.tsx` com o detalhe de cada evento. Confirmar que os eventos importados mostram tolerância e minutos efectivos.
4. **Salário/hora e salário/dia**: vêm do motor; não duplicar fórmulas na tela de assiduidade. A tela só mostra o que o motor devolve.

## 8. Fases

| Fase | Trabalho | Ficheiros | Como validar |
| --- | --- | --- | --- |
| 0 | Instalar `xlsx`; criar pasta e tipos | `package.json`, `src/lib/attendance/types.ts` | `npm run build` |
| 1 | Parser puro a partir do protótipo | `parsePunchFile.ts` | Vitest com o `.xls` real: 19 dias, 29 pessoas |
| 2 | Match por nome e leitura do salário/escala | `matchEmployees.ts` | Vitest: acentos, nomes repetidos, sem match |
| 3 | Cálculo com tolerância da escala | `computeAttendance.ts` | Vitest: 08:15 sem atraso com tolerância 15; 08:16 com atraso |
| 4 | Preparar cálculo partilhado com a folha | `attendancePreview.ts`, `store/hr.tsx` | Comparar simulação com folha gerada: valores iguais |
| 5 | Persistência e migração | `snapshot.ts`, repositórios, SQL, `store/hr.tsx` | Snapshot antigo migra sem perder dados |
| 6 | Calendário e importação | `Attendance.tsx`, `AttendanceCalendar.tsx`, `AttendanceImportDialog.tsx` | Carregar o `.xls` real no browser/desktop |
| 7 | Detalhe, justificar e simular | `AttendancePersonDialog.tsx`, `AttendancePayrollSimulation.tsx` | Justificar muda o desconto na simulação |
| 8 | Importar para folha e gerar | `generatePayroll`, `PayrollDetail.tsx` | Gerar folha e conferir desconto de um caso real |
| 9 | Revisão final | — | `npm run build`, testes, conferência visual |

## 9. Riscos e decisões

- **`.xls` antigo**: `read-excel-file` não lê. Usar SheetJS (`npm i xlsx`) ou pedir conversão para `.xlsx`. Preferível SheetJS.
- **Nomes parecidos**: o match automático pode falhar. A pré-visualização é obrigatória antes de gravar.
- **Salário em falta na ficha**: não inventar valor. Bloquear o desconto dessa pessoa e avisar.
- **Tolerância diferente por escala**: o mesmo ficheiro pode dar atrasos diferentes por pessoa. O cálculo tem de ser por pessoa, nunca um valor único.
- **Ficheiro parcial**: importar só os dias presentes no ficheiro; não apagar marcações manuais de outros dias sem confirmação.
- **Duplicados**: reimportar o mesmo período actualiza os dias importados (mesmo `employeeId|date`), sem duplicar.
- **Lançamentos já gerados**: não são recalculados. A simulação mostra se o lançamento existente difere; aplicar a folha é decisão do RH.
