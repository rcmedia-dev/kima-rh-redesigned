import { useEffect, useRef } from 'react';
import type { Dispatch, SetStateAction } from 'react';
import { toast } from 'sonner';
import type { AppState } from '../lib/appState';
import {
  loadRemoteSnapshot,
  pushEmployee,
  pushPayrollEntry,
  softDeleteRemote,
} from '../lib/supabase/hrRepository';
import { isOwnOrigin, subscribeToCollection } from '../lib/supabase/realtime';

type EmployeeKey = 'employees' | 'payroll';

const KEYS: EmployeeKey[] = ['employees', 'payroll'];

const COLLECTION: Record<EmployeeKey, 'employees' | 'payroll_entries'> = {
  employees: 'employees',
  payroll: 'payroll_entries',
};

const remoteEnabled = Boolean(
  Boolean(import.meta.env.NEXT_PUBLIC_SUPABASE_URL?.trim() || import.meta.env.VITE_SUPABASE_URL?.trim()) && Boolean(import.meta.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim() || import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim())
);

type EmployeeIndex = Record<EmployeeKey, Map<string, string>>;

const stableStringify = (value: unknown): string => {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    return `{${Object.keys(record)
      // Campos ausentes e campos a `undefined` são equivalentes: sem isto, o
      // documento remoto e o registo local nunca comparavam iguais.
      .filter((key) => record[key] !== undefined)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${stableStringify(record[key])}`)
      .join(',')}}`;
  }
  return JSON.stringify(value) ?? 'undefined';
};

const pickEmployees = (snapshot: AppState) => ({
  employees: snapshot.employees,
  payroll: snapshot.payroll,
});

type EmployeesSlice = ReturnType<typeof pickEmployees>;

const indexOf = (slice: EmployeesSlice): EmployeeIndex => ({
  employees: new Map(slice.employees.map((item) => [item.id, stableStringify(item)] as const)),
  payroll: new Map(slice.payroll.map((item) => [item.id, stableStringify(item)] as const)),
});

const isRemoteEmpty = (remote: EmployeesSlice) =>
  remote.employees.length === 0 && remote.payroll.length === 0;

const reconcileInitial = (local: EmployeesSlice, remote: EmployeesSlice) => {
  if (isRemoteEmpty(remote)) {
    return { merged: local, localOnly: local };
  }

  const merged: EmployeesSlice = { employees: [], payroll: [] };
  const localOnly: EmployeesSlice = { employees: [], payroll: [] };

  for (const key of KEYS) {
    const remoteIds = new Set(remote[key].map((item) => item.id));
    const extra = local[key].filter((item) => !remoteIds.has(item.id));
    merged[key] = [...remote[key], ...extra] as never;
    localOnly[key] = extra as never;
  }

  return { merged, localOnly };
};

const diffLocal = (baseline: EmployeeIndex, current: EmployeesSlice) => {
  const pushes: { key: EmployeeKey; record: never }[] = [];
  const deletes: { key: EmployeeKey; id: string }[] = [];

  for (const key of KEYS) {
    const currentById = new Map(current[key].map((item) => [item.id, item]));
    const nextIndex = new Map<string, string>();

    for (const [id, item] of currentById) {
      const json = stableStringify(item);
      nextIndex.set(id, json);
      if (baseline[key].get(id) !== json) {
        pushes.push({ key, record: item as never });
      }
    }

    for (const id of baseline[key].keys()) {
      if (!nextIndex.has(id)) deletes.push({ key, id });
    }
  }

  return { pushes, deletes };
};

interface RemoteEmployeesOptions {
  ready: boolean;
  snapshot: AppState;
  setSnapshot: Dispatch<SetStateAction<AppState>>;
}

/**
 * Sincroniza funcionários e folha com o Supabase.
 *
 * Sem isto, cada dispositivo arrancava apenas com o snapshot local (ou vazio)
 * e os dados criados noutro dispositivo nunca apareciam. O pull é aplicado no
 * arranque e em cada alteração remota; o push envia o que só existe localmente.
 */
export function useRemoteEmployees({ ready, snapshot, setSnapshot }: RemoteEmployeesOptions) {
  const snapshotRef = useRef(snapshot);
  snapshotRef.current = snapshot;

  const baselineRef = useRef<EmployeeIndex | null>(null);
  const initialisedRef = useRef(false);
  const pendingPushesRef = useRef(0);
  const queueRef = useRef<Promise<void>>(Promise.resolve());
  const loggedErrorRef = useRef(false);
  // Se um envio falhar, o pull não pode substituir os dados locais por uma
  // versão remota mais antiga (perderia alterações ainda não publicadas).
  const failedPushRef = useRef(false);

  const logSyncError = (error: unknown) => {
    if (loggedErrorRef.current) return;
    loggedErrorRef.current = true;
    console.warn(
      '[Kima RH] sincronização de funcionários/folha falhou. Verifique a sessão Supabase e as permissões da conta na equipa.',
      error
    );
    toast.error(
      'Falha ao sincronizar com o Supabase. Os dados ficam guardados apenas neste dispositivo e serão reenviados automaticamente.',
      { id: 'kima-sync-error', duration: 10000 }
    );
  };

  useEffect(() => {
    if (!ready || !remoteEnabled) return;

    let cancelled = false;

    (async () => {
      try {
        const remote = await loadRemoteSnapshot();
        if (cancelled) return;

        const local = pickEmployees(snapshotRef.current);
        const { merged, localOnly } = reconcileInitial(local, remote);

        baselineRef.current = indexOf(merged);
        initialisedRef.current = true;
        loggedErrorRef.current = false;

        setSnapshot((prev) => ({ ...prev, ...merged }));

        const pushes = KEYS.flatMap((key) =>
          localOnly[key].map((record) => ({ key, record }))
        );

        if (pushes.length > 0) {
          pendingPushesRef.current += 1;
          queueRef.current = queueRef.current
            .then(async () => {
              await Promise.all(
                pushes.map(({ key, record }) =>
                  key === 'employees'
                    ? pushEmployee(record as never)
                    : pushPayrollEntry(record as never)
                )
              );
            })
            .catch((error) => {
              // Deixa os registos locais como pendentes para nova tentativa.
              baselineRef.current = indexOf(remote);
              failedPushRef.current = true;
              logSyncError(error);
            })
            .finally(() => {
              pendingPushesRef.current -= 1;
            });
        }
      } catch (error) {
        logSyncError(error);
        if (cancelled) return;

        // Mesmo sem conseguir ler o remoto, publica o que existe localmente:
        // sem isto, uma falha de leitura impedia qualquer escrita e os dados
        // ficavam para sempre presos neste dispositivo.
        const local = pickEmployees(snapshotRef.current);
        baselineRef.current = indexOf(local);
        initialisedRef.current = true;

        if (local.employees.length === 0 && local.payroll.length === 0) return;

        pendingPushesRef.current += 1;
        queueRef.current = queueRef.current
          .then(async () => {
            await Promise.all(local.employees.map((employee) => pushEmployee(employee)));
            await Promise.all(local.payroll.map((entry) => pushPayrollEntry(entry)));
          })
          .catch((error) => {
            // Mantém os registos como pendentes para nova tentativa.
            failedPushRef.current = true;
            baselineRef.current = indexOf({ employees: [], payroll: [] });
            logSyncError(error);
          })
          .finally(() => {
            pendingPushesRef.current -= 1;
          });
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [ready, setSnapshot]);

  useEffect(() => {
    if (!initialisedRef.current || !remoteEnabled) return;

    const baseline = baselineRef.current;
    if (!baseline) return;

    const current = pickEmployees(snapshot);
    const { pushes, deletes } = diffLocal(baseline, current);
    if (pushes.length === 0 && deletes.length === 0) return;

    const previousBaseline = baseline;
    baselineRef.current = indexOf(current);
    pendingPushesRef.current += 1;

    queueRef.current = queueRef.current
      .then(async () => {
        await Promise.all(
          pushes.map(({ key, record }) =>
            key === 'employees'
              ? pushEmployee(record as never)
              : pushPayrollEntry(record as never)
          )
        );
        await Promise.all(
          deletes.map(({ key, id }) => softDeleteRemote(COLLECTION[key], id))
        );
      })
      .catch((error) => {
        // Volta ao estado anterior: o pull seguinte não sobrepõe estas
        // alterações e o envio é tentado de novo.
        baselineRef.current = previousBaseline;
        failedPushRef.current = true;
        logSyncError(error);
      })
      .finally(() => {
        pendingPushesRef.current -= 1;
      });
  }, [snapshot]);

  useEffect(() => {
    if (!ready || !remoteEnabled) return;

    const pull = async () => {
      if (!initialisedRef.current) return;
      if (pendingPushesRef.current > 0) return;
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;

      const local = pickEmployees(snapshotRef.current);
      const baseline = baselineRef.current;
      if (!baseline) return;

      const pending = diffLocal(baseline, local);

      // Depois de um envio falhado, tenta publicar de novo o que ficou pendente
      // em vez de aceitar o remoto (que não tem estas alterações).
      if (failedPushRef.current && (pending.pushes.length > 0 || pending.deletes.length > 0)) {
        baselineRef.current = indexOf(local);
        pendingPushesRef.current += 1;
        queueRef.current = queueRef.current
          .then(async () => {
            await Promise.all(
              pending.pushes.map(({ key, record }) =>
                key === 'employees'
                  ? pushEmployee(record as never)
                  : pushPayrollEntry(record as never)
              )
            );
            await Promise.all(
              pending.deletes.map(({ key, id }) => softDeleteRemote(COLLECTION[key], id))
            );
          })
          .catch((error) => {
            baselineRef.current = baseline;
            logSyncError(error);
          })
          .finally(() => {
            pendingPushesRef.current -= 1;
          });
        return;
      }

      // Alterações locais ainda por enviar não podem ser sobrepostas.
      if (pending.pushes.length > 0 || pending.deletes.length > 0) return;

      try {
        const remote = await loadRemoteSnapshot();

        const changed =
          remote.employees.length !== local.employees.length ||
          remote.payroll.length !== local.payroll.length ||
          remote.employees.some((item) => {
            const current = local.employees.find((entry) => entry.id === item.id);
            return !current || stableStringify(current) !== stableStringify(item);
          }) ||
          remote.payroll.some((item) => {
            const current = local.payroll.find((entry) => entry.id === item.id);
            return !current || stableStringify(current) !== stableStringify(item);
          });

        if (!changed) return;

        baselineRef.current = indexOf(remote);
        loggedErrorRef.current = false;
        failedPushRef.current = false;
        setSnapshot((prev) => ({ ...prev, employees: remote.employees, payroll: remote.payroll }));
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

    const unsubscribers = (Object.keys(COLLECTION) as EmployeeKey[]).map((key) =>
      subscribeToCollection(COLLECTION[key], (event) => {
        if (isOwnOrigin(event.payload)) return;
        schedule();
      })
    );

    return () => {
      window.clearInterval(interval);
      if (timer) window.clearTimeout(timer);
      unsubscribers.forEach((unsubscribe) => unsubscribe());
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [ready, setSnapshot]);
}
