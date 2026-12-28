import { useCallback, useEffect, useState } from 'react';
import {
  findEmployee,
  getAttendancePointSettings,
} from './supabase/repository';
import type { AuthSession } from './session';
import {
  DEFAULT_ATTENDANCE_POINT_SETTINGS,
  type AttendancePointSettings,
} from './types';

export interface PortalMeta {
  loading: boolean;
  hasEmployee: boolean;
  pointSettings: AttendancePointSettings;
}

/**
 * Informação leve para decidir o menu pessoal (existência de colaborador
 * ligado à conta e se o registo de ponto está ativo) sem carregar todo o
 * portal no shell da aplicação.
 */
export function usePortalMeta(session: AuthSession | null): PortalMeta {
  const [state, setState] = useState<PortalMeta>({
    loading: true,
    hasEmployee: false,
    pointSettings: DEFAULT_ATTENDANCE_POINT_SETTINGS,
  });

  const load = useCallback(
    async (options?: { silent?: boolean }) => {
      if (!session) {
        setState({
          loading: false,
          hasEmployee: false,
          pointSettings: DEFAULT_ATTENDANCE_POINT_SETTINGS,
        });
        return;
      }

      if (!options?.silent) {
        setState((prev) => ({ ...prev, loading: true }));
      }

      try {
        const [employee, pointSettings] = await Promise.all([
          findEmployee(session).catch(() => null),
          getAttendancePointSettings().catch(() => DEFAULT_ATTENDANCE_POINT_SETTINGS),
        ]);

        setState({
          loading: false,
          hasEmployee: Boolean(employee),
          pointSettings,
        });
      } catch {
        setState((prev) => ({ ...prev, loading: false }));
      }
    },
    [session?.userId, session?.email, session?.name, session?.tenantId]
  );

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible') void load({ silent: true });
    };
    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') void load({ silent: true });
    }, 20000);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [load]);

  return state;
}
