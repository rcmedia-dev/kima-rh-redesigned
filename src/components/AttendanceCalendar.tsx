import { useMemo, useState } from 'react';
import {
  CalendarCheck2,
  Clock,
  FileSpreadsheet,
  Search,
  UserCheck,
  Wallet,
} from 'lucide-react';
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
    <section className="card" aria-labelledby="att-cal-title">
      <div className="card-head">
        <div>
          <h2 className="card-title" id="att-cal-title">
            Assiduidade importada · {periodLabel(punchImport.dates)}
          </h2>
          <p className="card-sub" style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            <FileSpreadsheet className="ic" aria-hidden="true" style={{ width: 13, height: 13 }} />
            {punchImport.fileName} · {punchImport.dates.length} dia(s) · {rows.length} pessoa(s)
          </p>
        </div>
        <div className="cal-filters" role="group" aria-label="Filtros rápidos da assiduidade">
          {(Object.keys(QUICK_LABELS) as QuickFilter[]).map((key) => (
            <button
              key={key}
              type="button"
              onClick={() => setQuick(key)}
              className={`chip-btn${quick === key ? ' on' : ''}`}
              aria-pressed={quick === key}
            >
              {QUICK_LABELS[key]}
            </button>
          ))}
        </div>
      </div>

      <div className="att-stat-row">
        <div className="att-stat">
          <span className="ico tint-amber">
            <UserCheck className="ic" />
          </span>
          <div className="min-w-0">
            <span>Faltas não justificadas</span>
            <b>{totals.unjust} dia(s)</b>
            <small>
              {formatHours(totals.absenceHours)} de ausência · {totals.justified} justificada(s)
            </small>
          </div>
        </div>
        <div className="att-stat">
          <span className="ico tint-amber">
            <Clock className="ic" />
          </span>
          <div className="min-w-0">
            <span>Atrasos</span>
            <b>{totals.lateDays} dia(s)</b>
            <small>acima da tolerância da escala</small>
          </div>
        </div>
        <div className="att-stat">
          <span className="ico tint-info">
            <CalendarCheck2 className="ic" />
          </span>
          <div className="min-w-0">
            <span>Só uma marcação</span>
            <b>{totals.oneMark} dia(s)</b>
            <small>não conta como falta</small>
          </div>
        </div>
        <div className="att-stat">
          <span className="ico tint-brand">
            <Wallet className="ic" />
          </span>
          <div className="min-w-0">
            <span>Desconto na folha</span>
            <b>{formatKz(totals.absenceDeductions + totals.lateDeductions)}</b>
            <small>
              faltas {formatKz(totals.absenceDeductions)} · atrasos {formatKz(totals.lateDeductions)}
            </small>
          </div>
        </div>
      </div>

      <div className="toolbar">
        <label className="srch">
          <Search className="ic" aria-hidden="true" />
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Buscar colaborador…"
            aria-label="Buscar colaborador na assiduidade"
          />
        </label>
        <span className="tbl-count">
          {filtered.length} de {rows.length} pessoa(s)
        </span>
      </div>

      {filtered.length === 0 ? (
        <p className="exp-empty">Nenhuma pessoa com estes filtros.</p>
      ) : (
        <div className="cal-scroll">
          <table className="cal-table">
            <thead>
              <tr>
                <th scope="col" className="cal-name">
                  Colaborador
                </th>
                {punchImport.dates.map((date) => (
                  <th key={date} scope="col" title={dateLong(date)}>
                    <span style={{ display: 'block' }}>{weekdayOf(date).slice(0, 3)}</span>
                    <span style={{ display: 'block' }}>{shortDate(date)}</span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filtered.map(({ employee, summary }) => (
                <tr key={employee.id}>
                  <th scope="row" className="cal-name">
                    <button
                      type="button"
                      onClick={() => setPersonId(employee.id)}
                      className="cal-btn"
                    >
                      <strong>{employee.name}</strong>
                      <span>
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
                    const kindClass =
                      day.kind === 'worked'
                        ? day.late
                          ? 'late'
                          : 'worked'
                        : day.kind === 'one-mark'
                          ? 'one'
                          : day.kind === 'justified'
                            ? 'just'
                            : 'absent';
                    return (
                      <td key={day.date} title={title} className={`cal-cell ${kindClass}`}>
                        {day.kind === 'worked' && (
                          <>
                            <span style={{ display: 'block', fontWeight: 600 }}>{day.entry}</span>
                            <span style={{ display: 'block', opacity: 0.75 }}>{day.exit}</span>
                            {day.late && <span style={{ display: 'block', fontWeight: 700 }}>Atraso</span>}
                          </>
                        )}
                        {day.kind === 'one-mark' && (
                          <>
                            <span style={{ display: 'block', fontWeight: 600 }}>
                              {day.entry ?? day.exit}
                            </span>
                            <span style={{ display: 'block', opacity: 0.8 }}>Só uma</span>
                          </>
                        )}
                        {day.kind === 'absent' && <span style={{ fontWeight: 700 }}>Falta</span>}
                        {day.kind === 'justified' && (
                          <>
                            <span style={{ display: 'block', fontWeight: 700 }}>J</span>
                            <span
                              style={{
                                display: 'block',
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                                whiteSpace: 'nowrap',
                                opacity: 0.8,
                              }}
                            >
                              {day.justification}
                            </span>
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

      <div className="cal-legend">
        <span>
          <i className="lg-late" /> Atraso
        </span>
        <span>
          <i className="lg-one" /> Só uma marcação
        </span>
        <span>
          <i className="lg-absent" /> Falta
        </span>
        <span>
          <i className="lg-just" /> Falta justificada
        </span>
        <span className="cal-hint">
          Clique no nome para ver os dias, justificar faltas e simular na folha.
        </span>
      </div>

      {personId && (
        <AttendancePersonDialog
          open={personId !== null}
          employeeId={personId}
          punchImport={punchImport}
          onClose={() => setPersonId(null)}
        />
      )}
    </section>
  );
}
