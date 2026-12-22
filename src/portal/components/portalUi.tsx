import { useState } from 'react';
import type {
  ButtonHTMLAttributes,
  HTMLAttributes,
  ReactNode,
} from 'react';
import { payrollNet } from '../lib/types';
import type { CalendarEvent, PayrollEntry, PayrollStatus } from '../lib/types';
import { formatMoney } from '../lib/money';
import { cn } from '../lib/utils';
import { formatShortDate } from './portalUtils';

/** Ícones Font Awesome (Material flat / Font Awesome do design system). */
export function MdIcon({
  name,
  className,
}: {
  name: string;
  className?: string;
}) {
  return (
    <i aria-hidden="true" className={cn('fa-solid', name, 'text-[20px]', className)} />
  );
}

export type PortalBadgeTone =
  | 'neutral'
  | 'brand'
  | 'success'
  | 'warning'
  | 'danger'
  | 'info'
  | 'live';

const BADGE_TONES: Record<PortalBadgeTone, string> = {
  neutral: 'border border-ds-line bg-ds-surface-muted text-ds-muted',
  brand: 'border border-ds-brand-tint bg-ds-brand-soft text-ds-brand-ink',
  success: 'border border-transparent bg-ds-success-soft text-ds-success-ink',
  warning: 'border border-transparent bg-ds-warning-soft text-ds-warning-ink',
  danger: 'border border-transparent bg-ds-danger-soft text-ds-danger-ink',
  info: 'border border-transparent bg-ds-info-soft text-ds-info-ink',
  live: 'border border-white/30 bg-white/20 text-white',
};

interface PortalBadgeProps extends HTMLAttributes<HTMLSpanElement> {
  tone?: PortalBadgeTone;
  dot?: boolean;
}

export function PortalBadge({
  tone = 'neutral',
  dot = false,
  className,
  children,
  ...props
}: PortalBadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-[5px] text-[11px] font-semibold',
        BADGE_TONES[tone],
        className
      )}
      {...props}
    >
      {dot && <span className="h-1.5 w-1.5 rounded-full bg-current" />}
      {children}
    </span>
  );
}

type PortalButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
type PortalButtonSize = 'sm' | 'md' | 'lg';

const BUTTON_VARIANTS: Record<PortalButtonVariant, string> = {
  primary: 'bg-ds-brand-gradient text-white hover:brightness-110',
  secondary:
    'border border-ds-line-strong bg-ds-surface text-ds-body hover:border-ds-brand/40 hover:bg-ds-brand-soft hover:text-ds-brand-ink',
  ghost: 'text-ds-brand-ink hover:bg-ds-brand-soft',
  danger: 'bg-ds-danger-soft text-ds-danger-ink',
};

const BUTTON_SIZES: Record<PortalButtonSize, string> = {
  sm: 'h-10 px-4 text-[13px]',
  md: 'h-11 px-5 text-[14px]',
  lg: 'h-12 px-5 text-[14px]',
};

interface PortalButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: PortalButtonVariant;
  size?: PortalButtonSize;
  block?: boolean;
}

export function PortalButton({
  variant = 'secondary',
  size = 'md',
  block = false,
  className,
  type = 'button',
  ...props
}: PortalButtonProps) {
  return (
    <button
      type={type}
      className={cn(
        'inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-ds border border-transparent font-semibold transition-[filter,background-color,border-color] focus-visible:ring-2 focus-visible:ring-ds-ring disabled:pointer-events-none disabled:opacity-55',
        BUTTON_SIZES[size],
        BUTTON_VARIANTS[variant],
        block && 'w-full',
        className
      )}
      {...props}
    />
  );
}

export type IconTone = 'brand' | 'info' | 'success' | 'warning' | 'danger' | 'neutral';

const ICON_TONES: Record<IconTone, string> = {
  brand: 'bg-ds-brand-soft text-ds-brand',
  info: 'bg-ds-info-soft text-ds-info',
  success: 'bg-ds-success-soft text-ds-success',
  warning: 'bg-ds-warning-soft text-ds-warning',
  danger: 'bg-ds-danger-soft text-ds-danger-ink',
  neutral: 'bg-ds-surface-muted text-ds-muted',
};

