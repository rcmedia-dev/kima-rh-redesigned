import { useState } from 'react';
import { weekdayLabel } from '../lib/dates';
import { cn } from '../lib/utils';
import { parseAttendanceQr } from '../lib/attendanceQr';
import { ANDROID_ONLY_QR_MESSAGE, isAndroidDevice } from '../lib/platform';
import { getTenantId } from '../lib/supabase/tenantContext';
import type { PortalData } from './portalTypes';
import { MdIcon, PageHead, PortalBadge } from './portalUi';
import { QrScanner } from './QrScanner';
import {
  durationBetween,
  formatClock,
  formatDuration,
  formatLongDate,
  formatWeekdayShortDate,
  minutesToTime,
  resolveShiftForDate,
  toMinutes,
  weekDates,
} from './portalUtils';

interface PortalAttendanceProps {
  data: PortalData;
  now: Date;
  onPunch: () => void;
}

export function PortalAttendance({ data, now, onPunch }: PortalAttendanceProps) {
  const [scannerOpen, setScannerOpen] = useState(false);
  const [scanError, setScanError] = useState('');
  const isQr = data.pointSettings.method === 'QR Code';
  const needsAndroid = isQr && !isAndroidDevice();
  const record = data.todayRecord;
  const entry = record?.entry ?? '';
  const exit = record?.exit ?? '';
  const hasEntry = Boolean(entry);
  const hasExit = Boolean(exit);
  const punchLabel = hasExit
    ? 'Ponto concluído'
    : hasEntry
      ? 'Registar saída'
      : 'Registar entrada';

  const handleScan = (text: string) => {
    const result = parseAttendanceQr(text, getTenantId());
    setScannerOpen(false);

    if (!result.ok) {
      setScanError(result.error);
      return;
    }

    setScanError('');
    onPunch();
  };

  const todayShift = resolveShiftForDate(
    data.shifts,
    data.shiftAssignments,
    data.employee.id,
    data.today
  );
  const entryMinutes = entry ? toMinutes(entry) : null;
  const currentMinutes = now.getHours() * 60 + now.getMinutes();
  const pauseStart = entryMinutes !== null ? minutesToTime(entryMinutes + 270) : '';

  const steps = [
    {
      label: 'Entrada',
      icon: hasEntry ? 'fa-check' : 'fa-arrow-right-to-bracket',
      desc: entry ? `${entry}${todayShift ? ` · ${todayShift.name}` : ''}` : (todayShift?.name ?? '—'),
      done: hasEntry,
    },
    {
      label: 'Início da pausa',
      icon: hasEntry && entryMinutes !== null && currentMinutes >= entryMinutes + 270 ? 'fa-check' : 'fa-mug-hot',
      desc: pauseStart ? `Prevista para as ${pauseStart}` : '—',
      done: hasEntry && entryMinutes !== null && currentMinutes >= entryMinutes + 270,
    },
    {
      label: 'Fim da pausa',
      icon: hasEntry && entryMinutes !== null && currentMinutes >= entryMinutes + 330 ? 'fa-check' : 'fa-clock',
      desc: '60 minutos após o início',
      done: hasEntry && entryMinutes !== null && currentMinutes >= entryMinutes + 330,
    },
    {
      label: 'Saída',
      icon: hasExit ? 'fa-check' : 'fa-arrow-right-from-bracket',
      desc: exit || (todayShift ? `Prevista para as ${todayShift.endTime}` : '—'),
      done: hasExit,
    },
  ];
  const currentStep = steps.findIndex((step) => !step.done);
  const doneCount = steps.filter((step) => step.done).length;

  const dates = weekDates(now);
  const week = dates.map((date) => {
    const dayRecord = data.attendance.find((item) => item.date === date);
    const minutes = dayRecord ? durationBetween(dayRecord.entry, dayRecord.exit) : 0;
    return { date, label: weekdayLabel(date), minutes, today: date === data.today };
  });
  const weekTotal = week.reduce((total, day) => total + day.minutes, 0);

  const history = [...data.attendance]
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 3);

  return (
    <div>
      <PageHead eyebrow="Frequência" title="Ponto" />

      {needsAndroid && (
        <div
          role="note"
          className="mb-3.5 flex items-start gap-2.5 rounded-ds-sm border border-ds-warning/30 bg-ds-warning-soft px-3 py-2.5 text-ds-xs leading-relaxed text-ds-warning-ink"
        >
          <MdIcon name="fa-mobile-screen-button" className="mt-0.5 text-[14px]" />
          <span>
            <strong className="font-semibold">Só disponível no Android. </strong>
            {ANDROID_ONLY_QR_MESSAGE}
          </span>
        </div>
      )}

      {scanError && (
        <div
          role="alert"
          className="mb-3.5 flex items-start gap-2 rounded-ds-sm border border-ds-danger/30 bg-ds-danger-soft px-3 py-2 text-ds-xs leading-relaxed text-ds-danger-ink"
        >
          <MdIcon name="fa-triangle-exclamation" className="mt-0.5 text-[14px]" />
          <span>{scanError}</span>
        </div>
      )}

      <div className="pb-1 pt-2 text-center">
        <p className="text-[44px] font-bold leading-[1.1] tracking-[-0.02em] tabular-nums text-ds-ink">
          {formatClock(now)}
          <span className="text-[22px] text-ds-subtle">:{String(now.getSeconds()).padStart(2, '0')}</span>
        </p>
        <p className="mt-1 text-[12.5px] text-ds-muted">{formatLongDate(now)}</p>
      </div>

      <div className="flex flex-col items-center gap-2.5 px-4 pb-1.5 pt-4">
        <button
          type="button"
          onClick={() => {
            if (!isQr) return;
            if (needsAndroid) {
              setScanError(ANDROID_ONLY_QR_MESSAGE);
              return;
            }
            setScanError('');
            setScannerOpen(true);
          }}
          disabled={hasExit || !isQr}
          aria-label={isQr ? `Ler código QR para registar ponto: ${punchLabel}` : 'Registo biométrico'}
          className={cn(
            'relative flex h-[132px] w-[132px] items-center justify-center rounded-full text-white transition-transform active:scale-[0.96]',
            hasExit
              ? 'bg-ds-success'
              : needsAndroid
                ? 'bg-ds-line-strong'
                : isQr
                  ? 'bg-ds-brand-gradient shadow-[0_14px_30px_-12px_rgba(124,58,237,0.55)]'
                  : 'bg-ds-line-strong'
          )}
        >
          <span
            className={cn(
              'pointer-events-none absolute -inset-[9px] rounded-full border border-dashed',
              hasExit
                ? 'border-ds-success-soft'
                : isQr
                  ? 'border-ds-brand-tint'
                  : 'border-ds-line'
            )}
          />
          <MdIcon
            name={needsAndroid ? 'fa-mobile-screen-button' : hasExit ? 'fa-check' : isQr ? 'fa-qrcode' : 'fa-fingerprint'}
            className="text-[38px]"
          />
        </button>
        <p className="text-ds-label font-semibold text-ds-ink">
          {needsAndroid ? 'Use a app Android para ler o QR' : isQr ? punchLabel : 'Registo biométrico'}
        </p>
        <p className="-mt-1.5 text-ds-xs text-ds-muted">
          {needsAndroid
            ? 'A leitura do código QR só funciona num dispositivo Android.'
            : isQr
              ? hasExit
                ? 'Todos os registos de hoje estão feitos'
                : 'Toque e leia o código QR do ponto'
              : 'Registe o ponto no leitor biométrico da empresa'}
        </p>
      </div>

      <div className="mb-3.5 mt-1.5 flex gap-2">
        <span
          className={cn(
            'inline-flex flex-1 items-center justify-center gap-1.5 rounded-full border px-2.5 py-[7px] text-[11px] font-semibold',
            isQr
              ? 'border-ds-brand-tint bg-ds-brand-soft text-ds-brand-ink'
              : 'border-ds-line bg-ds-surface-muted text-ds-muted'
          )}
        >
          <MdIcon name={isQr ? 'fa-qrcode' : 'fa-fingerprint'} className="text-[12px]" />
          {isQr ? 'Método QR Code' : 'Método biométrico'}
        </span>
        {isQr && (
          <button
            type="button"
            onClick={() => {
              if (needsAndroid) {
                setScanError(ANDROID_ONLY_QR_MESSAGE);
                return;
              }
              setScanError('');
              setScannerOpen(true);
            }}
            disabled={hasExit}
            className="inline-flex h-9 flex-1 items-center justify-center gap-2 rounded-ds border border-ds-line-strong bg-ds-surface px-[18px] text-[13px] font-semibold text-ds-body transition-colors hover:border-ds-brand hover:bg-ds-brand-soft hover:text-ds-brand-ink disabled:pointer-events-none disabled:opacity-55"
          >
            <MdIcon name="fa-qrcode" className="text-[14px]" />
            Ler QR
          </button>
        )}
      </div>

      {scannerOpen && (
        <QrScanner onResult={handleScan} onClose={() => setScannerOpen(false)} />
      )}

      <div className="mb-3.5 rounded-ds-lg border border-ds-line bg-ds-surface p-4">
        <div className="mb-2 flex items-start justify-between gap-2.5">
          <h3 className="text-ds-heading text-ds-ink">Passos do dia</h3>
          <PortalBadge tone="info">
            {doneCount} de 4 registados
          </PortalBadge>
        </div>
        {steps.map((step, index) => {
          const isCurrent = index === currentStep;
          return (
            <div key={step.label} className="flex items-start gap-3 px-0.5 py-2.5">
              <span
                className={cn(
                  'grid h-[30px] w-[30px] shrink-0 place-items-center rounded-full border-[1.5px] transition-colors',
                  step.done
                    ? 'border-transparent bg-ds-success-soft text-ds-success-ink'
                    : isCurrent
                      ? 'border-ds-brand bg-ds-brand-soft text-ds-brand-ink'
                      : 'border-ds-line-strong bg-ds-surface text-ds-subtle'
                )}
              >
                <MdIcon name={step.icon} className="text-[13px]" />
              </span>
              <div className="min-w-0 flex-1 pt-px">
                <p className="text-ds-body font-semibold text-ds-ink">{step.label}</p>
                <p className="mt-px text-ds-xs tabular-nums text-ds-muted">{step.desc}</p>
              </div>
              {step.done ? (
                <PortalBadge tone="success">Registado</PortalBadge>
              ) : isCurrent ? (
                <PortalBadge tone="warning" dot>
                  Pendente
                </PortalBadge>
              ) : (
                <PortalBadge tone="neutral">Pendente</PortalBadge>
              )}
            </div>
          );
        })}
      </div>

      <div className="mb-3.5 rounded-ds-lg border border-ds-line bg-ds-surface p-4">
        <div className="mb-3 flex items-start justify-between gap-2.5">
          <div>
            <h3 className="text-ds-heading text-ds-ink">Esta semana</h3>
            <p className="mt-0.5 text-ds-xs text-ds-muted">Horas trabalhadas por dia · meta 40h</p>
          </div>
          <PortalBadge tone="brand">{formatDuration(weekTotal)}</PortalBadge>
        </div>
        <div className="flex h-[118px] items-end gap-2.5 px-1 pt-2">
          {week.map((day) => {
            const height = day.minutes > 0 ? Math.min(100, Math.round((day.minutes / 480) * 100)) : 8;
            return (
              <div key={day.date} className="flex h-full flex-1 flex-col items-center justify-end gap-1.5">
                <span
                  className={cn(
                    'max-h-full w-full max-w-[34px] rounded-b-[4px] rounded-t-[7px]',
                    day.today ? 'bg-ds-brand-gradient' : 'bg-ds-line-strong'
                  )}
                  style={{ height: `${height}%` }}
                />
                <span
                  className={cn(
                    'text-[11px] font-semibold',
                    day.today ? 'text-ds-brand-ink' : 'text-ds-subtle'
                  )}
                >
                  {day.label}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      <div className="rounded-ds-lg border border-ds-line bg-ds-surface p-4">
        <h3 className="mb-1 text-ds-heading text-ds-ink">Histórico recente</h3>
        {history.length === 0 ? (
          <p className="py-2 text-ds-xs text-ds-muted">Ainda não existem registos de ponto.</p>
        ) : (
          history.map((item) => {
            const tone =
              item.status === 'Presente'
                ? 'success'
                : item.status === 'Atraso'
                  ? 'warning'
                  : item.status === 'Férias'
                    ? 'info'
                    : ('danger' as const);
            const hasBoth = Boolean(item.entry && item.exit);
            return (
              <div
                key={item.id}
                className="flex items-center gap-3 border-b border-ds-line-soft py-3 last:border-b-0"
              >
                <div className="min-w-0 flex-1">
                  <p className="text-ds-body font-semibold text-ds-ink">
                    {formatWeekdayShortDate(item.date)}
                  </p>
                  <p className="mt-0.5 text-ds-xs tabular-nums text-ds-muted">
                    {item.entry || '—'} – {item.exit || '—'}
                    {hasBoth ? ' · pausa 60 min' : ''}
                  </p>
                </div>
                <PortalBadge tone={tone} dot>
                  {item.status}
                </PortalBadge>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
