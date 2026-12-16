import { useMemo } from 'react';
import { Calculator } from 'lucide-react';
import type { PunchImport } from '../mockData';
import { useHr } from '../store/hr';
import { buildAttendanceRows, periodOfImport } from '../lib/attendance/rows';
import { formatHours, formatKz, periodLabel } from '../lib/attendance/format';
import { formatPeriod } from '../lib/dates';
import { DsBadge, DsButton, DsDialog } from './ds';

interface AttendancePayrollSimulationProps {
  open: boolean;
  punchImport: PunchImport | null;
  onClose: () => void;
}

/**
 * Simulação do impacto na folha antes de gerar. Usa o mesmo cálculo da folha
 * (calculateEntry) e não grava nada.
 */
export default function AttendancePayrollSimulation({
  open,
  punchImport,
  onClose,
}: AttendancePayrollSimulationProps) {
  const {
    employees,
    attendance,
    shifts,
    shiftAssignments,
    payrollRules,
    settings,
    payroll,
  } = useHr();

  const rows = useMemo(() => {
    if (!punchImport) return [];
    return buildAttendanceRows({
      employees,
      importRecord: punchImport,
      attendance,
      payrollRules,
      shifts,
      shiftAssignments,
      autoDeductions: settings.attendanceAutoDeductions !== false,
      existingPayroll: payroll,
    });
  }, [punchImport, employees, attendance, payrollRules, shifts, shiftAssignments, settings, payroll]);

  const totals = useMemo(() => {
    let absenceDeductions = 0;
    let lateDeductions = 0;
    let net = 0;
    let absenceHours = 0;
    for (const row of rows) {
      absenceDeductions += row.preview.calculation?.absenceDeductions ?? 0;
      lateDeductions += row.preview.calculation?.lateDeductions ?? 0;
      net += row.preview.calculation?.net ?? 0;
      absenceHours += row.preview.calculation?.absenceHours ?? 0;
    }
    return { absenceDeductions, lateDeductions, net, absenceHours };
  }, [rows]);

  const period = punchImport ? periodOfImport(punchImport) : '';
  const withoutSalary = rows.filter((row) => row.employee.salary <= 0).length;
  const autoDeductions = settings.attendanceAutoDeductions !== false;

  return (
    <DsDialog
      open={open}
      onClose={onClose}
      title="Simular na folha"
      description={
        punchImport
          ? `${periodLabel(punchImport.dates)} · ${formatPeriod(period)} · Mesmos cálculos da folha, sem gravar nada.`
          : 'Importe primeiro o ficheiro de assiduidade.'
      }
      className="max-w-[1180px]"
      footer={
        <>
          <span className="mr-auto self-center text-ds-xs text-ds-muted">
            Ao gerar a folha do período, estes valores são usados.
          </span>
          <DsButton variant="secondary" size="md" onClick={onClose}>
            Fechar
          </DsButton>
        </>
      }
    >
      {!punchImport ? (
        <p className="text-ds-sm text-ds-muted">Sem importação de assiduidade.</p>
      ) : (
        <div className="space-y-4">
          {!autoDeductions && (
            <p className="rounded-ds-sm border border-ds-warning/40 bg-ds-warning-soft px-3.5 py-2.5 text-ds-sm text-ds-warning-ink">
              Os descontos automáticos de faltas e atrasos estão desligados nas Configurações de
              frequência. A folha só desconta INSS e IRT.
            </p>
          )}
          {withoutSalary > 0 && (
            <p className="rounded-ds-sm border border-ds-danger/40 bg-ds-danger-soft px-3.5 py-2.5 text-ds-sm text-ds-danger-ink">
              {withoutSalary} pessoa(s) sem salário na ficha. O desconto dessas pessoas fica a zero.
              Complete a ficha do funcionário e volte a simular.
            </p>
          )}

          <div className="overflow-auto rounded-ds-sm border border-ds-line-soft" style={{ maxHeight: '56vh' }}>
            <table className="w-full text-left">
              <thead className="sticky top-0 z-10 bg-ds-surface-muted text-ds-micro uppercase text-ds-muted">
                <tr>
                  <th className="whitespace-nowrap px-3 py-2.5 font-bold">Colaborador</th>
                  <th className="whitespace-nowrap px-3 py-2.5 text-right font-bold">Salário</th>
                  <th className="whitespace-nowrap px-3 py-2.5 text-right font-bold">Hora</th>
                  <th className="whitespace-nowrap px-3 py-2.5 text-right font-bold">Dia</th>
                  <th className="whitespace-nowrap px-3 py-2.5 text-right font-bold">Faltas</th>
                  <th className="whitespace-nowrap px-3 py-2.5 text-right font-bold">Atrasos</th>
                  <th className="whitespace-nowrap px-3 py-2.5 text-right font-bold">Desc. faltas</th>
                  <th className="whitespace-nowrap px-3 py-2.5 text-right font-bold">Desc. atrasos</th>
                  <th className="whitespace-nowrap px-3 py-2.5 text-right font-bold">Líquido</th>
                  <th className="whitespace-nowrap px-3 py-2.5 font-bold">Folha</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(({ employee, summary, preview }) => {
                  const calculation = preview.calculation;
                  return (
                    <tr key={employee.id} className="border-t border-ds-line-soft">
                      <td className="px-3 py-2">
                        <p className="text-ds-sm font-semibold text-ds-ink">{employee.name}</p>
                        {employee.salary <= 0 && (
                          <span className="text-ds-xs text-ds-danger-ink">Sem salário na ficha</span>
                        )}
                        {preview.error && (
                          <span className="block text-ds-xs text-ds-danger-ink">{preview.error}</span>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 text-right text-ds-sm text-ds-muted tabular-nums">
                        {formatKz(employee.salary)}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 text-right text-ds-sm text-ds-muted tabular-nums">
                        {calculation ? formatKz(calculation.hourlyRate) : '—'}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 text-right text-ds-sm text-ds-muted tabular-nums">
                        {calculation ? formatKz(calculation.dailyRate) : '—'}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 text-right text-ds-sm text-ds-body tabular-nums">
                        {calculation
                          ? `${summary.unjustifiedAbsentDays} d · ${formatHours(calculation.absenceHours)}`
                          : '—'}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 text-right text-ds-sm text-ds-body tabular-nums">
                        {summary.lateDays} d · {summary.lateMinutes} min
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 text-right text-ds-sm text-ds-danger-ink tabular-nums">
                        {calculation ? formatKz(calculation.absenceDeductions) : '—'}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 text-right text-ds-sm text-ds-danger-ink tabular-nums">
                        {calculation ? formatKz(calculation.lateDeductions) : '—'}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 text-right text-ds-sm font-semibold text-ds-ink tabular-nums">
                        {calculation ? formatKz(calculation.net) : '—'}
                      </td>
                      <td className="px-3 py-2">
                        {preview.existing ? (
                          preview.matchesExisting ? (
                            <DsBadge tone="success" dot>
                              Bate certo
                            </DsBadge>
                          ) : (
                            <DsBadge tone="warning" dot>
                              Difere {formatKz(preview.netDifference ?? 0)}
                            </DsBadge>
                          )
                        ) : (
                          <DsBadge tone="info" dot>
                            Sem lançamento
                          </DsBadge>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot className="sticky bottom-0 bg-ds-surface-muted">
                <tr className="border-t border-ds-line">
                  <td className="px-3 py-2.5 text-ds-sm font-bold text-ds-ink" colSpan={4}>
                    Total · {rows.length} pessoa(s)
                  </td>
                  <td className="whitespace-nowrap px-3 py-2.5 text-right text-ds-sm font-semibold text-ds-body tabular-nums">
                    {formatHours(totals.absenceHours)}
                  </td>
                  <td className="px-3 py-2.5" />
                  <td className="whitespace-nowrap px-3 py-2.5 text-right text-ds-sm font-bold text-ds-danger-ink tabular-nums">
                    {formatKz(totals.absenceDeductions)}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2.5 text-right text-ds-sm font-bold text-ds-danger-ink tabular-nums">
                    {formatKz(totals.lateDeductions)}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2.5 text-right text-ds-sm font-bold text-ds-ink tabular-nums">
                    {formatKz(totals.net)}
                  </td>
                  <td />
                </tr>
              </tfoot>
            </table>
          </div>

          <p className="flex items-start gap-2 text-ds-xs text-ds-muted">
            <Calculator className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            Salário, salário/hora e salário/dia vêm da ficha do funcionário. Os atrasos usam a
            tolerância da escala de cada pessoa (ou das regras da folha). As faltas justificadas não
            descontam.
          </p>
        </div>
      )}
    </DsDialog>
  );
}
