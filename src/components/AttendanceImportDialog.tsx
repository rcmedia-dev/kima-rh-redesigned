import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { FileSpreadsheet, Upload } from 'lucide-react';
import { useHr } from '../store/hr';
import { parsePunchFile } from '../lib/attendance/parsePunchFile';
import { matchPunchEmployees } from '../lib/attendance/matchEmployees';
import type { PunchFile, PunchMatch } from '../lib/attendance/types';
import { formatKz } from '../lib/attendance/format';
import { DsBadge, DsButton, DsDialog, DsSelect } from './ds';

interface AttendanceImportDialogProps {
  open: boolean;
  onClose: () => void;
}

const emptyState = {
  parsed: null as PunchFile | null,
  matches: [] as PunchMatch[],
  mapping: {} as Record<number, string>,
};

export default function AttendanceImportDialog({ open, onClose }: AttendanceImportDialogProps) {
  const { employees, importPunchFile } = useHr();
  const [parsed, setParsed] = useState<PunchFile | null>(emptyState.parsed);
  const [matches, setMatches] = useState<PunchMatch[]>(emptyState.matches);
  const [mapping, setMapping] = useState<Record<number, string>>(emptyState.mapping);
  const [error, setError] = useState('');
  const [reading, setReading] = useState(false);

  const reset = () => {
    setParsed(null);
    setMatches([]);
    setMapping({});
    setError('');
  };

  const close = () => {
    reset();
    onClose();
  };

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    reset();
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
        (matches.length > mappedCount
          ? ` ${matches.length - mappedCount} pessoa(s) do ficheiro ficaram ignoradas.`
          : '')
    );
    close();
  };

  return (
    <DsDialog
      open={open}
      onClose={close}
      title="Importar assiduidade"
      description="Escolha o ficheiro do relógio de ponto (.xls ou .xlsx). Confirme o nome de cada pessoa e o salário que vem da ficha."
      className="max-w-[1020px]"
      footer={
        <>
          <DsButton variant="secondary" size="md" onClick={close}>
            Cancelar
          </DsButton>
          <DsButton
            variant="primary"
            size="md"
            onClick={confirm}
            disabled={!parsed || mappedCount === 0 || hasDuplicates}
          >
            <Upload className="h-4 w-4" />
            Importar {parsed ? `${mappedCount} pessoa(s)` : 'ficheiro'}
          </DsButton>
        </>
      }
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-3 rounded-ds-sm border border-dashed border-ds-line-strong px-4 py-3">
          <div className="grid h-10 w-10 place-items-center rounded-ds bg-ds-brand-soft text-ds-brand">
            <FileSpreadsheet className="h-5 w-5" />
          </div>
          <div className="min-w-[200px] flex-1">
            <p className="text-ds-label font-semibold text-ds-ink">
              {parsed ? parsed.fileName : reading ? 'A ler o ficheiro…' : 'Escolher ficheiro de assiduidade'}
            </p>
            <p className="text-ds-xs text-ds-muted">
              {parsed
                ? `${parsed.dates.length} dia(s) · ${parsed.employees.length} pessoa(s) no ficheiro`
                : 'Formatos aceites: .xls e .xlsx'}
            </p>
          </div>
          <label className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-ds-sm border border-ds-line-strong bg-ds-surface px-3 text-[12.5px] font-semibold text-ds-body hover:bg-ds-surface-muted">
            <Upload className="h-4 w-4" />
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
          <p className="rounded-ds-sm border border-ds-danger/40 bg-ds-danger-soft px-3.5 py-2.5 text-ds-sm text-ds-danger-ink">
            {error}
          </p>
        )}

        {parsed && (
          <>
            <div className="overflow-auto rounded-ds-sm border border-ds-line-soft" style={{ maxHeight: '46vh' }}>
              <table className="w-full text-left">
                <thead className="sticky top-0 bg-ds-surface-muted text-ds-micro uppercase text-ds-muted">
                  <tr>
                    <th className="whitespace-nowrap px-3 py-2.5 font-bold">Pessoa no ficheiro</th>
                    <th className="whitespace-nowrap px-3 py-2.5 font-bold">ID</th>
                    <th className="whitespace-nowrap px-3 py-2.5 font-bold">Dias</th>
                    <th className="whitespace-nowrap px-3 py-2.5 font-bold">Estado</th>
                    <th className="whitespace-nowrap px-3 py-2.5 font-bold">Funcionário no app</th>
                  </tr>
                </thead>
                <tbody>
                  {matches.map((match, index) => {
                    const employee = employees.find((item) => item.id === mapping[index]);
                    return (
                      <tr key={`${match.fileEmployee.id}-${index}`} className="border-t border-ds-line-soft">
                        <td className="px-3 py-2">
                          <p className="text-ds-sm font-semibold text-ds-ink">{match.fileEmployee.name}</p>
                        </td>
                        <td className="whitespace-nowrap px-3 py-2 text-ds-xs text-ds-muted tabular-nums">
                          {match.fileEmployee.id}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2 text-ds-xs text-ds-muted tabular-nums">
                          {Object.keys(match.fileEmployee.days).length}
                        </td>
                        <td className="px-3 py-2">
                          {match.status === 'matched' && !hasDuplicates ? (
                            <DsBadge tone="success" dot>
                              Igual ao app
                            </DsBadge>
                          ) : match.status === 'ambiguous' ? (
                            <DsBadge tone="warning" dot>
                              Nome repetido
                            </DsBadge>
                          ) : match.status === 'unmatched' ? (
                            <DsBadge tone="danger" dot>
                              Sem correspondência
                            </DsBadge>
                          ) : (
                            <DsBadge tone="warning" dot>
                              Escolher
                            </DsBadge>
                          )}
                          {employee && employee.salary <= 0 && (
                            <span className="mt-1 block text-ds-xs text-ds-danger-ink">
                              Sem salário na ficha
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-2">
                          <DsSelect
                            value={mapping[index] ?? ''}
                            onChange={(event) =>
                              setMapping((prev) => ({ ...prev, [index]: event.target.value }))
                            }
                            placeholder="Ignorar esta pessoa"
                            options={employeeOptions}
                            className="h-[34px] min-w-[260px] text-ds-sm"
                            aria-label={`Funcionário para ${match.fileEmployee.name}`}
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <p className="text-ds-xs text-ds-muted">
              O salário e a escala de cada pessoa vêm da ficha do funcionário. Dias sem marcação
              ficam como falta. Pode justificar cada falta depois de importar.
            </p>
          </>
        )}
      </div>
    </DsDialog>
  );
}
