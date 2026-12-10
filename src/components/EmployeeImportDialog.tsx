import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Loader2,
  Upload,
} from 'lucide-react';
import { toast } from 'sonner';
import { isDesktop } from '../lib/db/client';
import { useHr } from '../store/hr';
import type { ImportEmployeesResult } from '../store/hr';
import { formatMoney } from '../lib/money';
import { cn } from '../lib/utils';
import {
  IMPORT_FIELDS,
  analyzeColumns,
  buildImportPreview,
  buildImportTemplate,
  buildRejectedRowsCsv,
  missingRequiredFields,
  type ColumnAnalysis,
  type ColumnMatch,
  type ImportField,
  type ImportFieldKey,
  type ImportMapping,
  type ImportPreview,
  type ParsedSheet,
} from '../lib/employees/importRows';
import { isImportFileError, readImportFile } from '../lib/employees/importFile';
import { DsBadge, DsButton, DsDialog, DsSelect } from './ds';

type Step = 'upload' | 'mapping' | 'preview' | 'done';

const PREVIEW_LIMIT = 100;

interface EmployeeImportDialogProps {
  open: boolean;
  onClose: () => void;
}

const FIELD_OPTIONS = [
  { value: 'ignore', label: 'Ignorar coluna' },
  ...IMPORT_FIELDS.map((field) => ({
    value: field.key,
    label: field.required ? `${field.label} *` : field.label,
  })),
];

