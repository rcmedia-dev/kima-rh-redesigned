import { useEffect, useRef } from 'react';
import type { Dispatch, SetStateAction } from 'react';
import type { DomainSnapshot } from '../lib/db/snapshot';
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

const markerKeyFor = (tenantId: string) => `kima-rh-payroll-rules-synced:${tenantId}`;

const readMarker = (tenantId: string): string | null => {
  try {
    return window.localStorage.getItem(markerKeyFor(tenantId));
  } catch {
    return null;
  }
};

const writeMarker = (tenantId: string, json: string) => {
  try {
    window.localStorage.setItem(markerKeyFor(tenantId), json);
  } catch {
    // Sem armazenamento local: a próxima sessão volta a reconciliar.
  }
};

interface RemotePayrollRulesOptions {
  ready: boolean;
  snapshot: DomainSnapshot;
  setSnapshot: Dispatch<SetStateAction<DomainSnapshot>>;
  tenantId: string;
  /** O dispositivo já tinha dados próprios antes de sincronizar. */
  hadLocalData: boolean;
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
  hadLocalData,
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
        const marker = readMarker(tenantId);

        // Publica as regras locais quando ainda não há remoto, quando este
        // dispositivo já tinha dados e nunca sincronizou, ou quando houve
        // alterações locais desde a última sincronização.
        let rules: PayrollRulesConfig = local;
        let push = false;

        if (!remote || !remoteJson) {
          push = true;
        } else if (remoteJson !== localJson) {
          if (!hadLocalData || marker === localJson) {
            rules = remote;
          } else {
            push = true;
          }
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
              writeMarker(tenantId, json);
            },
            () => {
              baselineRef.current = '';
            }
          );
        } else if (remote && !push) {
          writeMarker(tenantId, json);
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
            writeMarker(tenantId, localJson);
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
  }, [ready, setSnapshot, tenantId, hadLocalData]);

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
        writeMarker(tenantId, json);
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
            writeMarker(tenantId, localJson);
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
        writeMarker(tenantId, remoteJson);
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
