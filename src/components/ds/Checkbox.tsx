import { useEffect, useRef } from 'react';
import { cn } from '../../lib/utils';

interface DsCheckboxProps {
  checked: boolean;
  indeterminate?: boolean;
  onChange: (checked: boolean) => void;
  ariaLabel: string;
  className?: string;
  disabled?: boolean;
}

export function DsCheckbox({
  checked,
  indeterminate = false,
  onChange,
  ariaLabel,
  className,
  disabled = false,
}: DsCheckboxProps) {
  const ref = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (ref.current) ref.current.indeterminate = indeterminate;
  }, [indeterminate]);

  return (
    <input
      ref={ref}
      type="checkbox"
      checked={checked}
      disabled={disabled}
      onChange={(event) => onChange(event.target.checked)}
      aria-label={ariaLabel}
      className={cn(
        'h-4 w-4 cursor-pointer rounded border-ds-line-strong accent-ds-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ds-ring disabled:cursor-not-allowed disabled:opacity-45',
        className
      )}
    />
  );
}
