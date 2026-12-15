import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardList,
  Download,
  FileSpreadsheet,
  Loader2,
  Pencil,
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
  missingRequiredFields,
  type ColumnAnalysis,
  type ColumnMatch,
  type ImportDuplicateMode,
  type ImportField,
  type ImportFieldKey,
  type ImportMapping,
  type ImportPreview,
  type ImportSourceRow,
  type ParsedSheet,
} from '../lib/employees/importRows';
import { isImportFileError, parseImportText, readImportFile } from '../lib/employees/importFile';
import {
  forgetSavedMapping,
  loadSavedMapping,
  saveMapping,
} from '../lib/employees/importMappingMemory';
import { downloadImportTemplate, downloadRejectedRowsExcel } from '../lib/employees/importTemplate';
import { DsBadge, DsButton, DsDialog, DsField, DsInput, DsSegmented, DsSelect, DsSwitch, DsTextarea } from './ds';

type Step = 'upload' | 'mapping' | 'preview' | 'done';
type PreviewFilter = 'todas' | 'erros' | 'prontas';

const PREVIEW_LIMIT = 100;

interface EmployeeImportDialogProps {
  open: boolean;
  onClose: () => void;
}

const FIELD_OPTIONS = [
  { value: 'ignore', label: 'Ignorar coluna' },
  ...IMPORT_FIELDS.filter((field) => field.group === 'tabela').map((field) => ({
    value: field.key,
    label: `${field.required ? `${field.label} *` : field.label} · Tabela`,
  })),
  ...IMPORT_FIELDS.filter((field) => field.group === 'ficha').map((field) => ({
    value: field.key,
    label: `${field.required ? `${field.label} *` : field.label} · Ficha`,
  })),
];

// Só para o modelo CSV (a via principal, em Excel, usa `saveBlob`, que no
// desktop abre o diálogo nativo de guardar).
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

const downloadCsvTemplate = () =>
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

/** Aplica as correções feitas na pré-visualização às linhas originais. */
const applyEdits = (
  rows: ImportSourceRow[],
  edits: Record<number, string[]>
): ImportSourceRow[] =>
  rows.map((row) => {
    const edit = edits[row.line];
    if (!edit) return row;
    const length = Math.max(edit.length, row.values.length);
    const values = Array.from({ length }, (_, index) => edit[index] ?? row.values[index] ?? '');
    return { ...row, values };
  });

