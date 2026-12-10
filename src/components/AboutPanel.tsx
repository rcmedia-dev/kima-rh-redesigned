import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import {
  CheckCircle2,
  Download,
  Info,
  Loader2,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { DsButton } from './ds/Button';
import { DsCard, DsCardDescription, DsCardHeader, DsCardTitle } from './ds/Card';
import {
  checkForUpdate,
  getAppVersion,
  installUpdate,
  isUpdateSupported,
  lastCheckedAt,
  relaunchApp,
  updateErrorMessage,
  type UpdateInfo,
  type UpdateProgress,
} from '../lib/updater';

type Phase = 'idle' | 'checking' | 'current' | 'available' | 'installing' | 'error';

const formatDate = (value: number | null) =>
  value ? new Date(value).toLocaleString('pt-PT', { dateStyle: 'short', timeStyle: 'short' }) : '—';

/**
 * Painel "Sobre" das configurações: versão instalada, verificação manual de
 * atualizações e progresso da transferência/instalação.
 */
export function AboutPanel() {
  const supported = isUpdateSupported();
  const [version, setVersion] = useState<string | null>(null);
  const [phase, setPhase] = useState<Phase>('idle');
  const [update, setUpdate] = useState<UpdateInfo | null>(null);
  const [progress, setProgress] = useState<UpdateProgress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [checkedAt, setCheckedAt] = useState<number | null>(() => lastCheckedAt());

  useEffect(() => {
    let cancelled = false;
    void getAppVersion().then((value) => {
      if (!cancelled) setVersion(value);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  async function handleCheck() {
    setPhase('checking');
    setError(null);
    setProgress(null);

    try {
      const info = await checkForUpdate();
      setCheckedAt(lastCheckedAt());
      if (!info) {
        setUpdate(null);
        setPhase('current');
        return;
      }
      setUpdate(info);
      setPhase('available');
    } catch (checkError) {
      setUpdate(null);
      setError(updateErrorMessage(checkError));
      setPhase('error');
    }
  }

  async function handleInstall() {
    if (!update) return;
    setPhase('installing');
    setError(null);
    setProgress({ downloaded: 0, total: null, percent: 0 });

    try {
      await installUpdate(setProgress);
      toast.success(`Versão ${update.version} instalada. A aplicação vai reiniciar.`);
      // No Windows o instalador já reinicia a app; noutras plataformas é preciso.
      await relaunchApp();
    } catch (installError) {
      setError(updateErrorMessage(installError));
      setPhase('error');
    }
  }

  const busy = phase === 'checking' || phase === 'installing';

  return (
    <DsCard>
      <DsCardHeader className="border-b border-ds-line-soft">
        <div>
          <DsCardTitle>Sobre o Kima RH</DsCardTitle>
          <DsCardDescription>Versão instalada e atualizações da aplicação.</DsCardDescription>
        </div>
      </DsCardHeader>

      <dl className="grid grid-cols-2 gap-3 px-5 py-5 sm:grid-cols-3">
        <div className="rounded-ds-sm border border-ds-line bg-ds-surface px-3.5 py-3">
          <dt className="text-ds-micro font-bold uppercase text-ds-muted">Versão</dt>
          <dd className="mt-0.5 text-ds-heading text-ds-ink tabular-nums">{version ?? '—'}</dd>
        </div>
        <div className="rounded-ds-sm border border-ds-line bg-ds-surface px-3.5 py-3">
          <dt className="text-ds-micro font-bold uppercase text-ds-muted">Canal</dt>
          <dd className="mt-0.5 text-ds-heading text-ds-ink">Estável</dd>
        </div>
        <div className="rounded-ds-sm border border-ds-line bg-ds-surface px-3.5 py-3">
          <dt className="text-ds-micro font-bold uppercase text-ds-muted">Última verificação</dt>
          <dd className="mt-0.5 text-ds-label text-ds-body">{formatDate(checkedAt)}</dd>
        </div>
      </dl>

      {!supported && (
        <div className="mx-5 mb-5 flex items-start gap-2 rounded-ds-sm border border-ds-line bg-ds-surface-muted px-3.5 py-3 text-ds-sm text-ds-body">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-ds-subtle" />
          <p>
            As atualizações automáticas estão disponíveis apenas na aplicação de desktop
            instalada. No browser e na app móvel, as atualizações são geridas pela loja.
          </p>
        </div>
      )}

      {supported && (
        <div className="mx-5 mb-5 flex flex-col gap-3 rounded-ds-sm border border-ds-line bg-ds-surface-muted px-4 py-4">
          {phase === 'idle' && (
            <p className="text-ds-sm text-ds-body">
              A aplicação verifica atualizações automaticamente uma vez por dia. O Kima RH nunca
              reinicia sem a sua confirmação.
            </p>
          )}

          {phase === 'checking' && (
            <p className="flex items-center gap-2 text-ds-sm text-ds-body">
              <Loader2 className="h-4 w-4 animate-spin text-ds-brand" />
              A procurar atualizações…
            </p>
          )}

          {phase === 'current' && (
            <p className="flex items-center gap-2 text-ds-sm text-ds-body">
              <CheckCircle2 className="h-4 w-4 text-ds-success-ink" />
              Está a utilizar a versão mais recente.
            </p>
          )}

          {phase === 'available' && update && (
            <div className="flex flex-col gap-2">
              <p className="flex items-center gap-2 text-ds-sm font-semibold text-ds-ink">
                <Download className="h-4 w-4 text-ds-brand" />
                Versão {update.version} disponível
                {update.date ? ` · ${new Date(update.date).toLocaleDateString('pt-PT')}` : ''}
              </p>
              {update.notes && (
                <p className="whitespace-pre-line text-ds-sm text-ds-muted">{update.notes}</p>
              )}
              <p className="flex items-center gap-1.5 text-ds-xs text-ds-subtle">
                <ShieldCheck className="h-3.5 w-3.5" />
                Atualização assinada e verificada antes da instalação.
              </p>
            </div>
          )}

          {phase === 'installing' && (
            <div className="flex flex-col gap-2">
              <p className="flex items-center gap-2 text-ds-sm text-ds-body">
                <Loader2 className="h-4 w-4 animate-spin text-ds-brand" />
                {progress?.percent != null
                  ? `A transferir e instalar… ${progress.percent}%`
                  : 'A transferir e instalar a atualização…'}
              </p>
              <div className="h-1.5 overflow-hidden rounded-full bg-ds-line-soft">
                <div
                  className="h-full rounded-full bg-ds-brand transition-[width] duration-300"
                  style={{ width: `${progress?.percent ?? 8}%` }}
                />
              </div>
              <p className="text-ds-xs text-ds-subtle">
                Não feche a aplicação. O reinício é automático no fim da instalação.
              </p>
            </div>
          )}

          {phase === 'error' && (
            <p className="text-ds-sm text-ds-danger">{error ?? 'Não foi possível concluir a operação.'}</p>
          )}
        </div>
      )}

      <div className="flex items-center justify-between gap-2.5 border-t border-ds-line-soft bg-ds-surface-muted px-5 py-3.5">
        <span className="text-ds-xs text-ds-subtle">
          Kima RH · {version ?? 'versão desconhecida'}
        </span>
        {supported && (
          <div className="flex items-center gap-2.5">
            <DsButton variant="secondary" size="md" onClick={handleCheck} disabled={busy}>
              <RefreshCw className={phase === 'checking' ? 'h-3.5 w-3.5 animate-spin' : 'h-3.5 w-3.5'} />
              Procurar atualizações
            </DsButton>
            {phase === 'available' && (
              <DsButton variant="primary" size="md" onClick={handleInstall}>
                <Download className="h-3.5 w-3.5" />
                Instalar e reiniciar
              </DsButton>
            )}
          </div>
        )}
      </div>
    </DsCard>
  );
}