interface IconTileProps extends HTMLAttributes<HTMLSpanElement> {
  tone?: IconTone;
}

export function IconTile({ tone = 'brand', className, children, ...props }: IconTileProps) {
  return (
    <span
      className={cn(
        'grid h-9 w-9 shrink-0 place-items-center rounded-ds-sm',
        ICON_TONES[tone],
        className
      )}
      {...props}
    >
      {children}
    </span>
  );
}

interface SectionHeadProps {
  title: string;
  hint?: string;
  action?: ReactNode;
}

export function SectionHead({ title, hint, action }: SectionHeadProps) {
  return (
    <div className="mx-0.5 mb-3 mt-6 flex items-center justify-between gap-2.5">
      <h2 className="text-ds-heading text-ds-ink">{title}</h2>
      {action ?? (hint ? <span className="text-[11.5px] text-ds-muted">{hint}</span> : null)}
    </div>
  );
}

interface PageHeadProps {
  eyebrow?: string;
  title: string;
  description?: string;
}

export function PageHead({ eyebrow, title, description }: PageHeadProps) {
  return (
    <div className="mb-4">
      {eyebrow && (
        <p className="text-ds-micro uppercase text-ds-subtle">{eyebrow}</p>
      )}
      <h1 className={cn('text-[22px] font-bold leading-[1.25] text-ds-ink', eyebrow && 'mt-0.5')}>
        {title}
      </h1>
      {description && <p className="mt-0.5 text-ds-body text-ds-muted">{description}</p>}
    </div>
  );
}

interface PortalSwitchProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
}

export function PortalSwitch({ checked, onChange, label }: PortalSwitchProps) {
  return (
    <label className="relative h-[22px] w-[38px] shrink-0 cursor-pointer">
      <input
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        aria-label={label}
        className="peer absolute inset-0 z-10 m-0 h-full w-full cursor-pointer opacity-0"
      />
      <span className="block h-[22px] w-[38px] rounded-full bg-ds-line-strong transition-colors peer-checked:bg-ds-brand peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ds-brand" />
      <span className="pointer-events-none absolute left-[3px] top-[3px] h-4 w-4 rounded-full bg-white transition-transform peer-checked:translate-x-4" />
    </label>
  );
}

interface PortalSheetProps {
  open: boolean;
  onClose: () => void;
  labelledBy?: string;
  children: ReactNode;
}

export function PortalSheet({ open, onClose, labelledBy, children }: PortalSheetProps) {
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={labelledBy}
      aria-hidden={!open}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      className={cn(
        'absolute inset-0 z-[70] flex items-end bg-[rgba(15,23,42,0.45)] transition-opacity duration-200 lg:fixed lg:inset-0 lg:items-center lg:justify-center lg:p-6',
        open ? 'opacity-100' : 'pointer-events-none opacity-0'
      )}
      style={{ bottom: 'var(--ds-kb-inset, 0px)' }}
    >
      <div
        className={cn(
          'max-h-[90%] w-full overflow-y-auto overscroll-contain rounded-t-ds-xl bg-ds-surface px-5 pb-[calc(64px+env(safe-area-inset-bottom))] pt-2.5 transition-transform duration-300 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden lg:mx-auto lg:max-h-[85dvh] lg:max-w-[560px] lg:rounded-ds-xl lg:border lg:border-ds-line lg:px-6 lg:pb-6 lg:pt-5 lg:shadow-xl',
          open ? 'translate-y-0' : 'translate-y-full lg:translate-y-0'
        )}
      >
        <div className="mx-auto mb-3.5 mt-1 h-1 w-10 rounded-full bg-ds-line-strong lg:hidden" />
        {children}
      </div>
    </div>
  );
}

const EVENT_TONES: Record<CalendarEvent['type'], IconTone> = {
  Formação: 'brand',
  Reunião: 'info',
  Entrevista: 'warning',
  'Evento interno': 'success',
  Avaliação: 'warning',
};

const EVENT_STATUS_LABELS: Record<CalendarEvent['status'], string> = {
  Confirmado: 'Confirmado',
  Pendente: 'Pendente',
  Cancelado: 'Cancelado',
};

