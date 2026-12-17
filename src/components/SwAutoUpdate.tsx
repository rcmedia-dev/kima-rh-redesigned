import { useEffect, useRef } from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';

/**
 * Regista o service worker e aplica as novas versões automaticamente,
 * sem qualquer aviso visível ao utilizador.
 * Verifica se há versão nova quando a app volta ao primeiro plano.
 */
export function SwAutoUpdate() {
  const registrationRef = useRef<ServiceWorkerRegistration | null>(null);

  const {
    needRefresh: [needRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(_swUrl, registration) {
      registrationRef.current = registration ?? null;
    },
  });

  // Nova versão detetada: aplicar e recarregar, sem mostrar nada.
  useEffect(() => {
    if (needRefresh) {
      void updateServiceWorker(true);
    }
  }, [needRefresh, updateServiceWorker]);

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

  return null;
}
