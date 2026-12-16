import { useMemo } from 'react';
import { toast } from 'sonner';
import type { PunchImport } from '../mockData';
import { useHr } from '../store/hr';
import { buildAttendanceRow } from '../lib/attendance/rows';
import { dateLong, formatHours, formatKz } from '../lib/attendance/format';
import { JUSTIFICATION_REASONS } from '../lib/attendance/types';
import { DsBadge, DsButton, DsDialog, DsSelect } from './ds';

interface AttendancePersonDialogProps {
  open: boolean;
  employeeId: string;
  punchImport: PunchImport;
  onClose: () => void;
}

const KIND_TONE = {
  worked: 'success',
  'one-mark': 'info',
  absent: 'danger',
  justified: 'success',
} as const;

const KIND_LABEL = {
  worked: 'Trabalhou',
  'one-mark': 'Só uma marcação',
  absent: 'Falta',
  justified: 'Falta justificada',
} as const;

export default function AttendancePersonDialog({
  open,
  employeeId,
  punchImport,
  onClose,
}: AttendancePersonDialogProps) {
  const {
    employees,
    attendance,
    shifts,
    shiftAssignments,
    payrollRules,
    settings,
    payroll,
    justifyAttendance,
  } = useHr();

  const employee = employees.find((item) => item.id === employeeId);
  const autoDeductions = settings.attendanceAutoDeductions !== false;

  const row = useMemo(() => {
    if (!employee) return null;
    return buildAttendanceRow({
      employee,
      punchImport,
      attendance,
      payrollRules,
      shifts,
      shiftAssignments,
      autoDeductions,
      existingPayroll: payroll,
    });
  }, [employee, punchImport, attendance, payrollRules, shifts, shiftAssignments, autoDeductions, payroll]);

  if (!employee || !row) return null;

  const { summary, preview } = row;
  const calculation = preview.calculation;
  const recordByDate = new Map(
    attendance
      .filter((record) => record.employeeId === employee.id)
      .map((record) => [record.date, record])
  );

  const justify = (date: string, reason: string) => {
    const result = justifyAttendance(employee.id, date, reason);
    if (!result.ok) {
      toast(result.error ?? 'Não foi possível guardar a justificação.');
      return;
    }
    toast(reason ? `Falta de ${date} justificada (${reason}).` : `Justificação de ${date} removida.`);
  };

  return (
    <DsDialog
      open={open}
      onClose={onClose}
      title={employee.name}
      description={`${periodLabelOf(punchImport)} · Salário da ficha: ${
        employee.salary > 0 ? formatKz(employee.salary) : 'sem salário definido'
      }`}
      className="max-w-[900px]"
      footer={
        <DsButton variant="secondary" size="md" onClick={onClose}>
          Fechar
        </DsButton>
      }
    >
      <div className="space-y-4">
        {preview.error && (
          <p className="rounded-ds-sm border border-ds-danger/40 bg-ds-danger-soft px-3.5 py-2.5 text-ds-sm text-ds-danger-ink">
            {preview.error}
          </p>
        )}

        {calculation && (
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <div className="rounded-ds-sm border border-ds-line-soft px-3 py-2.5">
              <p className="text-ds-micro font-bold uppercase text-ds-muted">Salário/hora</p>
              <p className="text-ds-label font-bold text-ds-ink tabular-nums">
                {formatKz(calculation.hourlyRate)}
              </p>
            </div>
            <div className="rounded-ds-sm border border-ds-line-soft px-3 py-2.5">
              <p className="text-ds-micro font-bold uppercase text-ds-muted">Salário/dia</p>
              <p className="text-ds-label font-bold text-ds-ink tabular-nums">
                {formatKz(calculation.dailyRate)}
              </p>
            </div>
            <div className="rounded-ds-sm border border-ds-line-soft px-3 py-2.5">
              <p className="text-ds-micro font-bold uppercase text-ds-muted">Faltas não justificadas</p>
              <p className="text-ds-label font-bold text-ds-ink tabular-nums">
                {summary.unjustifiedAbsentDays} dia(s) · {formatHours(calculation.absenceHours)}
              </p>
            </div>
            <div className="rounded-ds-sm border border-ds-line-soft px-3 py-2.5">
              <p className="text-ds-micro font-bold uppercase text-ds-muted">Desconto total</p>
              <p className="text-ds-label font-bold text-ds-danger-ink tabular-nums">
                {formatKz(calculation.absenceDeductions + calculation.lateDeductions)}
              </p>
              <p className="text-ds-xs text-ds-muted">
                faltas {formatKz(calculation.absenceDeductions)} · atrasos{' '}
                {formatKz(calculation.lateDeductions)}
              </p>
            </div>
          </div>
        )}

        <p className="text-ds-xs text-ds-muted">
          Atraso: {summary.lateDays} dia(s), {summary.lateMinutes} min além da tolerância da escala.
          Faltas justificadas: {summary.justifiedAbsentDays}. Só uma marcação: {summary.oneMarkDays}.
        </p>

        <div className="max-h-[42vh] overflow-auto rounded-ds-sm border border-ds-line-soft">
          <table className="w-full text-left">
            <thead className="sticky top-0 bg-ds-surface-muted text-ds-micro uppercase text-ds-muted">
              <tr>
                <th className="whitespace-nowrap px-3 py-2.5 font-bold">Dia</th>
                <th className="whitespace-nowrap px-3 py-2.5 font-bold">Entrada</th>
                <th className="whitespace-nowrap px-3 py-2.5 font-bold">Saída</th>
                <th className="whitespace-nowrap px-3 py-2.5 font-bold">Estado</th>
                <th className="whitespace-nowrap px-3 py-2.5 font-bold">Justificação</th>
              </tr>
            </thead>
            <tbody>
              {summary.days.map((day) => {
                const record = recordByDate.get(day.date);
                const reason =
                  record?.justification?.trim() ||
                  (day.kind === 'justified' ? day.justification : '');
                const canJustify = day.kind === 'absent' || day.kind === 'justified';
                return (
                  <tr key={day.date} className="border-t border-ds-line-soft">
                    <td className="whitespace-nowrap px-3 py-2 text-ds-sm text-ds-body">
                      {dateLong(day.date)}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2 text-ds-sm text-ds-muted tabular-nums">
                      {day.entry ?? '—'}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2 text-ds-sm text-ds-muted tabular-nums">
                      {day.exit ?? '—'}
                    </td>
                    <td className="px-3 py-2">
                      <DsBadge tone={KIND_TONE[day.kind]} dot>
                        {KIND_LABEL[day.kind]}
                      </DsBadge>
                      {day.late && (
                        <span className="mt-1 block text-ds-xs text-ds-warning-ink">
                          {day.lateMinutes} min além da tolerância
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2">
                      {canJustify ? (
                        <div className="flex items-center gap-2">
                          <DsSelect
                            value={reason}
                            onChange={(event) => justify(day.date, event.target.value)}
                            placeholder="Sem justificação"
                            options={[
                              ...JUSTIFICATION_REASONS.map((item) => ({
                                value: item as string,
                                label: item as string,
                              })),
                              ...(reason &&
                              !(JUSTIFICATION_REASONS as readonly string[]).includes(reason)
                                ? [{ value: reason, label: reason }]
                                : []),
                            ]}
                            className="h-[32px] min-w-[170px] text-ds-sm"
                            aria-label={`Justificação de ${dateLong(day.date)}`}
                          />
                        </div>
                      ) : (
                        <span className="text-ds-xs text-ds-subtle">—</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </DsDialog>
  );
}

function periodLabelOf(punchImport: PunchImport): string {
  const first = punchImport.dates[0];
  const last = punchImport.dates[punchImport.dates.length - 1];
  return first === last ? dateLong(first) : `${dateLong(first)} a ${dateLong(last)}`;
}
