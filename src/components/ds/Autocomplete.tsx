import { useId, useMemo, useRef, useState } from 'react';
import type {
  ChangeEvent,
  FocusEvent,
  InputHTMLAttributes,
  KeyboardEvent,
} from 'react';
import { cn } from '../../lib/utils';
import { CONTROL_BASE, controlState } from './Form';

interface DsAutocompleteProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'onSelect'> {
  value: string;
  onChange: (value: string) => void;
  suggestions: string[];
  invalid?: boolean;
  maxSuggestions?: number;
}

const stripAccents = (value: string) =>
  value
    .toLocaleLowerCase('pt')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

const renderMatch = (text: string, query: string) => {
  const needle = stripAccents(query.trim());
  if (!needle) return text;
  const index = stripAccents(text).indexOf(needle);
  if (index < 0) return text;
  return (
    <>
      {text.slice(0, index)}
      <span className="font-bold">{text.slice(index, index + query.trim().length)}</span>
      {text.slice(index + query.trim().length)}
    </>
  );
};

/**
 * Input com sugestões estilo VSCode: ghost text inline (Tab aceita) e lista
 * filtrada ao digitar. O valor continua livre, por isso pode ser usado como
 * um input normal quando não há sugestões.
 */
export function DsAutocomplete({
  value,
  onChange,
  suggestions,
  invalid,
  maxSuggestions = 8,
  className,
  onFocus,
  onBlur,
  onKeyDown,
  ...props
}: DsAutocompleteProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const listId = useId();
  const [focused, setFocused] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);

  const normalizedValue = stripAccents(value.trim());

  const filtered = useMemo(() => {
    const unique = Array.from(
      new Set(suggestions.map((item) => item.trim()).filter(Boolean))
    );
    const current = value.trim().toLocaleLowerCase('pt');
    const remaining = unique.filter(
      (item) => item.toLocaleLowerCase('pt') !== current
    );
    const ranked = normalizedValue
      ? [
          ...remaining.filter((item) => stripAccents(item).startsWith(normalizedValue)),
          ...remaining.filter(
            (item) =>
              !stripAccents(item).startsWith(normalizedValue) &&
              stripAccents(item).includes(normalizedValue)
          ),
        ]
      : remaining;
    return ranked.slice(0, maxSuggestions);
  }, [suggestions, value, normalizedValue, maxSuggestions]);

  const ghostSuggestion = useMemo(() => {
    if (!value) return null;
    const lower = value.toLocaleLowerCase('pt');
    return (
      filtered.find(
        (item) =>
          item.toLocaleLowerCase('pt').startsWith(lower) && item.length > value.length
      ) ?? null
    );
  }, [filtered, value]);

  const ghostRest = ghostSuggestion ? ghostSuggestion.slice(value.length) : '';
  const showGhost = focused && !dismissed && Boolean(ghostRest);
  const open = focused && !dismissed && filtered.length > 0;

  const select = (next: string) => {
    onChange(next);
    setDismissed(true);
    setActiveIndex(-1);
    inputRef.current?.focus();
  };

  const handleChange = (event: ChangeEvent<HTMLInputElement>) => {
    setDismissed(false);
    setActiveIndex(-1);
    onChange(event.target.value);
  };

  const handleFocus = (event: FocusEvent<HTMLInputElement>) => {
    setFocused(true);
    setDismissed(false);
    onFocus?.(event);
  };

  const handleBlur = (event: FocusEvent<HTMLInputElement>) => {
    onBlur?.(event);
    if (!rootRef.current?.contains(event.relatedTarget as Node | null)) {
      setFocused(false);
      setActiveIndex(-1);
    }
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    onKeyDown?.(event);
    if (event.defaultPrevented) return;

    if (event.key === 'ArrowDown') {
      if (filtered.length === 0) return;
      event.preventDefault();
      setDismissed(false);
      setActiveIndex((index) => (index + 1) % filtered.length);
      return;
    }

    if (event.key === 'ArrowUp') {
      if (filtered.length === 0) return;
      event.preventDefault();
      setDismissed(false);
      setActiveIndex((index) => (index <= 0 ? filtered.length - 1 : index - 1));
      return;
    }

    if (event.key === 'Enter') {
      if (open && activeIndex >= 0 && filtered[activeIndex]) {
        event.preventDefault();
        select(filtered[activeIndex]);
      } else if (showGhost && ghostSuggestion) {
        event.preventDefault();
        select(ghostSuggestion);
      }
      return;
    }

    if (event.key === 'Tab' && !event.shiftKey) {
      if (showGhost && ghostSuggestion) {
        event.preventDefault();
        select(ghostSuggestion);
      }
      return;
    }

    if (event.key === 'Escape' && (open || showGhost)) {
      event.preventDefault();
      setDismissed(true);
      setActiveIndex(-1);
    }
  };

  return (
    <div ref={rootRef} className="relative">
      <input
        ref={inputRef}
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-activedescendant={
          open && activeIndex >= 0 ? `${listId}-option-${activeIndex}` : undefined
        }
        autoComplete="off"
        value={value}
        onChange={handleChange}
        onFocus={handleFocus}
        onBlur={handleBlur}
        onKeyDown={handleKeyDown}
        className={cn(CONTROL_BASE, 'h-[38px] px-3', controlState(invalid), className)}
        {...props}
      />

      {showGhost && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 left-[13px] right-3 flex items-center overflow-hidden whitespace-pre text-ds-label"
        >
          <span className="text-transparent">{value}</span>
          <span className="text-ds-faint">{ghostRest}</span>
        </div>
      )}

      {open && (
        <ul
          id={listId}
          role="listbox"
          className="absolute left-0 right-0 top-[calc(100%+4px)] z-30 max-h-56 overflow-auto rounded-ds-sm border border-ds-line-strong bg-ds-surface py-1 shadow-lg"
        >
          {filtered.map((item, index) => (
            <li
              key={item}
              id={`${listId}-option-${index}`}
              role="option"
              aria-selected={index === activeIndex}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => select(item)}
              onMouseEnter={() => setActiveIndex(index)}
              className={cn(
                'flex cursor-pointer items-center gap-2 px-3 py-1.5 text-ds-label text-ds-body transition-colors',
                index === activeIndex && 'bg-ds-brand-soft text-ds-brand-ink'
              )}
            >
              {renderMatch(item, value)}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
