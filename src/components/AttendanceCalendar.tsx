import { useMemo, useState } from 'react';
import { CalendarCheck2, Clock, FileSpreadsheet, Search, UserCheck } from 'lucide-react';
import type { PunchImport } from '../mockData';
import { useHr } from '../store/hr';
import { buildAttendanceRows } from '../lib/attendance/rows';
import {
  dateLong,
  formatHours,
  formatKz,
  periodLabel,
  shortDate,
  weekdayOf,
} from '../lib/attendance/format';
import { DsCard, DsInput, DsStatCard } from './ds';
import AttendancePersonDialog from './AttendancePersonDialog';

interface AttendanceCalendarProps {
  punchImport: PunchImport;
}

type QuickFilter = 'all' | 'absent' | 'late' | 'one';

const QUICK_LABELS: Record<QuickFilter, string> = {
  all: 'Todos',
  absent: 'Com faltas',
  late: 'Com atrasos',
  one: 'Só uma marcação',
};

export default function AttendanceCalendar({ punchImport }: AttendanceCalendarProps) {
  const {
    employees,
    attendance,
    shifts,
    shiftAssignments,
    payrollRules,
    settings,
    payroll,
  } = useHr();
  const [search, setSearch] = useState('');
  const [quick, setQuick] = useState<QuickFilter>('all');
  const [personId, setPersonId] = useState<string | null>(null);

  const rows = useMemo(
    () =>
      buildAttendanceRows({
        employees,
        importRecord: punchImport,
        attendance,
        payrollRules,
        shifts,
        shiftAssignments,
        autoDeductions: settings.attendanceAutoDeductions !== false,
        existingPayroll: payroll,
      }),
    [employees, punchImport, attendance, payrollRules, shifts, shiftAssignments, settings, payroll]
  );

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    return rows.filter((row) => {
      if (query && !row.employee.name.toLowerCase().includes(query)) return false;
      if (quick === 'absent' && row.summary.absentDays === 0) return false;
      if (quick === 'late' && row.summary.lateDays === 0) return false;
      if (quick === 'one' && row.summary.oneMarkDays === 0) return false;
      return true;
    });
  }, [rows, search, quick]);

  const totals = useMemo(() => {
    let unjust = 0;
    let justified = 0;
    let lateDays = 0;
    let oneMark = 0;
    let absenceDeductions = 0;
    let lateDeductions = 0;
    let absenceHours = 0;
    for (const row of rows) {
      unjust += row.summary.unjustifiedAbsentDays;
      justified += row.summary.justifiedAbsentDays;
      lateDays += row.summary.lateDays;
      oneMark += row.summary.oneMarkDays;
      absenceDeductions += row.preview.calculation?.absenceDeductions ?? 0;
      lateDeductions += row.preview.calculation?.lateDeductions ?? 0;
      absenceHours += row.preview.calculation?.absenceHours ?? 0;
    }
    return { unjust, justified, lateDays, oneMark, absenceDeductions, lateDeductions, absenceHours };
  }, [rows]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-2 text-ds-label font-bold text-ds-ink">
            <CalendarCheck2 className="h-4 w-4 text-ds-brand" />
            Assiduidade importada · {periodLabel(punchImport.dates)}
          </h2>
          <p className="mt-0.5 flex items-center gap-1.5 text-ds-xs text-ds-muted">
            <FileSpreadsheet className="h-3.5 w-3.5" />
            {punchImport.fileName} · {punchImport.dates.length} dia(s) · {rows.length} pessoa(s)
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {(Object.keys(QUICK_LABELS) as QuickFilter[]).map((key) => (
            <button
              key={key}
              type="button"
              onClick={() => setQuick(key)}
              className={`h-8 rounded-ds-sm border px-3 text-[12.5px] font-semibold transition-colors ${
                quick === key
                  ? 'border-ds-brand-tint bg-ds-brand-soft text-ds-brand-ink'
                  : 'border-ds-line-strong bg-ds-surface text-ds-body hover:bg-ds-surface-muted'
              }`}
            >
              {QUICK_LABELS[key]}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <DsStatCard
          label="Faltas não justificadas"
          value={`${totals.unjust} dia(s)`}
          icon={UserCheck}
          tone={totals.unjust > 0 ? 'warning' : 'success'}
          hint={`${formatHours(totals.absenceHours)} de ausência · ${totals.justified} justificada(s)`}
        />
        <DsStatCard
          label="Atrasos"
          value={`${totals.lateDays} dia(s)`}
          icon={Clock}
          tone="warning"
          hint="acima da tolerância da escala"
        />
        <DsStatCard
          label="Só uma marcação"
          value={`${totals.oneMark} dia(s)`}
          icon={CalendarCheck2}
          tone="info"
          hint="não conta como falta"
        />
        <DsStatCard
          label="Desconto na folha"
          value={formatKz(totals.absenceDeductions + totals.lateDeductions)}
          icon={Clock}
          tone="brand"
          hint={`faltas ${formatKz(totals.absenceDeductions)} · atrasos ${formatKz(totals.lateDeductions)}`}
        />
      </div>

      <DsCard>
        <div className="flex flex-wrap items-center gap-2.5 border-b border-ds-line-soft px-5 py-3">
          <div className="relative min-w-[220px] max-w-[340px] flex-1">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ds-subtle"
            />
            <DsInput
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Buscar colaborador…"
              aria-label="Buscar colaborador na assiduidade"
              className="h-[34px] pl-9 text-ds-sm"
            />
          </div>
          <span className="ml-auto whitespace-nowrap text-ds-sm text-ds-muted">
            {filtered.length} de {rows.length} pessoa(s)
          </span>
        </div>

        {filtered.length === 0 ? (
          <p className="px-5 py-8 text-center text-ds-sm text-ds-muted">
            Nenhuma pessoa com estes filtros.
          </p>
        ) : (
          <div className="max-h-[70vh] overflow-auto">
            <table className="min-w-full border-separate border-spacing-0 text-left">
              <thead>
                <tr>
                  <th
                    scope="col"
                    className="sticky left-0 top-0 z-30 min-w-[220px] border-b border-r border-ds-line-soft bg-ds-surface-muted px-3 py-2 text-ds-micro font-bold uppercase text-ds-muted"
                  >
                    Colaborador
                  </th>
                  {punchImport.dates.map((date) => (
                    <th
                      key={date}
                      scope="col"
                      className="sticky top-0 z-20 min-w-[82px] border-b border-r border-ds-line-soft bg-ds-surface-muted px-2 py-2 text-center text-ds-micro font-bold uppercase text-ds-muted"
                      title={dateLong(date)}
                    >
                      <span className="block">{weekdayOf(date).slice(0, 3)}</span>
                      <span className="block tabular-nums">{shortDate(date)}</span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {filtered.map(({ employee, summary }) => (
                  <tr key={employee.id}>
                    <th
                      scope="row"
                      className="sticky left-0 z-10 border-b border-r border-ds-line-soft bg-ds-surface px-3 py-2 text-left"
                    >
                      <button
                        type="button"
                        onClick={() => setPersonId(employee.id)}
                        className="block w-full text-left hover:text-ds-brand-ink"
                      >
                        <span className="block max-w-[210px] truncate text-ds-sm font-semibold text-ds-ink">
                          {employee.name}
                        </span>
                        <span className="block text-ds-xs text-ds-muted tabular-nums">
                          {employee.salary > 0 ? formatKz(employee.salary) : 'Sem salário na ficha'}
                        </span>
                      </button>
                    </th>
                    {summary.days.map((day) => {
                      const title = `${dateLong(day.date)}\n${
                        day.entry ? `Entrada ${day.entry}` : 'Sem entrada'
                      } · ${day.exit ? `Saída ${day.exit}` : 'Sem saída'}${
                        day.justification ? `\nJustificada: ${day.justification}` : ''
                      }${day.late ? `\nAtraso ${day.lateMinutes} min além da tolerância` : ''}`;
                      const classes =
                        day.kind === 'worked'
                          ? day.late
                            ? 'bg-ds-warning-soft text-ds-warning-ink'
                            : 'bg-ds-surface text-ds-body'
                          : day.kind === 'one-mark'
                            ? 'bg-ds-info-soft text-ds-info-ink'
                            : day.kind === 'justified'
                              ? 'bg-ds-success-soft text-ds-success-ink'
                              : 'bg-ds-danger-soft text-ds-danger-ink';
                      return (
                        <td
                          key={day.date}
                          title={title}
                          className={`border-b border-r border-ds-line-soft px-1.5 py-1 text-center align-middle text-[11px] leading-tight ${classes}`}
                        >
                          {day.kind === 'worked' && (
                            <>
                              <span className="block font-semibold tabular-nums">{day.entry}</span>
                              <span className="block tabular-nums opacity-75">{day.exit}</span>
                              {day.late && <span className="block font-bold">Atraso</span>}
                            </>
                          )}
                          {day.kind === 'one-mark' && (
                            <>
                              <span className="block font-semibold tabular-nums">
                                {day.entry ?? day.exit}
                              </span>
                              <span className="block opacity-80">Só uma</span>
                            </>
                          )}
                          {day.kind === 'absent' && <span className="font-semibold">Falta</span>}
                          {day.kind === 'justified' && (
                            <>
                              <span className="block font-bold">J</span>
                              <span className="block truncate opacity-80">{day.justification}</span>
                            </>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="flex flex-wrap gap-3 border-t border-ds-line-soft px-5 py-3 text-ds-xs text-ds-muted">
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-3 w-3 rounded-sm bg-ds-warning-soft" /> Atraso
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-3 w-3 rounded-sm bg-ds-info-soft" /> Só uma marcação
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-3 w-3 rounded-sm bg-ds-danger-soft" /> Falta
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-3 w-3 rounded-sm bg-ds-success-soft" /> Falta justificada
          </span>
          <span className="ml-auto">Clique no nome para ver os dias, justificar faltas e simular na folha.</span>
        </div>
      </DsCard>

      {personId && (
        <AttendancePersonDialog
          open={personId !== null}
          employeeId={personId}
          punchImport={punchImport}
          onClose={() => setPersonId(null)}
        />
      )}
    </div>
  );
}
