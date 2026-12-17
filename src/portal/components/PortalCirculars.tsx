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
      className="flex w-full items-start gap-3 border-b border-ds-line-soft px-2 py-3 text-left transition-colors last:border-b-0 hover:bg-ds-brand-soft"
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
      <div className="flex items-center justify-between gap-2.5">
        <h2 id="circularsSheetTitle" className="text-ds-heading text-ds-ink">
          Comunicados
        </h2>
        <button
          type="button"
          onClick={onClose}
          aria-label="Fechar"
          className="grid h-9 w-9 shrink-0 place-items-center rounded-ds-sm border border-ds-line bg-ds-surface text-ds-body transition-colors hover:bg-ds-brand-soft hover:text-ds-brand-ink"
        >
          <MdIcon name="fa-xmark" className="text-[16px]" />
        </button>
      </div>
      <p className="mb-4 mt-1 text-ds-sm text-ds-muted">
        Avisos e informações partilhados pelo RH.
      </p>

      <div className="flex flex-col">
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
      <header className="flex shrink-0 items-center gap-2.5 border-b border-ds-line bg-ds-surface px-4 py-[14px]">
        <button
          type="button"
          onClick={onClose}
          aria-label="Voltar aos comunicados"
          className="grid h-10 w-10 shrink-0 place-items-center rounded-ds-sm border border-ds-line bg-ds-surface text-ds-body transition-colors hover:bg-ds-brand-soft hover:text-ds-brand-ink"
        >
          <MdIcon name="fa-arrow-left" className="text-[18px]" />
        </button>
        <span className="flex-1 text-[15px] font-bold text-ds-ink">{circular.category}</span>
        <PortalBadge tone="brand">Comunicado</PortalBadge>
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
          <>
            <h1 className="mx-auto w-full max-w-[760px] text-[22px] font-bold leading-[1.25] text-ds-ink">
              {circular.title}
            </h1>
            <p className="mx-auto mb-3.5 mt-1.5 w-full max-w-[760px] text-ds-sm text-ds-muted">
              {circular.authorName || 'Equipa de RH'} · {dateLabel(circular)}
            </p>
            <article className="circular-reader-paper mx-auto w-full max-w-[760px] rounded-ds-lg border border-ds-line bg-ds-surface px-[18px] py-5">
              <div
                className="circular-reader-content"
                dangerouslySetInnerHTML={{ __html: sanitizeCircularHtml(html) }}
              />
            </article>
          </>
        )}
      </div>
    </div>
  );
}
