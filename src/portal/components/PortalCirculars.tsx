import { useEffect, useState } from 'react';
import type { Circular, CircularCategory } from '../lib/types';
import { sanitizeCircularHtml } from '../lib/richText';
import { formatLongDate } from './portalUtils';
import type { PortalBadgeTone } from './portalUi';
import { IconTile, MdIcon, PortalBadge, PortalButton, PortalSheet } from './portalUi';

const CATEGORY_TONES: Record<CircularCategory, PortalBadgeTone> = {
  Geral: 'neutral',
  Salários: 'info',
  Manutenção: 'warning',
  RH: 'brand',
  Urgente: 'danger',
};

const dateLabel = (circular: Circular) =>
  circular.publishedAt ? formatLongDate(new Date(circular.publishedAt)) : 'Rascunho';

interface CircularCardProps {
  circular: Circular;
  onOpen: (circular: Circular) => void;
}

export function CircularCard({ circular, onOpen }: CircularCardProps) {
  return (
    <button
      type="button"
      onClick={() => onOpen(circular)}
      className="flex w-full items-start gap-3 rounded-ds-lg border border-ds-line bg-ds-surface p-3.5 text-left transition-colors hover:border-ds-brand-tint hover:bg-ds-brand-soft"
    >
      <IconTile tone={circular.category === 'Urgente' ? 'danger' : 'brand'}>
        <MdIcon name="fa-bullhorn" className="text-[19px]" />
      </IconTile>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          {circular.pinned && <MdIcon name="fa-thumbtack" className="text-[11px] text-ds-brand" />}
          <strong className="line-clamp-2 text-[13px] font-semibold leading-snug text-ds-ink">
            {circular.title}
          </strong>
        </div>
        <p className="mt-0.5 line-clamp-2 text-[11.5px] leading-snug text-ds-muted">
          {circular.summary || 'Toque para ler o comunicado.'}
        </p>
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          <PortalBadge tone={CATEGORY_TONES[circular.category]}>{circular.category}</PortalBadge>
          <span className="text-[10.5px] text-ds-subtle">{dateLabel(circular)}</span>
        </div>
      </div>
      <MdIcon name="fa-chevron-right" className="mt-1 text-[13px] text-ds-subtle" />
    </button>
  );
}

interface CircularsSheetProps {
  open: boolean;
  onClose: () => void;
  circulars: Circular[];
  onOpenCircular: (circular: Circular) => void;
}

export function CircularsSheet({ open, onClose, circulars, onOpenCircular }: CircularsSheetProps) {
  return (
    <PortalSheet open={open} onClose={onClose} labelledBy="circularsSheetTitle">
      <h2 id="circularsSheetTitle" className="text-[20px] font-semibold text-ds-ink">
        Comunicados
      </h2>
      <p className="mb-4 mt-1 text-[12px] text-ds-muted">
        Avisos e informações partilhados pelo RH.
      </p>

      <div className="flex flex-col gap-2">
        {circulars.length === 0 ? (
          <p className="rounded-ds-lg border border-ds-line bg-ds-surface-muted p-4 text-[11.5px] text-ds-muted">
            Sem comunicados de momento.
          </p>
        ) : (
          circulars.map((circular) => (
            <CircularCard key={circular.id} circular={circular} onOpen={onOpenCircular} />
          ))
        )}
      </div>

      <div className="mt-4">
        <PortalButton variant="secondary" block onClick={onClose}>
          Fechar
        </PortalButton>
      </div>
    </PortalSheet>
  );
}

interface CircularReaderProps {
  circular: Circular | null;
  onClose: () => void;
  loadBody: (circular: Circular) => Promise<{ ok: boolean; html?: string; error?: string }>;
}

