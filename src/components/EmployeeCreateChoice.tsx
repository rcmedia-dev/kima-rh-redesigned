import { ArrowLeft, ArrowRight, Pencil, ScanText } from 'lucide-react';
import { DsBadge, DsButton, DsPageHeader } from './ds';

interface EmployeeCreateChoiceProps {
  onManual: () => void;
  onOcr: () => void;
  onBack: () => void;
}

const OPTION_CLASS =
  'group flex h-full w-full flex-col items-start gap-3 rounded-ds border border-ds-line bg-ds-surface p-5 text-left transition-colors hover:border-ds-brand-tint hover:bg-ds-brand-soft/40 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ds-ring';

export function EmployeeCreateChoice({ onManual, onOcr, onBack }: EmployeeCreateChoiceProps) {
  return (
    <div className="space-y-5">
      <DsPageHeader
        title="Novo funcionário"
        description="Escolha como quer adicionar o colaborador ao quadro."
        actions={
          <DsButton variant="secondary" size="md" onClick={onBack}>
            <ArrowLeft className="h-4 w-4" />
            Voltar
          </DsButton>
        }
      />

      <div className="grid gap-4 md:grid-cols-2">
        <button type="button" onClick={onManual} className={OPTION_CLASS}>
          <span className="grid h-11 w-11 place-items-center rounded-ds bg-ds-brand-soft text-ds-brand transition-colors group-hover:bg-ds-surface">
            <Pencil className="h-5 w-5" />
          </span>
          <span className="text-ds-heading text-ds-ink">Cadastro manual</span>
          <span className="text-ds-sm text-ds-muted">
            Preencher todos os dados do colaborador no formulário completo.
          </span>
          <span className="mt-auto inline-flex items-center gap-1.5 pt-2 text-ds-label font-semibold text-ds-brand-ink">
            Começar cadastro
            <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
          </span>
        </button>

        <button type="button" onClick={onOcr} className={OPTION_CLASS}>
          <span className="flex w-full items-start justify-between gap-3">
            <span className="grid h-11 w-11 place-items-center rounded-ds bg-ds-brand-soft text-ds-brand transition-colors group-hover:bg-ds-surface">
              <ScanText className="h-5 w-5" />
            </span>
            <DsBadge tone="info" dot>
              PDF · PNG · JPG
            </DsBadge>
          </span>
          <span className="text-ds-heading text-ds-ink">
            Ler Bilhete de Identidade (OCR)
          </span>
          <span className="text-ds-sm text-ds-muted">
            Carregue o BI em PDF ou imagem e extraia os dados automaticamente para o formulário.
          </span>
          <span className="mt-auto inline-flex items-center gap-1.5 pt-2 text-ds-label font-semibold text-ds-brand-ink">
            Ler documento
            <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
          </span>
        </button>
      </div>

      <p className="text-ds-xs text-ds-subtle">
        No OCR, os dados extraídos são revistos por si antes de criar o funcionário.
      </p>
    </div>
  );
}
