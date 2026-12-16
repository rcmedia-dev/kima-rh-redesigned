import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  FileText,
  Loader2,
  ScanText,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import { toast } from 'sonner';
import { isDesktop } from '../lib/db/client';
import { extractBiFromFile, type OcrProgress } from '../lib/employees/ocr';
import type { BiExtractionResult } from '../lib/employees/ocrFields';
import { cn } from '../lib/utils';
import {
  DsBadge,
  DsButton,
  DsCard,
  DsCardBody,
  DsCardHeader,
  DsCardTitle,
  DsPageHeader,
} from './ds';

const MAX_BYTES = 10 * 1024 * 1024;
const ACCEPT_ATTR = '.pdf,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg';
const ACCEPTED_MIME = ['application/pdf', 'image/png', 'image/jpeg'];
const ACCEPTED_EXT = ['pdf', 'png', 'jpg', 'jpeg'];

const extensionOf = (name: string) => name.split('.').pop()?.toLowerCase() ?? '';

const mimeFromName = (name: string) => {
  const ext = extensionOf(name);
  if (ext === 'pdf') return 'application/pdf';
  if (ext === 'png') return 'image/png';
  if (ext === 'jpg' || ext === 'jpeg') return 'image/jpeg';
  return '';
};

const isAcceptedFile = (file: File) =>
  ACCEPTED_MIME.includes(file.type) || ACCEPTED_EXT.includes(extensionOf(file.name));

const formatBytes = (bytes: number) => {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};

/** Converte a resposta do IPC em bytes, seja array, ArrayBuffer ou vista. */
const toBinary = (value: number[] | ArrayBuffer | Uint8Array): Uint8Array<ArrayBuffer> => {
  if (Array.isArray(value)) return new Uint8Array(value);
  if (value instanceof ArrayBuffer) return new Uint8Array(value);
  if (ArrayBuffer.isView(value)) return new Uint8Array(value);
  throw new Error('Resposta inesperada ao ler o ficheiro.');
};

interface EmployeeOcrScreenProps {
  onBack: () => void;
  onManual: () => void;
  onExtracted: (result: BiExtractionResult) => void;
}

const STEPS = [
  {
    title: 'Carregar o BI',
    description: 'PDF, PNG ou JPG até 10 MB, frente e verso numa página ou imagem legível.',
  },
  {
    title: 'Extrair os dados',
    description: 'Nome, data de nascimento, NIF, número do documento, validade e morada.',
  },
  {
    title: 'Rever antes de guardar',
    description: 'Os campos extraídos abrem no formulário completo, sempre editáveis.',
  },
];

