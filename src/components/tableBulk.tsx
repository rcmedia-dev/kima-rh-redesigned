import { useState } from 'react';
import type { ReactNode } from 'react';
import { X } from 'lucide-react';
import { DsButton, DsDialog } from './ds';

/**
 * Seleção de linhas de uma tabela por checkbox.
 * `items` deve ser a lista visível (já filtrada): só esses registos contam.
 */
export function useTableSelection<T>(items: T[], getId: (item: T) => string) {
  const [selected, setSelected] = useState<Set<string>>(() => new Set());

  const selectedItems = items.filter((item) => selected.has(getId(item)));
  const allSelected = items.length > 0 && selectedItems.length === items.length;
  const someSelected = selectedItems.length > 0 && !allSelected;
  const selectedIds = new Set(selectedItems.map(getId));

  const toggle = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleAll = () => {
    setSelected(allSelected ? new Set() : new Set(items.map(getId)));
  };

  const clear = () => setSelected(new Set());

  return {
    selectedItems,
    selectedIds,
    count: selectedItems.length,
    allSelected,
    someSelected,
    toggle,
    toggleAll,
    clear,
  };
}

interface DsBulkBarProps {
  count: number;
  onClear: () => void;
  children: ReactNode;
}

export function DsBulkBar({ count, onClear, children }: DsBulkBarProps) {
  if (count === 0) return null;

  return (
    <div className="flex flex-wrap items-center gap-2 border-b border-ds-line-soft bg-ds-brand-soft px-5 py-2.5">
      <span className="text-ds-sm font-semibold text-ds-brand-ink">
        {count} selecionado{count === 1 ? '' : 's'}
      </span>
      <div className="flex flex-wrap items-center gap-1.5">{children}</div>
      <button
        type="button"
        onClick={onClear}
        className="ml-auto inline-flex items-center gap-1 rounded-ds-sm px-2 py-1 text-ds-xs font-semibold text-ds-brand-ink transition-colors hover:bg-ds-surface focus-visible:ring-2 focus-visible:ring-ds-ring"
      >
        <X className="h-3.5 w-3.5" />
        Limpar seleção
      </button>
    </div>
  );
}

interface DsBulkConfirmDialogProps {
  open: boolean;
  title: string;
  description: ReactNode;
  confirmLabel?: string;
  tone?: 'primary' | 'danger';
  onCancel: () => void;
  onConfirm: () => void;
}

export function DsBulkConfirmDialog({
  open,
  title,
  description,
  confirmLabel = 'Confirmar',
  tone = 'danger',
  onCancel,
  onConfirm,
}: DsBulkConfirmDialogProps) {
  return (
    <DsDialog
      open={open}
      title={title}
      onClose={onCancel}
      description={description}
      footer={
        <>
          <DsButton variant="secondary" size="md" onClick={onCancel}>
            Cancelar
          </DsButton>
          <DsButton variant={tone} size="md" onClick={onConfirm}>
            {confirmLabel}
          </DsButton>
        </>
      }
    />
  );
}
