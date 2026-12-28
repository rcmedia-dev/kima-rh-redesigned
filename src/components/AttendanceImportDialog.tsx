import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  FileSpreadsheet,
  Upload,
  Users,
} from 'lucide-react';
import { useHr } from '../store/hr';
import { parsePunchFile } from '../lib/attendance/parsePunchFile';
import { matchPunchEmployees } from '../lib/attendance/matchEmployees';
import type { PunchFile, PunchMatch } from '../lib/attendance/types';
import { formatKz } from '../lib/attendance/format';

interface AttendanceImportDialogProps {
  onClose: () => void;
}

const WEEKDAYS_LONG = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];
const MONTHS_LONG = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

const getTodayLabel = () => {
  const now = new Date();
  const raw = `${WEEKDAYS_LONG[now.getDay()]}, ${now.getDate()} de ${MONTHS_LONG[now.getMonth()]}`;
  return raw.charAt(0).toUpperCase() + raw.slice(1);
};

export default function AttendanceImportDialog({ onClose }: AttendanceImportDialogProps) {
  const { employees, importPunchFile } = useHr();
  const [parsed, setParsed] = useState<PunchFile | null>(null);
  const [matches, setMatches] = useState<PunchMatch[]>([]);
  const [mapping, setMapping] = useState<Record<number, string>>({});
  const [error, setError] = useState('');
  const [reading, setReading] = useState(false);

  const todayLabel = getTodayLabel();

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    setParsed(null);
    setMatches([]);
    setMapping({});
    setError('');
    setReading(true);
    try {
      const buffer = await file.arrayBuffer();
      const result = parsePunchFile(buffer, file.name);
      const nextMatches = matchPunchEmployees(employees, result.employees);
      const nextMapping: Record<number, string> = {};
      nextMatches.forEach((match, index) => {
        nextMapping[index] = match.employeeId ?? '';
      });
      setParsed(result);
      setMatches(nextMatches);
      setMapping(nextMapping);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível ler o ficheiro.');
    } finally {
      setReading(false);
    }
  };

  const selectedIds = useMemo(
    () => Object.values(mapping).filter((id) => Boolean(id)),
    [mapping]
  );
  const hasDuplicates = useMemo(
    () => new Set(selectedIds).size !== selectedIds.length,
    [selectedIds]
  );
  const mappedCount = selectedIds.length;
  const ignoredCount = matches.length - mappedCount;

  const employeeOptions = useMemo(
    () =>
      employees.map((employee) => ({
        value: employee.id,
        label: `${employee.name}${employee.salary > 0 ? ` · ${formatKz(employee.salary)}` : ' · sem salário'}`,
      })),
    [employees]
  );

  const confirm = () => {
    if (!parsed || mappedCount === 0) return;
    if (hasDuplicates) {
      setError('Há dois nomes do ficheiro ligados ao mesmo funcionário.');
      return;
    }

    const records: Array<{ employeeId: string; date: string; entry: string; exit: string }> = [];
    matches.forEach((match, index) => {
      const employeeId = mapping[index];
      if (!employeeId) return;
      for (const date of parsed.dates) {
        const day = match.fileEmployee.days[date];
        records.push({
          employeeId,
          date,
          entry: day?.in ?? '',
          exit: day?.out ?? '',
        });
      }
    });

    const result = importPunchFile({
      fileName: parsed.fileName,
      dates: parsed.dates,
      records,
    });
    if (!result.ok) {
      setError(result.error ?? 'Não foi possível importar o ficheiro.');
      return;
    }

    toast(
      `Importadas ${result.imported} marcação(ões) para ${mappedCount} funcionário(s).` +
        (ignoredCount > 0
          ? ` ${ignoredCount} pessoa(s) do ficheiro ficaram ignoradas.`
          : '')
    );
    onClose();
  };

  const fileOk = Boolean(parsed);
  const linkedOk = mappedCount > 0;
  const canImport = fileOk && linkedOk && !hasDuplicates;

  const progress = matches.length > 0 ? Math.round((mappedCount / matches.length) * 100) : 0;
  const progressNote = !parsed
    ? 'Escolha o ficheiro do relógio de ponto para começar.'
    : hasDuplicates
      ? 'Há pessoas ligadas ao mesmo funcionário. Corrija antes de importar.'
      : `${mappedCount} de ${matches.length} pessoa(s) do ficheiro ligadas a funcionários.`;

  const checklist = [
    { label: 'Ficheiro lido', ok: fileOk },
    { label: 'Pessoas ligadas a funcionários', ok: linkedOk && !hasDuplicates },
    { label: 'Sem nomes repetidos', ok: fileOk && !hasDuplicates },
    { label: 'Pronto para importar', ok: canImport },
  ];

  return (
    <div className="emp-page att-page">
      <div className="wrap">
        {/* Hero */}
        <section className="hero" aria-labelledby="imp-title">
          <div className="hero-grid">
            <div className="hero-left">
              <p className="date">
                <svg className="ic" viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M9 11l3 3L22 4" />
                  <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" />
                </svg>
                {todayLabel}
              </p>
              <h1 id="imp-title">Importar ficheiro</h1>
              <p className="lead">
                Escolha o ficheiro do relógio de ponto (.xls ou .xlsx). Confirme o nome de cada
                pessoa e o salário que vem da ficha.
              </p>
              <div className="hero-actions">
                <button
                  type="button"
                  className="btn-primary"
                  onClick={confirm}
                  disabled={!canImport}
                  style={canImport ? undefined : { opacity: 0.55, cursor: 'default' }}
                >
                  <Check className="ic" />
                  Importar {parsed ? `${mappedCount} pessoa(s)` : 'ficheiro'}
                </button>
                <button type="button" className="btn-ghost" onClick={onClose}>
                  <ArrowLeft className="ic" />
                  Cancelar
                </button>
              </div>
            </div>

            <div className="queue progress" aria-label="Progresso da importação">
              <div className="queue-head">
                <span className="queue-title">Pessoas do ficheiro</span>
                <span className="live amber">
                  <i />
                  Em preparação
                </span>
              </div>
              <div className="queue-total">
                <b>{mappedCount}</b>
                <span>{matches.length > 0 ? `de ${matches.length} ligadas` : 'pessoas ligadas'}</span>
              </div>
              <div className="queue-bar" aria-hidden="true">
                <i style={{ width: `${progress}%` }} />
              </div>
              <div className="queue-foot">
                <span>{progressNote}</span>
              </div>
            </div>
          </div>
        </section>

        <div className="row-2 start sections-rise">
          {/* Formulário */}
          <div className="form-col">
            {/* Ficheiro */}
            <section className="card" aria-labelledby="imp-file-title">
              <div className="sec-head">
                <span className="sec-ico tint-brand" aria-hidden="true">
                  <FileSpreadsheet className="ic" />
                </span>
                <div>
                  <h2 className="sec-title" id="imp-file-title">
                    Ficheiro de assiduidade
                  </h2>
                  <p className="sec-sub">Formatos aceites: .xls e .xlsx</p>
                </div>
              </div>
              <div className="card-body">
                <div className="att-drop">
                  <span className="drop-ico" aria-hidden="true">
                    <FileSpreadsheet className="ic" />
                  </span>
                  <div className="drop-txt">
                    <strong>
                      {parsed
                        ? parsed.fileName
                        : reading
                          ? 'A ler o ficheiro…'
                          : 'Escolher ficheiro de assiduidade'}
                    </strong>
                    <span>
                      {parsed
                        ? `${parsed.dates.length} dia(s) · ${parsed.employees.length} pessoa(s) no ficheiro`
                        : 'Formatos aceites: .xls e .xlsx'}
                    </span>
                  </div>
                  <label className="file-btn">
                    <Upload className="ic" aria-hidden="true" />
                    Escolher ficheiro
                    <input
                      type="file"
                      accept=".xls,.xlsx"
                      className="sr-only"
                      onChange={(event) => {
                        void handleFile(event.target.files?.[0]);
                        event.target.value = '';
                      }}
                    />
                  </label>
                </div>

                {error && (
                  <p className="error-box" role="alert">
                    <AlertCircle className="ic" aria-hidden="true" />
                    {error}
                  </p>
                )}
              </div>
            </section>

            {/* Pessoas */}
            {parsed && (
              <section className="card" aria-labelledby="imp-match-title">
                <div className="sec-head">
                  <span className="sec-ico tint-info" aria-hidden="true">
                    <Users className="ic" />
                  </span>
                  <div>
                    <h2 className="sec-title" id="imp-match-title">
                      Ligar pessoas do ficheiro aos funcionários
                    </h2>
                    <p className="sec-sub">
                      {matches.length} pessoa(s) no ficheiro · {mappedCount} ligada(s)
                      {ignoredCount > 0 ? ` · ${ignoredCount} ignorada(s)` : ''}
                    </p>
                  </div>
                </div>
                <div className="card-body">
                  <div className="tbl-wrap" style={{ maxHeight: '46vh', overflow: 'auto', marginTop: 0 }}>
                    <table className="tbl" aria-label="Pessoas do ficheiro">
                      <thead>
                        <tr>
                          <th scope="col">Pessoa no ficheiro</th>
                          <th scope="col">ID</th>
                          <th scope="col">Dias</th>
                          <th scope="col">Estado</th>
                          <th scope="col">Funcionário no app</th>
                        </tr>
                      </thead>
                      <tbody>
                        {matches.map((match, index) => {
                          const employee = employees.find((item) => item.id === mapping[index]);
                          return (
                            <tr key={`${match.fileEmployee.id}-${index}`}>
                              <td>
                                <strong style={{ fontSize: 13, fontWeight: 700, color: 'var(--ink)' }}>
                                  {match.fileEmployee.name}
                                </strong>
                              </td>
                              <td className="date-cell">{match.fileEmployee.id}</td>
                              <td className="date-cell">{Object.keys(match.fileEmployee.days).length}</td>
                              <td>
                                {match.status === 'matched' && !hasDuplicates ? (
                                  <span className="pill ok">
                                    <i /> Igual ao app
                                  </span>
                                ) : match.status === 'ambiguous' ? (
                                  <span className="pill warn">
                                    <i /> Nome repetido
                                  </span>
                                ) : match.status === 'unmatched' ? (
                                  <span className="pill bad">
                                    <i /> Sem correspondência
                                  </span>
                                ) : (
                                  <span className="pill warn">
                                    <i /> Escolher
                                  </span>
                                )}
                                {employee && employee.salary <= 0 && (
                                  <span className="notes" style={{ color: 'var(--rose-ink)' }}>
                                    Sem salário na ficha
                                  </span>
                                )}
                              </td>
                              <td>
                                <select
                                  className="select"
                                  value={mapping[index] ?? ''}
                                  onChange={(event) =>
                                    setMapping((prev) => ({ ...prev, [index]: event.target.value }))
                                  }
                                  aria-label={`Funcionário para ${match.fileEmployee.name}`}
                                >
                                  <option value="">Ignorar esta pessoa</option>
                                  {employeeOptions.map((option) => (
                                    <option key={option.value} value={option.value}>
                                      {option.label}
                                    </option>
                                  ))}
                                </select>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                  <p className="imp-note">
                    O salário e a escala de cada pessoa vêm da ficha do funcionário. Dias sem
                    marcação ficam como falta. Pode justificar cada falta depois de importar.
                  </p>
                </div>
              </section>
            )}
          </div>

          {/* Coluna lateral */}
          <aside className="side-col">
            <section className="card" aria-labelledby="imp-res-title">
              <div className="card-head">
                <div>
                  <h2 className="card-title" id="imp-res-title">
                    Resumo da importação
                  </h2>
                  <p className="card-sub">O que vai entrar na frequência</p>
                </div>
              </div>
              <div className="card-body">
                <div className="side-id">
                  <span className="role-ico lg tint-brand" aria-hidden="true">
                    <FileSpreadsheet className="ic" />
                  </span>
                  <div className="min-w-0">
                    <p className="side-name">{parsed ? parsed.fileName : 'Sem ficheiro'}</p>
                    <p className="side-meta">
                      {parsed ? `${parsed.dates.length} dia(s) no período` : 'Escolha um ficheiro'}
                    </p>
                    <div className="side-chips">
                      <span className={`chip ${canImport ? 'mint' : 'neutral'}`}>
                        {canImport ? 'Pronto' : 'Em preparação'}
                      </span>
                      {parsed && <span className="chip neutral">{matches.length} pessoa(s)</span>}
                    </div>
                  </div>
                </div>

                <div className="money-rows">
                  <div className="mrow">
                    <span>Ficheiro</span>
                    <b>{parsed ? 'Lido' : '—'}</b>
                  </div>
                  <div className="mrow">
                    <span>Dias</span>
                    <b>{parsed ? parsed.dates.length : '—'}</b>
                  </div>
                  <div className="mrow">
                    <span>Pessoas ligadas</span>
                    <b>{parsed ? mappedCount : '—'}</b>
                  </div>
                  <div className="mrow">
                    <span>Ignoradas</span>
                    <b>{parsed ? ignoredCount : '—'}</b>
                  </div>
                  <div className="mrow total">
                    <span>Para importar</span>
                    <b className="num">
                      {parsed ? mappedCount : 0} <small>pessoa(s)</small>
                    </b>
                  </div>
                </div>

                <div className="checklist">
                  {checklist.map((item) => (
                    <div key={item.label} className={`chk${item.ok ? '' : ' todo'}`}>
                      <span className="ok">
                        {item.ok ? <Check className="ic" /> : <AlertCircle className="ic" />}
                      </span>
                      {item.label}
                    </div>
                  ))}
                </div>

                <div className="side-acts">
                  <button
                    type="button"
                    className="btn-solid"
                    onClick={confirm}
                    disabled={!canImport}
                    style={canImport ? undefined : { opacity: 0.55, cursor: 'default' }}
                  >
                    <Check className="ic" />
                    Importar {parsed ? `${mappedCount} pessoa(s)` : 'ficheiro'}
                  </button>
                  <button type="button" className="btn-line full" onClick={onClose}>
                    Cancelar
                  </button>
                </div>
                <p className="side-note">
                  O salário de cada pessoa vem da ficha do funcionário.
                </p>
              </div>
            </section>

            <div className="decision-note">
              <span className="dn-ico" aria-hidden="true">
                <Users className="ic" />
              </span>
              <div>
                <strong>Ligar aos funcionários certos</strong>
                <p>
                  Cada nome do ficheiro tem de ficar ligado a um funcionário do app. Quem não
                  estiver ligado fica ignorado na importação. Pode ajustar depois na frequência.
                </p>
              </div>
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
}