export function EventRow({ event, showDate = false }: { event: CalendarEvent; showDate?: boolean }) {
  const [expanded, setExpanded] = useState(false);

  return (
    <div className="border-b border-ds-line-soft last:border-b-0">
      <button
        type="button"
        onClick={() => setExpanded((value) => !value)}
        aria-expanded={expanded}
        className="flex w-full items-center gap-3 py-3 text-left transition-colors active:bg-ds-surface-muted"
      >
        <IconTile tone={EVENT_TONES[event.type]}>
          <MdIcon name="fa-calendar-days" className="text-[17px]" />
        </IconTile>
        <div className="min-w-0 flex-1">
          <strong className="block truncate text-[13.5px] font-semibold leading-snug text-ds-ink">
            {event.title}
          </strong>
          <span className="mt-0.5 block truncate text-[11.5px] text-ds-muted">
            {showDate ? `${formatShortDate(event.date)} · ` : ''}
            {event.startTime} · {event.location || 'Sem local'}
          </span>
        </div>
        <PortalBadge tone="info">{event.startTime}</PortalBadge>
        <MdIcon
          name={expanded ? 'fa-chevron-up' : 'fa-chevron-down'}
          className="text-[11px] text-ds-subtle"
        />
      </button>

      {expanded && (
        <div className="ml-[52px] border-t border-dashed border-ds-line pb-3 pt-2.5 text-[12px] text-ds-muted">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
            <span>
              {formatShortDate(event.date)} · {event.startTime}
              {event.endTime ? ` – ${event.endTime}` : ''}
            </span>
            <span className="text-ds-line-strong">·</span>
            <span>{EVENT_STATUS_LABELS[event.status]}</span>
          </div>
          {event.responsible && (
            <p className="mt-1.5">
              <span className="font-semibold text-ds-body">Responsável: </span>
              {event.responsible}
            </p>
          )}
          {event.participants > 0 && (
            <p className="mt-1">
              <span className="font-semibold text-ds-body">Participantes previstos: </span>
              {event.participants}
            </p>
          )}
          {event.description && (
            <p className="mt-1.5 whitespace-pre-line leading-relaxed text-ds-body">
              {event.description}
            </p>
          )}
          {!event.description && !event.responsible && event.participants === 0 && (
            <p className="mt-1.5 text-ds-subtle">Sem detalhes adicionais.</p>
          )}
        </div>
      )}
    </div>
  );
}

const PAYROLL_TONES: Record<PayrollStatus, PortalBadgeTone> = {
  Rascunho: 'neutral',
  'Em revisão': 'warning',
  Aprovado: 'info',
  Pago: 'success',
  Fechado: 'success',
};

export function PayrollStatusBadge({ status }: { status: PayrollStatus }) {
  return (
    <PortalBadge tone={PAYROLL_TONES[status]} dot>
      {status}
    </PortalBadge>
  );
}

export function PayslipBreakdown({ entry }: { entry: PayrollEntry }) {
  const rows = [
    { label: 'Salário base', value: entry.salary },
    { label: 'Subsídios', value: entry.allowances },
    { label: 'Horas extra', value: entry.overtime },
    { label: 'Descontos', value: -entry.deductions },
    { label: 'Faltas', value: -entry.absenceDeductions },
  ].filter((row) => row.value !== 0);

  return (
    <div className="mt-3">
      {rows.map((row) => (
        <div
          key={row.label}
          className="flex items-center justify-between border-b border-ds-line-soft py-2 text-[13px]"
        >
          <span className="text-ds-muted">{row.label}</span>
          <span
            className={cn(
              'font-semibold tabular-nums text-ds-ink',
              row.value < 0 && 'text-ds-danger-ink'
            )}
          >
            {row.value < 0 ? '- ' : '+ '}
            {formatMoney(row.value)} AOA
          </span>
        </div>
      ))}
      <div className="mt-1 flex items-center justify-between border-t border-ds-line pt-3 text-[14px]">
        <span className="font-bold text-ds-ink">Valor líquido</span>
        <span className="font-bold tabular-nums text-ds-ink">
          {formatMoney(payrollNet(entry))} AOA
        </span>
      </div>
    </div>
  );
}