export function CircularReader({ circular, onClose, loadBody }: CircularReaderProps) {
  const [html, setHtml] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!circular) return;

    let active = true;
    setHtml(circular.bodyHtml);
    setError(null);
    setLoading(!circular.bodyHtml);

    if (circular.bodyHtml) return () => { active = false; };

    void loadBody(circular).then((result) => {
      if (!active) return;
      if (result.ok && result.html) setHtml(result.html);
      else setError(result.error ?? 'Não foi possível carregar o comunicado.');
      setLoading(false);
    });

    return () => {
      active = false;
    };
  }, [circular, loadBody]);

  if (!circular) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={circular.title}
      className="absolute inset-0 z-[90] flex flex-col bg-ds-canvas"
    >
      <header className="flex shrink-0 items-center gap-3 border-b border-ds-line bg-ds-surface px-4 pb-3 pt-[calc(18px+env(safe-area-inset-top))]">
        <button
          type="button"
          onClick={onClose}
          aria-label="Voltar aos comunicados"
          className="grid h-10 w-10 shrink-0 place-items-center rounded-ds-sm border border-ds-line bg-ds-surface text-ds-body transition-colors hover:bg-ds-brand-soft hover:text-ds-brand-ink"
        >
          <MdIcon name="fa-arrow-left" className="text-[18px]" />
        </button>
        <div className="min-w-0 flex-1">
          <p className="text-[10.5px] font-semibold uppercase tracking-[0.08em] text-ds-muted">
            Comunicado
          </p>
          <p className="truncate text-[12.5px] font-semibold text-ds-ink">{circular.title}</p>
        </div>
        <PortalBadge tone={CATEGORY_TONES[circular.category]}>{circular.category}</PortalBadge>
      </header>

      <div className="flex-1 overflow-y-auto overscroll-contain px-4 pb-[calc(28px+env(safe-area-inset-bottom))] pt-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {loading ? (
          <div className="flex flex-col items-center gap-3 py-20 text-center">
            <span className="h-8 w-8 animate-spin rounded-full border-2 border-ds-brand-tint border-t-ds-brand" />
            <p className="text-[12px] text-ds-muted">A carregar comunicado…</p>
          </div>
        ) : error ? (
          <div className="rounded-ds-lg border border-ds-line bg-ds-surface p-5 text-center">
            <IconTile tone="danger" className="mx-auto">
              <MdIcon name="fa-triangle-exclamation" className="text-[19px]" />
            </IconTile>
            <p className="mt-3 text-[13px] font-semibold text-ds-ink">
              Não foi possível abrir o comunicado
            </p>
            <p className="mt-1 text-[11.5px] text-ds-muted">{error}</p>
            <PortalButton
              variant="primary"
              className="mt-4"
              onClick={() => {
                setError(null);
                setLoading(true);
                void loadBody(circular).then((result) => {
                  if (result.ok && result.html) setHtml(result.html);
                  else setError(result.error ?? 'Não foi possível carregar o comunicado.');
                  setLoading(false);
                });
              }}
            >
              Tentar novamente
            </PortalButton>
          </div>
        ) : (
          <article className="circular-reader-paper mx-auto w-full max-w-[760px] rounded-ds-lg bg-white px-6 py-7 text-[#1f2937]">
            <div className="mb-5 border-b border-[#e5e7eb] pb-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="rounded-full bg-[#f3f0fa] px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.08em] text-[#5b21b6]">
                  {circular.category}
                </span>
                <span className="text-[10.5px] text-[#6b7280]">{dateLabel(circular)}</span>
              </div>
              <h1 className="mt-2.5 text-[22px] font-bold leading-[1.2] text-[#111827]">
                {circular.title}
              </h1>
              <p className="mt-1.5 text-[11px] text-[#6b7280]">
                {circular.authorName || 'Equipa de RH'}
              </p>
            </div>

            <div
              className="circular-reader-content"
              dangerouslySetInnerHTML={{ __html: sanitizeCircularHtml(html) }}
            />
          </article>
        )}
      </div>
    </div>
  );
}
