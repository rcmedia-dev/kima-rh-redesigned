import { useState } from 'react';
import { weekdayLabel } from '../lib/dates';
import { cn } from '../lib/utils';
import { parseAttendanceQr } from '../lib/attendanceQr';
import { getTenantId } from '../lib/supabase/tenantContext';
import type { PortalData } from './portalTypes';
import { IconTile, MdIcon, PageHead, PortalBadge, SectionHead } from './portalUi';
import { QrScanner } from './QrScanner';
import {
  durationBetween,
  formatClock,
  formatDuration,
  formatLongDate,
  formatWeekdayShortDate,
  minutesToTime,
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
  const record = data.todayRecord;
  const entry = record?.entry ?? '';
  const exit = record?.exit ?? '';
  const hasEntry = Boolean(entry);
  const hasExit = Boolean(exit);
  const statusLabel = hasExit ? 'Ponto concluído' : hasEntry ? 'Em serviço' : 'Fora de serviço';
  const punchLabel = hasExit
    ? 'Ponto concluído'
    : hasEntry
      ? 'Ler QR e registar saída'
      : 'Ler QR e registar entrada';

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

  const entryMinutes = entry ? toMinutes(entry) : null;
  const currentMinutes = now.getHours() * 60 + now.getMinutes();
  const pauseStart = entryMinutes !== null ? minutesToTime(entryMinutes + 270) : '';
  const pauseEnd = entryMinutes !== null ? minutesToTime(entryMinutes + 330) : '';

  const steps = [
    { label: 'Entrada', time: entry, done: hasEntry },
    {
      label: 'Início da pausa',
      time: entry ? pauseStart : '',
      done: hasEntry && entryMinutes !== null && currentMinutes >= entryMinutes + 270,
    },
    {
      label: 'Fim da pausa',
      time: entry ? pauseEnd : '',
      done: hasEntry && entryMinutes !== null && currentMinutes >= entryMinutes + 330,
    },
    { label: 'Saída', time: exit, done: hasExit },
  ];
  const currentStep = steps.findIndex((step) => !step.done);

  const dates = weekDates(now);
  const week = dates.map((date) => {
    const dayRecord = data.attendance.find((item) => item.date === date);
    const minutes = dayRecord ? durationBetween(dayRecord.entry, dayRecord.exit) : 0;
    return { date, label: weekdayLabel(date), minutes, today: date === data.today };
  });
  const weekTotal = week.reduce((total, day) => total + day.minutes, 0);
  const weekMissing = Math.max(0, 40 * 60 - weekTotal);

  const history = [...data.attendance]
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 3);

  return (
    <div>
      <PageHead
        title="Ponto"
        description={
          isQr
            ? 'Leia o código QR apresentado no Kima RH para registar a entrada ou saída.'
            : 'O registo é feito no leitor biométrico da empresa.'
        }
      />

      {scanError && (
        <div className="mb-3 flex items-start gap-2 rounded-ds border border-ds-danger-soft bg-ds-danger-soft px-3.5 py-3 text-[11.5px] leading-relaxed text-ds-danger-ink">
          <MdIcon name="fa-triangle-exclamation" className="mt-0.5 text-[14px]" />
          <span>{scanError}</span>
        </div>
      )}

      <div className="relative overflow-hidden rounded-ds-lg border border-ds-line bg-ds-surface px-[18px] py-[22px] text-center">
        <PortalBadge tone={hasEntry ? 'success' : 'neutral'} dot>
          {statusLabel}
        </PortalBadge>

        <div className="mt-3 text-[48px] font-semibold leading-none tracking-[-0.03em] tabular-nums text-ds-ink">
          {formatClock(now)}
        </div>
        <p className="mt-1.5 text-[12px] text-ds-muted">{formatLongDate(now)}</p>

        <div className="my-[22px] flex justify-center">
          <button
            type="button"
            onClick={() => {
              if (!isQr) return;
              setScanError('');
              setScannerOpen(true);
            }}
            disabled={hasExit || !isQr}
            aria-label={isQr ? 'Ler código QR para registar ponto' : 'Registo biométrico'}
            className={cn(
              'relative flex h-[140px] w-[140px] flex-col items-center justify-center gap-2 rounded-full px-3 text-center text-[12px] font-semibold text-white transition-transform active:scale-[0.98]',
              hasExit
                ? 'bg-ds-success'
                : isQr
                  ? 'bg-ds-brand-gradient hover:scale-[1.02]'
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
              name={isQr ? 'fa-qrcode' : 'fa-fingerprint'}
              className="text-[30px]"
            />
            <span>
              {isQr
                ? hasExit
                  ? 'Ponto concluído'
                  : punchLabel
                : 'Registo biométrico'}
            </span>
          </button>
        </div>

        <p className="mt-3 text-[11px] text-ds-muted">
          {isQr
            ? 'Método ativo: código QR · a empresa renova o código periodicamente.'
            : 'Método ativo: biometria. Registe o ponto no leitor da empresa.'}
        </p>

        <div className="grid grid-cols-2 gap-2.5 border-t border-ds-line-soft pt-3.5">
          <div className="flex flex-col gap-[3px] text-left">
            <span className="text-[10.5px] font-semibold uppercase tracking-[0.03em] text-ds-muted">
              Entrada
            </span>
            <strong className="text-[15px] tabular-nums text-ds-ink">{entry || '—'}</strong>
          </div>
          <div className="flex flex-col gap-[3px] text-left">
            <span className="text-[10.5px] font-semibold uppercase tracking-[0.03em] text-ds-muted">
              Trabalhado
            </span>
            <strong className="text-[15px] tabular-nums text-ds-ink">
              {formatDuration(data.workedMinutes)}
            </strong>
          </div>
        </div>
      </div>

      {scannerOpen && (
        <QrScanner onResult={handleScan} onClose={() => setScannerOpen(false)} />
      )}

      <SectionHead title="Hoje" hint={formatWeekdayShortDate(data.today)} />
      <div className="rounded-ds-lg border border-ds-line bg-ds-surface px-4 py-2">
        {steps.map((step, index) => {
          const isCurrent = index === currentStep;
          return (
            <div
              key={step.label}
              className="flex items-center gap-3 border-b border-ds-line-soft py-3 last:border-b-0"
            >
              <span
                className={cn(
                  'h-2.5 w-2.5 shrink-0 rounded-full',
                  step.done
                    ? 'bg-ds-success'
                    : isCurrent
                      ? 'bg-ds-brand'
                      : 'bg-ds-line-strong'
                )}
              />
              <div className="min-w-0 flex-1">
                <strong className="block text-[12.5px] font-semibold text-ds-ink">
                  {step.label}
                </strong>
                <small className="mt-0.5 block text-[11px] tabular-nums text-ds-muted">
                  {step.time || '—'}
                </small>
              </div>
              {step.done ? (
                <PortalBadge tone="success">Registado</PortalBadge>
              ) : isCurrent ? (
                <PortalBadge tone="neutral">Pendente</PortalBadge>
              ) : null}
            </div>
          );
        })}
      </div>

      <SectionHead title="Resumo da semana" hint="40h previstas" />
      <div className="rounded-ds-lg border border-ds-line bg-ds-surface px-3.5 pb-3 pt-4">
        <div className="flex items-end justify-between gap-2.5">
          {week.map((day) => {
            const height = day.minutes > 0 ? Math.min(100, Math.round((day.minutes / 480) * 100)) : 8;
            return (
              <div key={day.date} className="flex flex-1 flex-col items-center gap-2">
                <div className="flex h-[78px] w-full items-end justify-center">
                  <span
                    className={cn(
                      'min-h-2 w-full max-w-[26px] rounded-b-[4px] rounded-t-[7px]',
                      day.today ? 'bg-ds-brand-gradient' : 'bg-ds-brand-tint'
                    )}
                    style={{ height: `${height}%` }}
                  />
                </div>
                <small
                  className={cn(
                    'text-[10px] font-semibold',
                    day.today ? 'text-ds-brand-ink' : 'text-ds-muted'
                  )}
                >
                  {day.label}
                </small>
              </div>
            );
          })}
        </div>
        <div className="mt-3 flex items-center justify-between border-t border-ds-line-soft pt-3 text-[11px] text-ds-muted">
          <span>{formatDuration(weekTotal)} registadas</span>
          <span>{formatDuration(weekMissing)} em falta</span>
        </div>
      </div>

      <SectionHead title="Histórico" hint="Últimos dias" />
      {history.length === 0 ? (
        <p className="rounded-ds-lg border border-ds-line bg-ds-surface p-4 text-[11.5px] text-ds-muted">
          Ainda não existem registos de ponto.
        </p>
      ) : (
        <div className="rounded-ds-lg border border-ds-line bg-ds-surface px-4 py-2">
          {history.map((item) => {
            const tone =
              item.status === 'Presente'
                ? 'success'
                : item.status === 'Atraso'
                  ? 'warning'
                  : item.status === 'Férias'
                    ? 'info'
                    : 'danger';
            return (
              <div
                key={item.id}
                className="flex items-center gap-3 border-b border-ds-line-soft py-3 last:border-b-0"
              >
                <IconTile tone="brand">
                  <MdIcon name="fa-clock" className="text-[18px]" />
                </IconTile>
                <div className="min-w-0 flex-1">
                  <strong className="block text-[12.5px] font-semibold text-ds-ink">
                    {formatWeekdayShortDate(item.date)}
                  </strong>
                  <small className="mt-0.5 block text-[11px] text-ds-muted">
                    {item.entry || '—'} – {item.exit || '—'}
                  </small>
                </div>
                <div className="flex flex-col items-end gap-[3px]">
                  <strong className="text-[12.5px] tabular-nums text-ds-ink">
                    {item.entry && item.exit
                      ? formatDuration(durationBetween(item.entry, item.exit))
                      : '—'}
                  </strong>
                  <PortalBadge tone={tone}>{item.status}</PortalBadge>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