export function EmployeeOcrScreen({ onBack, onManual, onExtracted }: EmployeeOcrScreenProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [reading, setReading] = useState(false);
  const [extracting, setExtracting] = useState(false);
  const [stage, setStage] = useState<OcrProgress | null>(null);

  useEffect(() => {
    if (!file || !file.type.startsWith('image/')) {
      setPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(file);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const handleFile = (candidate: File | null | undefined) => {
    if (!candidate || extracting) return;
    if (!isAcceptedFile(candidate)) {
      toast('Formato não suportado. Carregue o BI em PDF, PNG ou JPG.');
      return;
    }
    if (candidate.size > MAX_BYTES) {
      toast('O ficheiro excede 10 MB. Carregue uma versão mais leve.');
      return;
    }
    setFile(candidate);
  };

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
        title: 'Selecionar Bilhete de Identidade',
        filters: [{ name: 'Documentos (PDF, PNG, JPG)', extensions: ['pdf', 'png', 'jpg', 'jpeg'] }],
      });
      if (!selected || typeof selected !== 'string') return;

      setReading(true);
      const bytes = await invoke<number[] | ArrayBuffer | Uint8Array>('read_file', {
        path: selected,
      });
      const name = selected.split(/[\\/]/).pop() || 'bilhete-identidade';
      handleFile(new File([toBinary(bytes)], name, { type: mimeFromName(name) }));
    } catch {
      // Binário sem o comando de leitura ou diálogo indisponível: input HTML.
      inputRef.current?.click();
    } finally {
      setReading(false);
    }
  };

  const handleExtract = async () => {
    if (!file || reading || extracting) return;
    setExtracting(true);
    setStage({ progress: 0, label: 'A preparar documento…' });
    try {
      const result = await extractBiFromFile(file, (progress) => setStage(progress));
      const meaningful = Object.entries(result.fields).filter(
        ([key, value]) => key !== 'documentType' && value !== undefined
      );
      if (meaningful.length === 0) {
        toast(
          'Não foi possível identificar dados no documento. Tente uma imagem mais nítida ou use o cadastro manual.'
        );
        return;
      }
      onExtracted(result);
    } catch (error) {
      toast(
        error instanceof Error
          ? error.message
          : 'Não foi possível ler o documento. Tente novamente.'
      );
    } finally {
      setExtracting(false);
    }
  };

  return (
    <div className="space-y-5">
      <DsPageHeader
        title="Ler Bilhete de Identidade"
        description="Carregue o BI em PDF, PNG ou JPG para extrair os dados automaticamente."
        actions={
          <DsButton variant="secondary" size="md" onClick={onBack}>
            <ArrowLeft className="h-4 w-4" />
            Voltar
          </DsButton>
        }
      />

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
        <DsCard>
          <DsCardBody className="space-y-4 pt-5">
            <input
              ref={inputRef}
              type="file"
              accept={ACCEPT_ATTR}
              className="sr-only"
              onChange={(event) => {
                const selected = event.target.files?.[0];
                event.target.value = '';
                handleFile(selected);
              }}
            />

            {!file ? (
              <div
                onDragOver={(event) => {
                  event.preventDefault();
                  setDragging(true);
                }}
                onDragLeave={() => setDragging(false)}
                onDrop={(event) => {
                  event.preventDefault();
                  setDragging(false);
                  handleFile(event.dataTransfer.files?.[0]);
                }}
                className={cn(
                  'flex flex-col items-center justify-center gap-2 rounded-ds border-2 border-dashed px-6 py-12 text-center transition-colors',
                  dragging
                    ? 'border-ds-brand bg-ds-brand-soft'
                    : 'border-ds-line-strong bg-ds-surface-muted'
                )}
              >
                <div className="grid h-12 w-12 place-items-center rounded-ds bg-ds-brand-soft text-ds-brand">
                  {reading ? (
                    <Loader2 className="h-5 w-5 animate-spin" />
                  ) : (
                    <ScanText className="h-5 w-5" />
                  )}
                </div>
                <p className="text-ds-heading text-ds-ink">
                  Arraste o Bilhete de Identidade para aqui
                </p>
                <p className="text-ds-label text-ds-muted">
                  PDF, PNG ou JPG até 10 MB
                </p>
                <DsButton
                  variant="secondary"
                  size="md"
                  className="mt-2"
                  onClick={() => void chooseFile()}
                  disabled={reading}
                >
                  <Upload className="h-4 w-4" />
                  Escolher ficheiro
                </DsButton>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="flex flex-wrap items-start gap-4 rounded-ds border border-ds-line bg-ds-surface-muted p-4">
                  {previewUrl ? (
                    <img
                      src={previewUrl}
                      alt={`Pré-visualização de ${file.name}`}
                      className="h-28 w-44 rounded-ds-sm border border-ds-line bg-ds-surface object-contain"
                    />
                  ) : (
                    <div className="grid h-28 w-44 place-items-center rounded-ds-sm border border-ds-line bg-ds-surface text-ds-muted">
                      <FileText className="h-8 w-8" />
                    </div>
                  )}

                  <div className="min-w-0 flex-1">
                    <p className="break-all text-ds-label font-semibold text-ds-ink">
                      {file.name}
                    </p>
                    <p className="mt-0.5 text-ds-xs text-ds-muted">
                      {formatBytes(file.size)} ·{' '}
                      {file.type === 'application/pdf' ? 'PDF' : 'Imagem'}
                    </p>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <DsButton
                        variant="secondary"
                        size="sm"
                        onClick={() => void chooseFile()}
                        disabled={reading || extracting}
                      >
                        {reading ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Upload className="h-3.5 w-3.5" />
                        )}
                        Trocar ficheiro
                      </DsButton>
                      <DsButton
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          setFile(null);
                          setStage(null);
                        }}
                        disabled={extracting}
                        className="text-ds-danger-ink hover:bg-ds-danger-soft"
                      >
                        Remover
                      </DsButton>
                    </div>
                  </div>
                </div>

                <div className="flex items-start gap-2.5 rounded-ds-sm bg-ds-brand-soft px-3.5 py-3 text-ds-sm text-ds-brand-ink">
                  <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" />
                  <div>
                    <p className="font-semibold">Processamento local e privado</p>
                    <p className="mt-0.5">
                      O OCR corre neste dispositivo; o documento não é enviado para a internet.
                      Os campos extraídos são revistos por si no formulário antes de guardar.
                    </p>
                  </div>
                </div>

                {extracting && stage && (
                  <div className="space-y-1.5" role="status" aria-live="polite">
                    <div className="flex items-center justify-between gap-3 text-ds-xs text-ds-muted">
                      <span>{stage.label}</span>
                      <span className="tabular-nums">{Math.round(stage.progress * 100)}%</span>
                    </div>
                    <div className="h-2 overflow-hidden rounded-full bg-ds-surface-muted">
                      <div
                        className="h-full rounded-full bg-ds-brand transition-[width] duration-300"
                        style={{ width: `${Math.max(2, Math.round(stage.progress * 100))}%` }}
                      />
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-end gap-2">
                  <DsButton
                    variant="secondary"
                    size="md"
                    onClick={onManual}
                    disabled={extracting}
                  >
                    Continuar no cadastro manual
                  </DsButton>
                  <DsButton
                    variant="primary"
                    size="md"
                    onClick={() => void handleExtract()}
                    disabled={extracting || reading}
                  >
                    {extracting ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <ScanText className="h-4 w-4" />
                    )}
                    {extracting ? 'A extrair dados…' : 'Extrair dados'}
                  </DsButton>
                </div>
              </div>
            )}
          </DsCardBody>
        </DsCard>

        <DsCard>
          <DsCardHeader className="border-b border-ds-line-soft">
            <div>
              <DsCardTitle>Como vai funcionar</DsCardTitle>
            </div>
            <DsBadge tone="brand">OCR</DsBadge>
          </DsCardHeader>
          <DsCardBody className="pt-4">
            <ol className="space-y-3.5">
              {STEPS.map((step, index) => (
                <li key={step.title} className="flex gap-3">
                  <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-ds-brand-soft text-ds-xs font-bold text-ds-brand-ink">
                    {index + 1}
                  </span>
                  <div className="min-w-0">
                    <p className="text-ds-label font-semibold text-ds-ink">{step.title}</p>
                    <p className="mt-0.5 text-ds-xs text-ds-muted">{step.description}</p>
                  </div>
                </li>
              ))}
            </ol>
            <div className="mt-4 border-t border-ds-line-soft pt-3">
              <p className="text-ds-xs text-ds-subtle">
                Formatos suportados: PDF, PNG e JPG. O ficheiro fica apenas nesta máquina.
              </p>
            </div>
          </DsCardBody>
        </DsCard>
      </div>
    </div>
  );
}