const downloadTextFile = (content: string, fileName: string) => {
  const blob = new Blob([content], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
};

const downloadTemplate = () =>
  downloadTextFile(buildImportTemplate(), 'kima-modelo-importacao-funcionarios.csv');

const fieldLabel = (key: ImportFieldKey) =>
  IMPORT_FIELDS.find((field) => field.key === key)?.label ?? key;

/** Converte a resposta do IPC em bytes, seja array, ArrayBuffer ou vista. */
const toBinary = (value: number[] | ArrayBuffer | Uint8Array): Uint8Array<ArrayBuffer> => {
  if (Array.isArray(value)) return new Uint8Array(value);
  if (value instanceof ArrayBuffer) return new Uint8Array(value);
  if (ArrayBuffer.isView(value)) return new Uint8Array(value);
  // Resposta inesperada (ex.: base64): deixa cair para o input HTML.
  throw new Error('Resposta inesperada ao ler o ficheiro.');
};

export function EmployeeImportDialog({ open, onClose }: EmployeeImportDialogProps) {
  const { employees, departments, roles, importEmployees } = useHr();
  const inputRef = useRef<HTMLInputElement>(null);

  const [step, setStep] = useState<Step>('upload');
  const [fileName, setFileName] = useState('');
  const [sheet, setSheet] = useState<ParsedSheet | null>(null);
  const [mapping, setMapping] = useState<ImportMapping>({});
  const [analysis, setAnalysis] = useState<ColumnAnalysis | null>(null);
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [result, setResult] = useState<ImportEmployeesResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    if (!open) return;
    setStep('upload');
    setFileName('');
    setSheet(null);
    setMapping({});
    setAnalysis(null);
    setPreview(null);
    setResult(null);
    setLoading(false);
    setDragging(false);
  }, [open]);

  const usedFields = new Set(Object.values(mapping));
  const missing = missingRequiredFields(mapping);

  const handleFile = async (file: File | null | undefined) => {
    if (!file) return;
    setLoading(true);
    try {
      const parsed = await readImportFile(file);
      setSheet(parsed);
      setFileName(file.name);
      const result = analyzeColumns(parsed.headers, parsed.rows);
      setMapping(result.mapping);
      setAnalysis(result);
      setPreview(null);
      setStep('mapping');
    } catch (error) {
      toast(
        isImportFileError(error)
          ? error.message
          : 'Não foi possível ler o ficheiro selecionado.'
      );
    } finally {
      setLoading(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  /**
   * No desktop usamos o diálogo nativo: o `accept` do input HTML é traduzido
   * para MIME types pelo WebKitGTK e escondia os .xlsx. O filtro nativo é por
   * extensão, por isso mostra .xlsx e .csv de forma fiável.
   */
  const chooseFile = async () => {
    if (!isDesktop()) {
      inputRef.current?.click();
      return;
    }

    try {
      const [{ open }, { invoke }] = await Promise.all([
        import('@tauri-apps/plugin-dialog'),
        import('@tauri-apps/api/core'),
      ]);

      const selected = await open({
        multiple: false,
        directory: false,
        title: 'Importar funcionários',
        filters: [{ name: 'Folhas de cálculo', extensions: ['xlsx', 'csv'] }],
      });
      if (!selected || typeof selected !== 'string') return;

      const bytes = await invoke<number[] | ArrayBuffer | Uint8Array>('read_file', {
        path: selected,
      });
      const name = selected.split(/[\\/]/).pop() || 'folha.xlsx';
      await handleFile(new File([toBinary(bytes)], name));
    } catch {
      // Binário sem o comando de leitura ou diálogo indisponível: input HTML.
      inputRef.current?.click();
    }
  };

  /** Um campo só pode pertencer a uma coluna: ao escolher, liberta as outras. */
  const updateMapping = (column: number, value: string) => {
    const field = value as ImportField;
    setMapping((prev) => {
      const next: ImportMapping = { ...prev, [column]: field };
      if (field !== 'ignore') {
        for (const key of Object.keys(next)) {
          const index = Number(key);
          if (index !== column && next[index] === field) next[index] = 'ignore';
        }
      }
      return next;
    });

    setAnalysis((prev) =>
      prev
        ? { ...prev, suggestions: prev.suggestions.filter((item) => item.column !== column) }
        : prev
    );
  };

  const applySuggestion = (match: ColumnMatch) => updateMapping(match.column, match.field);

  const downloadRejected = () => {
    if (!preview || !sheet) return;
    downloadTextFile(
      buildRejectedRowsCsv(sheet.headers, preview.rows),
      'kima-importacao-pendentes.csv'
    );
  };

  // A pré-visualização nunca é bloqueada: se faltar uma coluna, as linhas
  // aparecem com o motivo e o utilizador decide o que fazer.
  const runPreview = () => {
    if (!sheet) return;

    const next = buildImportPreview({
      rows: sheet.rows,
      mapping,
      existingEmails: employees.map((employee) => employee.email),
      knownDepartments: departments.map((department) => department.name),
      knownRoles: roles.map((role) => role.name),
    });

    if (next.total === 0) {
      toast('A folha não tem linhas de dados para importar.');
      return;
    }

    setPreview(next);
    setStep('preview');
  };

  const handleImport = () => {
    if (!preview) return;
    const drafts = preview.rows
      .filter((row) => row.ready && row.draft)
      .map((row) => row.draft!);

    const next = importEmployees(drafts);
    if (!next.ok) {
      toast(next.error ?? 'Não foi possível importar os funcionários.');
      return;
    }

    setResult(next);
    setStep('done');
    toast(`${next.created} funcionário(s) importado(s) com sucesso.`);
  };

  const footer = (() => {
    if (step === 'upload') {
      return (
        <>
          <DsButton variant="secondary" size="md" onClick={onClose}>
            Cancelar
          </DsButton>
        </>
      );
    }

    if (step === 'mapping') {
      return (
        <>
          <DsButton variant="secondary" size="md" onClick={() => setStep('upload')}>
            <ArrowLeft className="h-4 w-4" />
            Voltar
          </DsButton>
          <DsButton variant="primary" size="md" onClick={runPreview}>
            Pré-visualizar {sheet ? `${sheet.rows.length} linha(s)` : ''}
          </DsButton>
        </>
      );
    }

    if (step === 'preview') {
      return (
        <>
          <DsButton variant="secondary" size="md" onClick={() => setStep('mapping')}>
            <ArrowLeft className="h-4 w-4" />
            Mapeamento
          </DsButton>
          <DsButton
            variant="primary"
            size="md"
            onClick={handleImport}
            disabled={!preview || preview.ready === 0}
          >
            Importar {preview?.ready ?? 0} funcionário(s)
          </DsButton>
        </>
      );
    }

    return (
      <DsButton variant="primary" size="md" onClick={onClose}>
        Concluir
      </DsButton>
    );
  })();

  return (
    <DsDialog
      open={open}
      title="Importar funcionários"
      description="Carregue uma folha de cálculo, confirme a associação das colunas e reveja os dados antes de importar."
      onClose={onClose}
      footer={footer}
      className="max-w-[980px]"
    >
      <div className="max-h-[68vh] overflow-y-auto pr-1">
        {step === 'upload' && (
          <div className="space-y-4">
            <div
              onDragOver={(event) => {
                event.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(event) => {
                event.preventDefault();
                setDragging(false);
                void handleFile(event.dataTransfer.files?.[0]);
              }}
              className={cn(
                'flex flex-col items-center justify-center gap-2 rounded-ds border-2 border-dashed px-6 py-12 text-center transition-colors',
                dragging ? 'border-ds-brand bg-ds-brand-soft' : 'border-ds-line-strong bg-ds-surface-muted'
              )}
            >
              <div className="grid h-12 w-12 place-items-center rounded-ds bg-ds-brand-soft text-ds-brand">
                {loading ? <Loader2 className="h-5 w-5 animate-spin" /> : <Upload className="h-5 w-5" />}
              </div>
              <p className="text-ds-heading text-ds-ink">Arraste o ficheiro para aqui</p>
              <p className="text-ds-label text-ds-muted">
                Aceita ficheiros .xlsx e .csv até 10 MB
              </p>
              <input
                ref={inputRef}
                type="file"
                accept=".xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel,text/csv"
                className="sr-only"
                onChange={(event) => void handleFile(event.target.files?.[0])}
              />
              <DsButton
                variant="secondary"
                size="md"
                className="mt-2"
                onClick={() => void chooseFile()}
                disabled={loading}
              >
                <FileSpreadsheet className="h-4 w-4" />
                Escolher ficheiro
              </DsButton>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 rounded-ds border border-ds-line bg-ds-surface px-4 py-3">
              <div>
                <p className="text-ds-label font-semibold text-ds-ink">Ainda não tem a folha?</p>
                <p className="text-ds-sm text-ds-muted">
                  Descarregue o modelo. Só o nome é obrigatório; as restantes colunas podem ficar
                  em branco.
                </p>
              </div>
              <DsButton variant="ghost" size="md" onClick={downloadTemplate}>
                <Download className="h-4 w-4" />
                Modelo CSV
              </DsButton>
            </div>
          </div>
        )}

        {step === 'mapping' && sheet && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-ds-sm text-ds-muted">
                <FileSpreadsheet className="h-4 w-4" />
                <span className="font-semibold text-ds-ink">{fileName}</span>
                <span>· {sheet.rows.length} linha(s) de dados</span>
              </div>
              <DsBadge tone={missing.length > 0 ? 'danger' : 'success'} dot>
                {missing.length > 0
                  ? `${missing.length} coluna(s) obrigatória(s) em falta`
                  : 'Colunas obrigatórias associadas'}
              </DsBadge>
            </div>

            <div className="overflow-hidden rounded-ds border border-ds-line">
              <table className="w-full text-left">
                <thead className="bg-ds-surface-muted text-ds-micro uppercase text-ds-muted">
                  <tr>
                    <th className="px-4 py-2.5 font-bold">Coluna na folha</th>
                    <th className="px-4 py-2.5 font-bold">Campo no Kima</th>
                    <th className="px-4 py-2.5 font-bold">Exemplo</th>
                  </tr>
                </thead>
                <tbody>
                  {sheet.headers.map((header, column) => {
                    const suggestion = analysis?.suggestions.find(
                      (item) => item.column === column
                    );
                    const applied = analysis?.applied.find(
                      (item) => item.column === column && mapping[column] === item.field
                    );

                    return (
                      <tr key={`${header}-${column}`} className="border-t border-ds-line-soft">
                        <td className="px-4 py-2 text-ds-label font-medium text-ds-ink">
                          {header || <span className="text-ds-subtle">Sem título</span>}
                        </td>
                        <td className="px-4 py-2">
                          <DsSelect
                            value={mapping[column] ?? 'ignore'}
                            onChange={(event) => updateMapping(column, event.target.value)}
                            aria-label={`Campo da coluna ${header || column + 1}`}
                            className="h-[34px] text-ds-sm"
                            options={FIELD_OPTIONS.filter(
                              (option) =>
                                option.value === 'ignore' ||
                                mapping[column] === option.value ||
                                !usedFields.has(option.value as ImportField)
                            )}
                          />
                          {applied && applied.source !== 'alias' && (
                            <p className="mt-1 text-ds-xs text-ds-muted">
                              Associação automática · {Math.round(applied.confidence * 100)}%
                            </p>
                          )}
                          {suggestion && (
                            <button
                              type="button"
                              onClick={() => applySuggestion(suggestion)}
                              className="mt-1 text-ds-xs font-semibold text-ds-brand-ink hover:underline"
                            >
                              Sugerir: {fieldLabel(suggestion.field)} ·{' '}
                              {Math.round(suggestion.confidence * 100)}%
                            </button>
                          )}
                        </td>
                        <td className="max-w-[220px] truncate px-4 py-2 text-ds-sm text-ds-muted">
                          {sheet.rows[0]?.values[column] || (
                            <span className="text-ds-subtle">—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {missing.length > 0 && (
              <p className="flex items-start gap-2 rounded-ds border border-ds-warning bg-ds-warning-soft px-3.5 py-2.5 text-ds-sm text-ds-warning-ink">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>
                  Associe uma coluna a cada campo obrigatório:{' '}
                  <strong>{missing.map((field) => field.label).join(', ')}</strong>.
                </span>
              </p>
            )}
          </div>
        )}

        {step === 'preview' && preview && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              <div className="rounded-ds border border-ds-line bg-ds-surface px-4 py-3">
                <p className="text-ds-micro font-bold uppercase text-ds-muted">Linhas</p>
                <p className="text-ds-title font-bold text-ds-ink tabular-nums">{preview.total}</p>
              </div>
              <div className="rounded-ds border border-ds-line bg-ds-surface px-4 py-3">
                <p className="text-ds-micro font-bold uppercase text-ds-success-ink">Prontas</p>
                <p className="text-ds-title font-bold text-ds-success-ink tabular-nums">{preview.ready}</p>
              </div>
              <div className="rounded-ds border border-ds-line bg-ds-surface px-4 py-3">
                <p className="text-ds-micro font-bold uppercase text-ds-danger-ink">Com erros</p>
                <p className="text-ds-title font-bold text-ds-danger-ink tabular-nums">
                  {preview.withErrors}
                </p>
              </div>
              <div className="rounded-ds border border-ds-line bg-ds-surface px-4 py-3">
                <p className="text-ds-micro font-bold uppercase text-ds-muted">Novos registos</p>
                <p className="text-ds-label font-semibold text-ds-ink">
                  {preview.newDepartments.length} dep. · {preview.newRoles.length} cargo(s)
                </p>
              </div>
            </div>

            {(preview.newDepartments.length > 0 || preview.newRoles.length > 0) && (
              <p className="flex items-start gap-2 rounded-ds border border-ds-info bg-ds-info-soft px-3.5 py-2.5 text-ds-sm text-ds-info-ink">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                <span>
                  Serão criados automaticamente:{' '}
                  {[...preview.newDepartments, ...preview.newRoles].join(', ')}.
                </span>
              </p>
            )}

            <div className="overflow-x-auto rounded-ds border border-ds-line">
              <table className="w-full text-left">
                <thead className="bg-ds-surface-muted text-ds-micro uppercase text-ds-muted">
                  <tr>
                    <th className="px-3 py-2.5 font-bold">Linha</th>
                    <th className="px-3 py-2.5 font-bold">Nome</th>
                    <th className="px-3 py-2.5 font-bold">E-mail</th>
                    <th className="px-3 py-2.5 font-bold">Departamento</th>
                    <th className="px-3 py-2.5 font-bold">Cargo</th>
                    <th className="px-3 py-2.5 text-right font-bold">Salário</th>
                    <th className="px-3 py-2.5 font-bold">Admissão</th>
                    <th className="px-3 py-2.5 font-bold">Estado</th>
                  </tr>
                </thead>
                <tbody>
                  {preview.rows.slice(0, PREVIEW_LIMIT).map((row) => (
                    <tr key={row.line} className="border-t border-ds-line-soft align-top">
                      <td className="px-3 py-2 text-ds-sm text-ds-muted tabular-nums">{row.line}</td>
                      <td className="px-3 py-2 text-ds-label font-medium text-ds-ink">
                        {row.name || <span className="text-ds-subtle">—</span>}
                      </td>
                      <td className="px-3 py-2 text-ds-sm text-ds-body">{row.email || '—'}</td>
                      <td className="px-3 py-2 text-ds-sm text-ds-body">{row.department || '—'}</td>
                      <td className="px-3 py-2 text-ds-sm text-ds-body">{row.role || '—'}</td>
                      <td className="px-3 py-2 text-right text-ds-sm text-ds-body tabular-nums">
                        {row.salary === null || row.salary === 0 ? (
                          <span className="text-ds-subtle">
                            {row.ready ? 'Por completar' : '—'}
                          </span>
                        ) : (
                          formatMoney(row.salary)
                        )}
                      </td>
                      <td className="px-3 py-2 text-ds-sm text-ds-body tabular-nums">
                        {row.joinDate || '—'}
                      </td>
                      <td className="min-w-[220px] px-3 py-2">
                        {row.ready ? (
                          <div className="flex flex-col gap-1">
                            <DsBadge tone="success" dot>
                              Pronta
                            </DsBadge>
                            {row.warnings.map((warning) => (
                              <span key={warning} className="text-ds-xs text-ds-warning-ink">
                                {warning}
                              </span>
                            ))}
                          </div>
                        ) : (
                          <div className="flex flex-col gap-1">
                            <DsBadge tone="danger" dot>
                              Não será importada
                            </DsBadge>
                            {row.errors.map((error) => (
                              <span key={error} className="text-ds-xs text-ds-danger-ink">
                                {error}
                              </span>
                            ))}
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {preview.rows.length > PREVIEW_LIMIT && (
              <p className="text-ds-sm text-ds-muted">
                A mostrar as primeiras {PREVIEW_LIMIT} de {preview.rows.length} linhas. Todas as
                linhas válidas serão importadas.
              </p>
            )}

            {preview.withoutSalary > 0 && (
              <p className="flex items-start gap-2 rounded-ds border border-ds-warning bg-ds-warning-soft px-3.5 py-2.5 text-ds-sm text-ds-warning-ink">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>
                  {preview.withoutSalary} linha(s) sem salário base: entram com 0 e ficam
                  marcadas por completar na ficha do colaborador.
                </span>
              </p>
            )}

            {preview.withErrors > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-ds border border-ds-line bg-ds-surface px-4 py-3">
                <p className="text-ds-sm text-ds-muted">
                  As linhas com erro ficam de fora. Descarregue-as, corrija no Excel e importe só
                  esse ficheiro.
                </p>
                <DsButton variant="ghost" size="sm" onClick={downloadRejected}>
                  <Download className="h-4 w-4" />
                  Descarregar {preview.withErrors} linha(s) com erro
                </DsButton>
              </div>
            )}
          </div>
        )}

        {step === 'done' && result && (
          <div className="flex flex-col items-center gap-3 px-4 py-8 text-center">
            <div className="grid h-14 w-14 place-items-center rounded-full bg-ds-success-soft text-ds-success-ink">
              <CheckCircle2 className="h-6 w-6" />
            </div>
            <h3 className="text-ds-title text-ds-ink">
              {result.created} funcionário(s) importado(s)
            </h3>
            <p className="max-w-[520px] text-ds-label text-ds-muted">
              Cada colaborador recebeu um número RH e um lançamento de folha em rascunho para o
              período atual. Pode completar os restantes dados na ficha individual.
            </p>
            {result.skipped > 0 && (
              <p className="text-ds-sm text-ds-warning-ink">
                {result.skipped} linha(s) ignorada(s) por e-mail duplicado.
              </p>
            )}
            {(result.createdDepartments.length > 0 || result.createdRoles.length > 0) && (
              <p className="text-ds-sm text-ds-muted">
                Criados: {[...result.createdDepartments, ...result.createdRoles].join(', ')}.
              </p>
            )}
          </div>
        )}
      </div>
    </DsDialog>
  );
}
