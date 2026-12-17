import { useEffect, useRef } from 'react';
import type { Dispatch, SetStateAction } from 'react';
import type { AppState } from '../lib/appState';
import type { PayrollRulesConfig } from '../lib/payroll/types';
import {
  loadRemotePayrollRules,
  pushPayrollRules,
} from '../lib/supabase/payrollRulesRepository';
import { isOwnOrigin, subscribeToCollection } from '../lib/supabase/realtime';

const remoteEnabled = Boolean(
  Boolean(import.meta.env.NEXT_PUBLIC_SUPABASE_URL?.trim() || import.meta.env.VITE_SUPABASE_URL?.trim()) && Boolean(import.meta.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim() || import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim())
);

/** JSON estável para comparar versões e excepções. */
const stableStringify = (value: unknown): string => {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    return `{${Object.keys(record)
      .filter((key) => record[key] !== undefined)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${stableStringify(record[key])}`)
      .join(',')}}`;
  }
  return JSON.stringify(value) ?? 'undefined';
};

interface RemotePayrollRulesOptions {
  ready: boolean;
  snapshot: AppState;
  setSnapshot: Dispatch<SetStateAction<AppState>>;
  tenantId: string;
}

/**
 * Sincroniza versões e excepções do motor salarial (IRT/INSS/atrasos/faltas).
 *
 * As regras são publicadas como um documento JSON por tenant. No arranque,
 * um dispositivo sem dados adota as regras do servidor; um dispositivo com
 * dados próprios publica as suas na primeira sincronização. Depois disso, um
 * marcador local distingue alterações locais de uma versão remota mais recente.
 */
export function useRemotePayrollRules({
  ready,
  snapshot,
  setSnapshot,
  tenantId,
}: RemotePayrollRulesOptions) {
  const snapshotRef = useRef(snapshot);
  snapshotRef.current = snapshot;

  const baselineRef = useRef<string | null>(null);
  const initialisedRef = useRef(false);
  const pendingRef = useRef(0);
  const queueRef = useRef<Promise<void>>(Promise.resolve());
  const loggedErrorRef = useRef(false);
  const failedRef = useRef(false);

  const logSyncError = (error: unknown) => {
    if (loggedErrorRef.current) return;
    loggedErrorRef.current = true;
    console.warn('[Kima RH] sincronização das regras salariais falhou.', error);
  };

  const enqueue = (work: () => Promise<void>, onError?: () => void) => {
    pendingRef.current += 1;
    queueRef.current = queueRef.current
      .then(work)
      .catch((error) => {
        onError?.();
        failedRef.current = true;
        logSyncError(error);
      })
      .finally(() => {
        pendingRef.current -= 1;
      });
  };

  useEffect(() => {
    if (!ready || !remoteEnabled) return;

    let cancelled = false;

    (async () => {
      try {
        const remote = await loadRemotePayrollRules();
        if (cancelled) return;

        const local = snapshotRef.current.payrollRules;
        const localJson = stableStringify(local);
        const remoteJson = remote ? stableStringify(remote) : null;

        // Sem snapshot local, o estado inicial só tem os defaults: o remoto
        // vence sempre no arranque. Sem remoto, publica os defaults.
        let rules: PayrollRulesConfig = local;
        let push = false;

        if (!remote || !remoteJson) {
          push = true;
        } else if (remoteJson !== localJson) {
          rules = remote;
        }

        const json = stableStringify(rules);
        baselineRef.current = json;
        initialisedRef.current = true;
        loggedErrorRef.current = false;

        if (rules !== local) setSnapshot((prev) => ({ ...prev, payrollRules: rules }));

        if (push) {
          enqueue(
            async () => {
              await pushPayrollRules(rules);
            },
            () => {
              baselineRef.current = '';
            }
          );
        }
      } catch (error) {
        logSyncError(error);
        if (cancelled) return;

        const localJson = stableStringify(snapshotRef.current.payrollRules);
        baselineRef.current = localJson;
        initialisedRef.current = true;

        enqueue(
          async () => {
            await pushPayrollRules(snapshotRef.current.payrollRules);
          },
          () => {
            baselineRef.current = '';
          }
        );
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [ready, setSnapshot, tenantId]);

  useEffect(() => {
    if (!initialisedRef.current || !remoteEnabled) return;

    const baseline = baselineRef.current;
    if (baseline === null) return;

    const json = stableStringify(snapshot.payrollRules);
    if (baseline === json) return;

    const previous = baseline;
    baselineRef.current = json;

    enqueue(
      async () => {
        await pushPayrollRules(snapshot.payrollRules);
      },
      () => {
        baselineRef.current = previous;
      }
    );
  }, [snapshot.payrollRules, tenantId]);

  useEffect(() => {
    if (!ready || !remoteEnabled) return;

    const pull = async () => {
      if (!initialisedRef.current) return;
      if (pendingRef.current > 0) return;
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;

      const local = snapshotRef.current.payrollRules;
      const localJson = stableStringify(local);
      const baseline = baselineRef.current;
      if (baseline === null) return;

      const pending = baseline !== localJson;

      // Depois de uma falha, tenta publicar de novo antes de aceitar o remoto.
      if (failedRef.current && pending) {
        const previous = baseline;
        baselineRef.current = localJson;
        enqueue(
          async () => {
            await pushPayrollRules(snapshotRef.current.payrollRules);
          },
          () => {
            baselineRef.current = previous;
          }
        );
        return;
      }

      if (pending) return;

      try {
        const remote = await loadRemotePayrollRules();
        const remoteJson = remote ? stableStringify(remote) : null;
        if (!remote || !remoteJson || remoteJson === localJson) return;

        loggedErrorRef.current = false;
        failedRef.current = false;
        baselineRef.current = remoteJson;
        setSnapshot((prev) => ({ ...prev, payrollRules: remote }));
      } catch (error) {
        logSyncError(error);
      }
    };

    const onVisible = () => {
      if (document.visibilityState === 'visible') void pull();
    };
    const onFocus = () => void pull();

    const interval = window.setInterval(() => void pull(), 15000);
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisible);

    let timer: number | undefined;
    const schedule = () => {
      if (timer) window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        timer = undefined;
        void pull();
      }, 800);
    };

    const unsubscribe = subscribeToCollection('payroll_rules', (event) => {
      if (isOwnOrigin(event.payload)) return;
      schedule();
    });

    return () => {
      window.clearInterval(interval);
      if (timer) window.clearTimeout(timer);
      unsubscribe();
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [ready, setSnapshot, tenantId]);
}
