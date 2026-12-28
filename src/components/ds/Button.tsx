import type { ButtonHTMLAttributes } from 'react';
import { cn } from '../../lib/utils';
import { useReadOnly } from '../../lib/readOnly';

type DsButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
type DsButtonSize = 'sm' | 'md';

interface DsButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: DsButtonVariant;
  size?: DsButtonSize;
}

const VARIANTS: Record<DsButtonVariant, string> = {
  primary: 'bg-ds-brand-gradient text-white hover:brightness-110 active:brightness-95',
  secondary: 'border border-ds-line-strong bg-ds-surface text-ds-body hover:bg-ds-surface-muted',
  ghost: 'text-ds-brand-ink hover:bg-ds-brand-soft',
  danger: 'bg-ds-danger text-white hover:brightness-105 active:brightness-95',
};

const SIZES: Record<DsButtonSize, string> = {
  sm: 'h-10 px-3.5 text-[13px]',
  md: 'h-11 px-4 text-[13px]',
};

export function DsButton({
  variant = 'secondary',
  size = 'sm',
  className,
  type = 'button',
  disabled,
  title,
  ...props
}: DsButtonProps) {
  // Em módulos "Apenas ver", os botões de escrita ficam desactivados.
  const readOnly = useReadOnly();
  const blocked = readOnly && (variant === 'primary' || variant === 'danger');
  return (
    <button
      type={type}
      disabled={disabled || blocked}
      title={blocked ? 'Apenas leitura: não tem permissão para alterar neste módulo.' : title}
      aria-disabled={disabled || blocked || undefined}
      className={cn(
        'inline-flex items-center justify-center gap-2 rounded-ds-sm font-semibold transition-[filter,background-color,color] focus-visible:ring-2 focus-visible:ring-ds-ring disabled:opacity-50 disabled:pointer-events-none',
        SIZES[size],
        // A cor da variante vem depois do tamanho: o twMerge trata text-ds-sm
        // e text-white como o mesmo grupo e descartaria o branco.
        VARIANTS[variant],
        className
      )}
      {...props}
    />
  );
}
