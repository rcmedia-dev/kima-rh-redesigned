import { cloneElement, isValidElement, useId } from 'react';
import type {
  InputHTMLAttributes,
  ReactNode,
  ReactElement,
  SelectHTMLAttributes,
  TextareaHTMLAttributes,
} from 'react';
import { ChevronDown } from 'lucide-react';
import { cn } from '../../lib/utils';

export const CONTROL_BASE =
  'w-full rounded-ds-sm border bg-ds-surface text-ds-label text-ds-ink placeholder:text-ds-faint transition-colors focus:outline-none focus-visible:ring-[3px] focus-visible:ring-ds-ring';

export const controlState = (invalid?: boolean) =>
  invalid ? 'border-ds-danger' : 'border-ds-line-strong focus:border-ds-brand';

interface DsFieldProps {
  label: string;
  htmlFor?: string;
  required?: boolean;
  optional?: boolean;
  hint?: string;
  error?: string;
  badge?: ReactNode;
  className?: string;
  children: ReactNode;
}

export function DsField({
  label,
  htmlFor,
  required = false,
  optional = false,
  hint,
  error,
  badge,
  className,
  children,
}: DsFieldProps) {
  const generatedId = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const baseId = htmlFor ?? generatedId;
  const hintId = `${baseId}-hint`;
  const errorId = `${baseId}-error`;
  const describedBy = [error ? errorId : undefined, hint && !error ? hintId : undefined]
    .filter(Boolean)
    .join(' ');
  // Liga hint/erro ao controlo (filho único) para o leitor de ecrã os anunciar.
  const control = isValidElement(children)
    ? cloneElement(children as ReactElement<{ 'aria-describedby'?: string }>, {
        'aria-describedby':
          [
            (children.props as { 'aria-describedby'?: string })['aria-describedby'],
            describedBy || undefined,
          ]
            .filter(Boolean)
            .join(' ') || undefined,
      })
    : children;

  return (
    <div className={cn('flex min-w-0 flex-col gap-1.5', className)}>
      <div className="flex items-center justify-between gap-2">
        <label htmlFor={htmlFor} className="text-ds-sm font-semibold text-ds-body">
          {label}
          {required && (
            <span className="ml-0.5 text-ds-brand" aria-hidden="true">
              *
            </span>
          )}
          {optional && <span className="ml-1 font-medium text-ds-subtle">opcional</span>}
        </label>
        {badge}
      </div>
      {control}
      {error ? (
        <span id={errorId} role="alert" className="text-ds-xs text-ds-danger-ink">
          {error}
        </span>
      ) : (
        hint && (
          <span id={hintId} className="text-ds-xs text-ds-subtle">
            {hint}
          </span>
        )
      )}
    </div>
  );
}

interface DsInputProps extends InputHTMLAttributes<HTMLInputElement> {
  invalid?: boolean;
}

export function DsInput({ invalid, className, ...props }: DsInputProps) {
  return (
    <input
      aria-invalid={invalid || undefined}
      className={cn(CONTROL_BASE, 'h-10 px-3', controlState(invalid), className)}
      {...props}
    />
  );
}

interface DsTextareaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  invalid?: boolean;
}

export function DsTextarea({ invalid, className, ...props }: DsTextareaProps) {
  return (
    <textarea
      aria-invalid={invalid || undefined}
      className={cn(CONTROL_BASE, 'min-h-[84px] resize-y px-3 py-2.5 leading-normal', controlState(invalid), className)}
      {...props}
    />
  );
}

interface DsSelectOption {
  value: string;
  label: string;
}

interface DsSelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  invalid?: boolean;
  options: DsSelectOption[];
  placeholder?: string;
}

export function DsSelect({ invalid, className, options, placeholder, ...props }: DsSelectProps) {
  return (
    <div className="relative">
      <select
        aria-invalid={invalid || undefined}
        className={cn(CONTROL_BASE, 'h-10 cursor-pointer appearance-none pl-3 pr-9', controlState(invalid), className)}
        {...props}
      >
        {placeholder && <option value="">{placeholder}</option>}
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
      <ChevronDown
        aria-hidden="true"
        className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ds-muted"
      />
    </div>
  );
}

interface DsSegmentedProps {
  name: string;
  value: string;
  options: DsSelectOption[];
  onChange: (value: string) => void;
  ariaLabel?: string;
}

export function DsSegmented({ name, value, options, onChange, ariaLabel }: DsSegmentedProps) {
  return (
    <div
      role="radiogroup"
      aria-label={ariaLabel ?? name}
      className="inline-flex gap-0.5 self-start rounded-ds-sm border border-ds-line-strong bg-ds-surface-muted p-[3px]"
    >
      {options.map((option) => (
        <label key={option.value} className="relative cursor-pointer">
          <input
            type="radio"
            name={name}
            value={option.value}
            checked={value === option.value}
            onChange={() => onChange(option.value)}
            className="peer sr-only"
          />
          <span className="flex h-9 items-center justify-center rounded-[7px] px-3.5 text-ds-sm font-semibold text-ds-muted transition-colors peer-checked:border peer-checked:border-ds-brand-tint peer-checked:bg-ds-surface peer-checked:text-ds-brand-ink peer-focus-visible:ring-2 peer-focus-visible:ring-ds-ring">
            {option.label}
          </span>
        </label>
      ))}
    </div>
  );
}

interface DsSwitchProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  ariaLabel?: string;
}

export function DsSwitch({ checked, onChange, label, ariaLabel }: DsSwitchProps) {
  return (
    <label className="flex cursor-pointer items-center gap-2.5">
      <span className="relative inline-flex h-[22px] w-[38px] shrink-0">
        <input
          type="checkbox"
          checked={checked}
          onChange={(event) => onChange(event.target.checked)}
          aria-label={ariaLabel ?? label}
          className="peer absolute inset-0 z-10 m-0 cursor-pointer opacity-0"
        />
        <span className="h-[22px] w-[38px] rounded-full bg-ds-line-strong transition-colors peer-checked:bg-ds-brand peer-focus-visible:ring-2 peer-focus-visible:ring-ds-ring" />
        <span className="pointer-events-none absolute left-[3px] top-[3px] h-4 w-4 rounded-full bg-white transition-transform peer-checked:translate-x-4" />
      </span>
      <span className="text-ds-sm text-ds-muted">{label}</span>
    </label>
  );
}