export function EmployeeImportDialog({ open, onClose }: EmployeeImportDialogProps) {
  const { employees, departments, roles, importEmployees, updateEmployeesFromImport } = useHr();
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
  const [templateBusy, setTemplateBusy] = useState(false);
  const [pasteOpen, setPasteOpen] = useState(false);
  const [pasteText, setPasteText] = useState('');
  const [remembered, setRemembered] = useState(false);
  const [duplicateMode, setDuplicateMode] = useState<ImportDuplicateMode>('skip');
  const [edits, setEdits] = useState<Record<number, string[]>>({});
  const [editingLine, setEditingLine] = useState<number | null>(null);
  const [editDraft, setEditDraft] = useState<string[]>([]);
  const [rejectedBusy, setRejectedBusy] = useState(false);
  const [previewFilter, setPreviewFilter] = useState<PreviewFilter>('todas');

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
    setTemplateBusy(false);
    setPasteOpen(false);
    setPasteText('');
    setRemembered(false);
    setDuplicateMode('skip');
    setEdits({});
    setEditingLine(null);
    setEditDraft([]);
    setRejectedBusy(false);
    setPreviewFilter('todas');
  }, [open]);

  const usedFields = new Set(Object.values(mapping));
  const missing = missingRequiredFields(mapping);

  const mappedFields = useMemo(
    () =>
      Object.entries(mapping)
        .filter(([, field]) => field !== 'ignore')
        .map(([column, field]) => ({ column: Number(column), field: field as ImportFieldKey }))
        .sort((a, b) => a.column - b.column),
    [mapping]
  );

  const rowsWithEdits = useMemo(
    () => (sheet ? applyEdits(sheet.rows, edits) : []),
    [sheet, edits]
  );

  const computePreview = (
    rows: ImportSourceRow[],
    mappingValue: ImportMapping,
    mode: ImportDuplicateMode
  ) =>
    buildImportPreview({
      rows,
      mapping: mappingValue,
      existingEmails: employees.map((employee) => employee.email),
      knownDepartments: departments.map((department) => department.name),
      knownRoles: roles.map((role) => role.name),
      duplicateMode: mode,
    });

  // Resumo dos problemas mais frequentes, para o RH corrigir primeiro o que
  // mais se repete, em vez de ir linha a linha.
  const errorSummary = useMemo(() => {
    if (!preview) return [] as { message: string; count: number }[];
    const counts = new Map<string, number>();
    for (const row of preview.rows) {
      for (const message of row.errors) counts.set(message, (counts.get(message) ?? 0) + 1);
    }
    return [...counts.entries()]
      .map(([message, count]) => ({ message, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 5);
  }, [preview]);

  const visibleRows = useMemo(() => {
    if (!preview) return [];
    const filtered =
      previewFilter === 'erros'
        ? preview.rows.filter((row) => row.errors.length > 0)
        : previewFilter === 'prontas'
          ? preview.rows.filter((row) => row.ready)
          : preview.rows;
    return filtered.slice(0, PREVIEW_LIMIT);
  }, [preview, previewFilter]);

  const applySheet = (parsed: ParsedSheet, name: string) => {
    setSheet(parsed);
    setFileName(name);
    setEdits({});
    setEditingLine(null);

    const auto = analyzeColumns(parsed.headers, parsed.rows);
    const saved = loadSavedMapping(parsed.headers);
    const nextMapping = saved ?? auto.mapping;

    setMapping(nextMapping);
    setRemembered(Boolean(saved));
    setAnalysis(
      saved
        ? { mapping: nextMapping, applied: [], suggestions: [] }
        : auto
    );
    setPreview(null);
    setStep('mapping');
  };

  const handleFile = async (file: File | null | undefined) => {
    if (!file) return;
    setLoading(true);
    try {
      applySheet(await readImportFile(file), file.name);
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

  const handlePaste = () => {
    try {
      applySheet(parseImportText(pasteText), 'Células coladas do Excel');
      setPasteOpen(false);
      setPasteText('');
    } catch (error) {
      toast(
        isImportFileError(error) ? error.message : 'Não foi possível ler as células coladas.'
      );
    }
  };

  /**
   * No desktop usamos o diálogo nativo: o `accept` do input HTML é traduzido
   * para MIME types pelo WebKitGTK e escondia os .xlsx. O filtro nativo é por
   * extensão, por isso mostra .xlsx, .xls e .csv de forma fiável.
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
        filters: [{ name: 'Folhas de cálculo', extensions: ['xlsx', 'csv', 'xls'] }],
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

  const handleTemplate = async () => {
    setTemplateBusy(true);
    try {
      const saved = await downloadImportTemplate({
        departments: departments.map((department) => department.name),
        roles: roles.map((role) => role.name),
      });
      if (saved) toast('Modelo guardado. Preencha e volte a importar.');
    } catch {
      toast('Não foi possível gerar o modelo. Tente o modelo CSV.');
    } finally {
      setTemplateBusy(false);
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

  const forgetMapping = () => {
    if (!sheet) return;
    forgetSavedMapping(sheet.headers);
    setRemembered(false);
    toast('Mapeamento esquecido para esta estrutura de colunas.');
  };

  const downloadRejected = async () => {
    if (!preview || !sheet) return;
    setRejectedBusy(true);
    try {
      // Em Excel e pelo caminho que funciona no desktop: `saveBlob` abre o
      // diálogo nativo Tauri. A âncora `<a download>` com CSV não descarregava
      // na WebView desktop — era esse o bug.
      const saved = await downloadRejectedRowsExcel(sheet.headers, preview.rows);
      if (saved) {
        toast(
          `${preview.withErrors} linha(s) com erro guardadas. Corrija na coluna «O que corrigir» e volte a importar só essas linhas.`
        );
      }
    } catch {
      toast('Não foi possível guardar o ficheiro com as linhas com erro. Tente outra vez.');
    } finally {
      setRejectedBusy(false);
    }
  };

  // A pré-visualização nunca é bloqueada: se faltar uma coluna, as linhas
  // aparecem com o motivo e o utilizador decide o que fazer.
  const runPreview = () => {
    if (!sheet) return;

    const next = computePreview(rowsWithEdits, mapping, duplicateMode);

    if (next.total === 0) {
      toast('A folha não tem linhas de dados para importar.');
      return;
    }

    // Memoriza a associação coluna → campo para as próximas importações.
    saveMapping(sheet.headers, mapping);

    setPreview(next);
    setStep('preview');
  };

  const changeDuplicateMode = (mode: ImportDuplicateMode) => {
    setDuplicateMode(mode);
    if (preview) setPreview(computePreview(rowsWithEdits, mapping, mode));
  };

  const startEdit = (line: number) => {
    const row = rowsWithEdits.find((item) => item.line === line);
    setEditDraft([...(row?.values ?? [])]);
    setEditingLine(line);
  };

  const applyEdit = () => {
    if (editingLine === null || !sheet) return;

    const nextEdits = { ...edits, [editingLine]: editDraft };
    setEdits(nextEdits);
    setPreview(computePreview(applyEdits(sheet.rows, nextEdits), mapping, duplicateMode));
    setEditingLine(null);
    toast(`Linha ${editingLine} atualizada. Confirme o resultado na pré-visualização.`);
  };

  const handleImport = () => {
    if (!preview) return;

    const drafts = preview.rows
      .filter((row) => row.ready && !row.existing && row.draft)
      .map((row) => row.draft!);
    const updates = preview.rows
      .filter((row) => row.ready && row.existing && row.patch)
      .map((row) => ({ email: row.email, patch: row.patch! }));

    const created = drafts.length > 0 ? importEmployees(drafts) : null;
    const updated = updates.length > 0 ? updateEmployeesFromImport(updates) : null;

    if (!created && !updated) return;
    if ((created?.created ?? 0) + (updated?.updated ?? 0) === 0) {
      toast(
        created?.error ??
          updated?.error ??
          'Não foi possível importar os funcionários. Reveja a pré-visualização.'
      );
      return;
    }

    const combined: ImportEmployeesResult = {
      ok: true,
      created: created?.created ?? 0,
      updated: updated?.updated ?? 0,
      skipped: (created?.skipped ?? 0) + (updated?.skipped ?? 0),
      createdDepartments: created?.createdDepartments ?? [],
      createdRoles: created?.createdRoles ?? [],
    };

    setResult(combined);
    setStep('done');
    toast(
      [
        combined.created > 0 ? `${combined.created} criado(s)` : '',
        combined.updated > 0 ? `${combined.updated} atualizado(s)` : '',
      ]
        .filter(Boolean)
        .join(' · ') + ' com sucesso.'
    );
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
            Importar {preview?.ready ?? 0} registo(s)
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
      fullscreen
      title="Importar funcionários"
      description="Carregue uma folha de cálculo, confirme a associação das colunas e reveja os dados antes de importar. As linhas com erro aparecem na íntegra por baixo de cada registo: não precisa de fazer scroll lateral."
      onClose={onClose}
      footer={footer}
    >
      <div className="mx-auto w-full max-w-[1400px]">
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
                accept=".xlsx,.xls,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel,text/csv"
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
                  Descarregue o modelo em Excel, com instruções e a lista de valores aceites. Só o
                  nome é obrigatório.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <DsButton
                  variant="secondary"
                  size="md"
                  onClick={() => void handleTemplate()}
                  disabled={templateBusy}
                >
                  {templateBusy ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Download className="h-4 w-4" />
                  )}
                  Modelo Excel (.xlsx)
                </DsButton>
                <DsButton variant="ghost" size="md" onClick={downloadCsvTemplate}>
                  Modelo CSV
                </DsButton>
              </div>
            </div>

            <div className="rounded-ds border border-ds-line bg-ds-surface">
              <button
                type="button"
                onClick={() => setPasteOpen((value) => !value)}
                className="flex w-full items-center justify-between gap-2 px-4 py-3 text-left"
                aria-expanded={pasteOpen}
              >
                <span className="flex items-center gap-2 text-ds-label font-semibold text-ds-ink">
                  <ClipboardList className="h-4 w-4 text-ds-muted" />
                  Colar células do Excel
                </span>
                {pasteOpen ? (
                  <ChevronUp className="h-4 w-4 text-ds-muted" />
                ) : (
                  <ChevronDown className="h-4 w-4 text-ds-muted" />
                )}
              </button>
              {pasteOpen && (
                <div className="space-y-2 border-t border-ds-line-soft px-4 py-3">
                  <p className="text-ds-sm text-ds-muted">
                    Selecione no Excel as células (incluindo os cabeçalhos), copie com Ctrl+C e
                    cole aqui. Não precisa de guardar ficheiro.
                  </p>
                  <DsTextarea
                    value={pasteText}
                    onChange={(event) => setPasteText(event.target.value)}
                    rows={6}
                    placeholder={'Nome completo\tE-mail\tDepartamento\tCargo'}
                    aria-label="Células copiadas do Excel"
                  />
                  <div className="flex justify-end">
                    <DsButton
                      variant="primary"
                      size="sm"
                      onClick={handlePaste}
                      disabled={!pasteText.trim()}
                    >
                      Continuar
                    </DsButton>
                  </div>
                </div>
              )}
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
                {sheet.sheetName && <span>· aba «{sheet.sheetName}»</span>}
              </div>
              <DsBadge tone={missing.length > 0 ? 'danger' : 'success'} dot>
                {missing.length > 0
                  ? `${missing.length} coluna(s) obrigatória(s) em falta`
                  : 'Colunas obrigatórias associadas'}
              </DsBadge>
            </div>

            {remembered && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-ds border border-ds-info bg-ds-info-soft px-3.5 py-2.5">
                <p className="text-ds-sm text-ds-info-ink">
                  Reutilizámos o mapeamento desta estrutura de colunas de uma importação anterior.
                </p>
                <DsButton variant="ghost" size="sm" onClick={forgetMapping}>
                  Esquecer mapeamento
                </DsButton>
              </div>
            )}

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
                <p className="text-ds-micro font-bold uppercase text-ds-muted">Já existentes</p>
                <p className="text-ds-label font-semibold text-ds-ink">
                  {preview.updates + preview.skipped} linha(s)
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 rounded-ds border border-ds-line bg-ds-surface px-4 py-3">
              <div>
                <p className="text-ds-label font-semibold text-ds-ink">
                  Funcionários que já existem
                </p>
                <p className="text-ds-sm text-ds-muted">
                  {preview.skipped > 0 && duplicateMode === 'skip'
                    ? `${preview.skipped} linha(s) serão ignoradas por e-mail já registado.`
                    : preview.updates > 0
                      ? `${preview.updates} ficha(s) serão atualizadas com os dados desta folha.`
                      : 'Nenhuma linha corresponde a um funcionário existente.'}
                </p>
              </div>
              <DsSwitch
                checked={duplicateMode === 'update'}
                onChange={(checked) => changeDuplicateMode(checked ? 'update' : 'skip')}
                label={duplicateMode === 'update' ? 'Atualizar fichas' : 'Ignorar existentes'}
              />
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

            {preview.withErrors > 0 && (
              <div className="flex flex-wrap items-start gap-2 rounded-ds border border-ds-danger bg-ds-surface-muted px-4 py-3">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-ds-danger-ink" />
                <div className="min-w-0 flex-1">
                  <p className="text-ds-label font-semibold text-ds-ink">
                    O que precisa de correção ({preview.withErrors} linha(s))
                  </p>
                  <ul className="mt-1 space-y-0.5">
                    {errorSummary.map((item) => (
                      <li key={item.message} className="text-ds-sm text-ds-danger-ink">
                        • {item.message}{' '}
                        {item.count > 1 && (
                          <span className="text-ds-subtle">({item.count}×)</span>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3">
              <DsSegmented
                name="filtro-preview"
                value={previewFilter}
                onChange={(value) => setPreviewFilter(value as PreviewFilter)}
                ariaLabel="Mostrar linhas"
                options={[
                  { value: 'todas', label: `Todas (${preview.total})` },
                  { value: 'erros', label: `Com erro (${preview.withErrors})` },
                  { value: 'prontas', label: `Prontas (${preview.ready})` },
                ]}
              />
              <p className="text-ds-xs text-ds-muted">
                {visibleRows.length} de {preview.total} linha(s) mostradas
              </p>
            </div>

            <div className="overflow-hidden rounded-ds border border-ds-line">
              <table className="w-full table-fixed text-left">
                <colgroup>
                  <col style={{ width: '5%' }} />
                  <col style={{ width: '27%' }} />
                  <col style={{ width: '28%' }} />
                  <col style={{ width: '20%' }} />
                  <col style={{ width: '20%' }} />
                </colgroup>
                <thead className="bg-ds-surface-muted text-ds-micro uppercase text-ds-muted">
                  <tr>
                    <th className="px-3 py-2.5 font-bold">Linha</th>
                    <th className="px-3 py-2.5 font-bold">Pessoa</th>
                    <th className="px-3 py-2.5 font-bold">Função</th>
                    <th className="px-3 py-2.5 text-right font-bold">Salário · Admissão</th>
                    <th className="px-3 py-2.5 font-bold">Estado</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleRows.map((row) => (
                    <Fragment key={row.line}>
                      <tr
                        className={cn(
                          'border-t border-ds-line-soft align-top',
                          row.errors.length > 0 && 'bg-ds-danger-soft/40'
                        )}
                      >
                        <td className="px-3 py-2 text-ds-sm text-ds-muted tabular-nums">{row.line}</td>
                        <td className="min-w-0 px-3 py-2">
                          <p className="break-words text-ds-label font-medium text-ds-ink">
                            {row.name || <span className="text-ds-subtle">Sem nome</span>}
                          </p>
                          <p className="break-all text-ds-xs text-ds-muted">
                            {row.email || '—'}
                          </p>
                          {row.draft?.phone && (
                            <p className="text-ds-xs text-ds-muted">{row.draft.phone}</p>
                          )}
                        </td>
                        <td className="min-w-0 px-3 py-2 text-ds-sm text-ds-body">
                          <p className="break-words">{row.department || '—'}</p>
                          <p className="break-words text-ds-xs text-ds-muted">
                            {row.role || '—'}
                          </p>
                        </td>
                        <td className="px-3 py-2 text-right text-ds-sm text-ds-body">
                          <p className="tabular-nums">
                            {row.salary === null || row.salary === 0 ? (
                              <span className="text-ds-subtle">
                                {row.existing
                                  ? 'Mantém'
                                  : row.ready
                                    ? 'Por completar'
                                    : '—'}
                              </span>
                            ) : (
                              formatMoney(row.salary)
                            )}
                          </p>
                          <p className="text-ds-xs text-ds-muted tabular-nums">
                            {row.joinDate || '—'}
                          </p>
                        </td>
                        <td className="min-w-0 px-3 py-2">
                          {row.ready ? (
                            <div className="flex flex-col items-start gap-1">
                              <DsBadge tone={row.existing ? 'info' : 'success'} dot>
                                {row.existing ? 'Atualiza' : 'Pronta'}
                              </DsBadge>
                              {row.warnings.map((warning) => (
                                <span key={warning} className="text-ds-xs text-ds-warning-ink">
                                  {warning}
                                </span>
                              ))}
                            </div>
                          ) : row.errors.length === 0 ? (
                            <div className="flex flex-col items-start gap-1">
                              <DsBadge tone="neutral" dot>
                                Ignorada
                              </DsBadge>
                              {row.warnings.map((warning) => (
                                <span key={warning} className="text-ds-xs text-ds-muted">
                                  {warning}
                                </span>
                              ))}
                            </div>
                          ) : (
                            <div className="flex flex-col items-start gap-1">
                              <DsBadge tone="danger" dot>
                                Não será importada
                              </DsBadge>
                              <button
                                type="button"
                                onClick={() => startEdit(row.line)}
                                className="mt-0.5 inline-flex items-center gap-1 text-ds-xs font-semibold text-ds-brand-ink hover:underline"
                              >
                                <Pencil className="h-3 w-3" />
                                Corrigir nesta janela
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                      {row.errors.length > 0 && (
                        <tr className="bg-ds-danger-soft/40">
                          <td colSpan={5} className="border-t border-ds-line-soft px-3 py-2">
                            <div className="flex flex-wrap items-start gap-x-2 gap-y-1">
                              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-ds-danger-ink" />
                              <p className="min-w-0 flex-1 text-ds-sm leading-relaxed text-ds-danger-ink">
                                <strong>O que corrigir nesta linha:</strong>{' '}
                                {row.errors.join(' ')}
                              </p>
                            </div>
                          </td>
                        </tr>
                      )}
                      {editingLine === row.line && (
                        <tr className="border-t border-ds-line-soft bg-ds-surface-muted">
                          <td colSpan={5} className="px-3 py-3">
                            <p className="mb-2 text-ds-label font-semibold text-ds-ink">
                              Corrigir linha {row.line}
                            </p>
                            <div className="grid gap-3 md:grid-cols-2">
                              {mappedFields.map(({ column, field }) => (
                                <DsField key={column} label={fieldLabel(field)}>
                                  <DsInput
                                    value={editDraft[column] ?? ''}
                                    onChange={(event) =>
                                      setEditDraft((prev) => {
                                        const next = [...prev];
                                        const length = Math.max(
                                          next.length,
                                          Object.keys(mapping).length
                                        );
                                        while (next.length < length) next.push('');
                                        next[column] = event.target.value;
                                        return next;
                                      })
                                    }
                                    className="h-[34px] text-ds-sm"
                                  />
                                </DsField>
                              ))}
                            </div>
                            <div className="mt-3 flex justify-end gap-2">
                              <DsButton
                                variant="secondary"
                                size="sm"
                                onClick={() => setEditingLine(null)}
                              >
                                Cancelar
                              </DsButton>
                              <DsButton variant="primary" size="sm" onClick={applyEdit}>
                                Aplicar correção
                              </DsButton>
                            </div>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  ))}
                </tbody>
              </table>
            </div>

            {visibleRows.length === 0 && (
              <p className="rounded-ds border border-ds-line bg-ds-surface px-4 py-3 text-ds-sm text-ds-muted">
                Nenhuma linha neste filtro.
              </p>
            )}

            {preview.rows.length > PREVIEW_LIMIT && previewFilter === 'todas' && (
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
                <div>
                  <p className="text-ds-label font-semibold text-ds-ink">
                    Descarregar {preview.withErrors} linha(s) com erro (Excel .xlsx)
                  </p>
                  <p className="text-ds-sm text-ds-muted">
                    O ficheiro sai com a coluna «Linha» e «O que corrigir» no fim. Corrija no Excel
                    e volte a importar só esse ficheiro — ou use «Corrigir nesta janela» em cima.
                  </p>
                </div>
                <DsButton
                  variant="secondary"
                  size="md"
                  onClick={() => void downloadRejected()}
                  disabled={rejectedBusy}
                >
                  {rejectedBusy ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Download className="h-4 w-4" />
                  )}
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
              {result.created} criado(s)
              {result.updated > 0 ? ` · ${result.updated} atualizado(s)` : ''}
            </h3>
            <p className="max-w-[520px] text-ds-label text-ds-muted">
              Cada colaborador recebeu um número RH e um lançamento de folha em rascunho para o
              período atual. As atualizações mantiveram os restantes dados da ficha.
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
