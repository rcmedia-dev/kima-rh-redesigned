import { useEffect, useRef } from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';

/**
 * Barra que aparece quando o service worker deteta uma versão nova.
 * Ao tocar em "Actualizar", aplica o novo service worker e recarrega.
 */
export function PwaUpdateBar() {
  const registrationRef = useRef<ServiceWorkerRegistration | null>(null);

  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(_swUrl, registration) {
      registrationRef.current = registration ?? null;
    },
  });

  // Verifica se há versão nova quando o utilizador volta ao site.
  useEffect(() => {
    const check = () => {
      if (document.visibilityState === 'visible') {
        void registrationRef.current?.update().catch(() => {});
      }
    };
    document.addEventListener('visibilitychange', check);
    return () => document.removeEventListener('visibilitychange', check);
  }, []);

  if (!needRefresh) return null;

  return (
    <div className="fixed inset-x-3 bottom-[calc(16px+env(safe-area-inset-bottom))] z-50 mx-auto flex max-w-[480px] items-center gap-3 rounded-ds px-4 py-3 text-ds-on-brand shadow-lg bg-ds-brand">
      <div className="min-w-0 flex-1">
        <p className="text-[13px] font-semibold leading-tight">Nova versão disponível</p>
        <p className="mt-0.5 text-[11px] text-ds-on-brand-soft">Actualize para ver as alterações.</p>
      </div>
      <button
        type="button"
        onClick={() => void updateServiceWorker(true)}
        className="shrink-0 rounded-full bg-white px-3 py-1.5 text-[12px] font-semibold text-ds-brand-ink"
      >
        Actualizar
      </button>
      <button
        type="button"
        onClick={() => setNeedRefresh(false)}
        aria-label="Fechar aviso"
        className="shrink-0 rounded-full p-1.5 text-ds-on-brand-soft hover:bg-white/10"
      >
        ✕
      </button>
    </div>
  );
}
