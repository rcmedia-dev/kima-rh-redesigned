import { useState } from 'react';
import type { ReactNode } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { cn } from '../../lib/utils';

interface AuthFieldProps {
  id: string;
  label: string;
  icon: LucideIcon;
  value: string;
  onChange: (value: string) => void;
  type?: 'text' | 'email' | 'password';
  error?: string;
  hint?: string;
  action?: ReactNode;
  autoComplete?: string;
  placeholder?: string;
  disabled?: boolean;
  inputMode?: 'text' | 'email' | 'numeric';
  maxLength?: number;
}

const INPUT_BASE =
  'h-11 w-full rounded-ds-sm border bg-ds-surface pl-11 text-ds-label text-ds-ink placeholder:text-ds-faint transition-colors focus:outline-none focus-visible:ring-[3px] focus-visible:ring-ds-ring disabled:cursor-not-allowed disabled:opacity-60';

/** Campo de autenticação com ícone, erro opcional e alternância de visibilidade da palavra-passe. */
export default function AuthField({
  id,
  label,
  icon: Icon,
  value,
  onChange,
  type = 'text',
  error,
  hint,
  action,
  autoComplete,
  placeholder,
  disabled,
  inputMode,
  maxLength,
}: AuthFieldProps) {
  const [revealed, setRevealed] = useState(false);
  const isPassword = type === 'password';
  const describedBy = error ? `${id}-error` : hint ? `${id}-hint` : undefined;

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <label htmlFor={id} className="text-ds-sm font-semibold text-ds-body">
          {label}
        </label>
        {action}
      </div>
      <div className="relative">
        <Icon
          className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ds-subtle"
          aria-hidden="true"
        />
        <input
          id={id}
          type={isPassword && revealed ? 'text' : type}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          autoComplete={autoComplete}
          placeholder={placeholder}
          disabled={disabled}
          inputMode={inputMode}
          maxLength={maxLength}
          aria-invalid={Boolean(error) || undefined}
          aria-describedby={describedBy}
          className={cn(
            INPUT_BASE,
            isPassword ? 'pr-11' : 'pr-3',
            error ? 'border-ds-danger focus:border-ds-danger' : 'border-ds-line-strong focus:border-ds-brand'
          )}
        />
        {isPassword && (
          <button
            type="button"
            onClick={() => setRevealed((prev) => !prev)}
            aria-label={revealed ? 'Ocultar palavra-passe' : 'Mostrar palavra-passe'}
            className="absolute right-1.5 top-1/2 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-ds-sm text-ds-subtle transition-colors hover:bg-ds-surface-muted hover:text-ds-body focus-visible:ring-2 focus-visible:ring-ds-ring"
          >
            {revealed ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
          </button>
        )}
      </div>
      {error ? (
        <p id={`${id}-error`} className="text-ds-xs text-ds-danger-ink">
          {error}
        </p>
      ) : (
        hint && (
          <p id={`${id}-hint`} className="text-ds-xs text-ds-subtle">
            {hint}
          </p>
        )
      )}
    </div>
  );
}
