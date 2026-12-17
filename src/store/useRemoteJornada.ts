import { useEffect, useRef } from 'react';
import type { Dispatch, SetStateAction } from 'react';
import { toast } from 'sonner';
import type { AppState } from '../lib/appState';
import { isOwnOrigin, subscribeToCollection } from '../lib/supabase/realtime';
import type { RealtimeCollection } from '../lib/supabase/realtime';
import {
  loadJornadaSnapshot,
  pushJornadaRecord,
  softDeleteJornada,
  type JornadaCollection,
  type JornadaSnapshot,
} from '../lib/supabase/jornadaRepository';

type JornadaKey = keyof JornadaSnapshot;
type JornadaIndex = Record<JornadaKey, Map<string, string>>;

const KEYS: JornadaKey[] = [
  'attendance',
  'leaveRequests',
  'shifts',
  'shiftAssignments',
  'events',
];

const COLLECTION: Record<JornadaKey, JornadaCollection> = {
  attendance: 'attendance_records',
  leaveRequests: 'leave_requests',
  shifts: 'shifts',
  shiftAssignments: 'shift_assignments',
  events: 'events',
};

const remoteEnabled = Boolean(
  Boolean(import.meta.env.NEXT_PUBLIC_SUPABASE_URL?.trim() || import.meta.env.VITE_SUPABASE_URL?.trim()) && Boolean(import.meta.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim() || import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim())
);

const stableStringify = (value: unknown): string => {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    return `{${Object.keys(record)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${stableStringify(record[key])}`)
      .join(',')}}`;
  }
  return JSON.stringify(value);
};

const pickJornada = (snapshot: AppState): JornadaSnapshot => ({
  attendance: snapshot.attendance,
  leaveRequests: snapshot.leaveRequests,
  shifts: snapshot.shifts,
  shiftAssignments: snapshot.shiftAssignments,
  events: snapshot.events,
});

const indexOf = (jornada: JornadaSnapshot): JornadaIndex => {
  const index = {} as JornadaIndex;
  for (const key of KEYS) {
    index[key] = new Map(
      jornada[key].map((item) => [item.id, stableStringify(item)] as const)
    );
  }
  return index;
};

const isRemoteEmpty = (remote: JornadaSnapshot) =>
  KEYS.every((key) => remote[key].length === 0);

interface InitialReconcile {
  merged: JornadaSnapshot;
  localOnly: JornadaSnapshot;
}

const reconcileInitial = (
  local: JornadaSnapshot,
  remote: JornadaSnapshot
): InitialReconcile => {
  const merged = {} as JornadaSnapshot;
  const localOnly = {} as JornadaSnapshot;
  const mergedArrays = merged as unknown as Record<JornadaKey, unknown[]>;
  const localOnlyArrays = localOnly as unknown as Record<JornadaKey, unknown[]>;
  const localArrays = local as unknown as Record<JornadaKey, unknown[]>;
  const remoteArrays = remote as unknown as Record<JornadaKey, unknown[]>;

  if (isRemoteEmpty(remote)) {
    for (const key of KEYS) {
      mergedArrays[key] = [...localArrays[key]];
      localOnlyArrays[key] = [...localArrays[key]];
    }
    return { merged, localOnly };
  }

  for (const key of KEYS) {
    const remoteIds = new Set(
      remoteArrays[key].map((item) => (item as { id: string }).id)
    );
    const extra = localArrays[key].filter(
      (item) => !remoteIds.has((item as { id: string }).id)
    );
    mergedArrays[key] = [...remoteArrays[key], ...extra];
    localOnlyArrays[key] = extra;
  }

  return { merged, localOnly };
};

interface RemoteApply {
  next: JornadaSnapshot;
  changed: boolean;
}

const applyRemoteChanges = (
  local: JornadaSnapshot,
  previousRemote: JornadaSnapshot,
  remote: JornadaSnapshot
): RemoteApply => {
  const next = {} as JornadaSnapshot;
  const nextArrays = next as unknown as Record<JornadaKey, unknown[]>;
  let changed = false;

  for (const key of KEYS) {
    const previousById = new Map(previousRemote[key].map((item) => [item.id, item]));
    const remoteById = new Map(remote[key].map((item) => [item.id, item]));
    const result: unknown[] = [];

    for (const item of local[key]) {
      const remoteItem = remoteById.get(item.id);
      if (!remoteItem) {
        result.push(item);
        continue;
      }

      const remoteJson = stableStringify(remoteItem);
      const previous = previousById.get(item.id);
      const remoteChanged = !previous || stableStringify(previous) !== remoteJson;
      const localJson = stableStringify(item);

      if (remoteChanged && localJson !== remoteJson) {
        result.push(remoteItem);
        changed = true;
      } else {
        result.push(item);
      }
    }

    const localIds = new Set(local[key].map((item) => item.id));
    for (const remoteItem of remote[key]) {
      if (localIds.has(remoteItem.id)) continue;
      const previous = previousById.get(remoteItem.id);
      if (!previous || stableStringify(previous) !== stableStringify(remoteItem)) {
        result.push(remoteItem);
        changed = true;
      }
    }

    const remoteIds = new Set(remote[key].map((item) => item.id));
    for (const item of local[key]) {
      if (!remoteIds.has(item.id) && previousById.has(item.id)) {
        changed = true;
      }
    }

    nextArrays[key] = result.filter(
      (item) =>
        remoteIds.has((item as { id: string }).id) ||
        !previousById.has((item as { id: string }).id)
    );
  }

  return { next, changed };
};

const diffLocal = (baseline: JornadaIndex, current: JornadaSnapshot) => {
  const pushes: { collection: JornadaCollection; record: unknown }[] = [];
  const deletes: { collection: JornadaCollection; id: string }[] = [];

  for (const key of KEYS) {
    const currentById = new Map(current[key].map((item) => [item.id, item]));
    const nextIndex = new Map<string, string>();

    for (const [id, item] of currentById) {
      const json = stableStringify(item);
      nextIndex.set(id, json);
      if (baseline[key].get(id) !== json) {
        pushes.push({ collection: COLLECTION[key], record: item });
      }
    }

    for (const id of baseline[key].keys()) {
      if (!nextIndex.has(id)) {
        deletes.push({ collection: COLLECTION[key], id });
      }
    }
  }

  return { pushes, deletes };
};

interface RemoteJornadaOptions {
  ready: boolean;
  snapshot: AppState;
  setSnapshot: Dispatch<SetStateAction<AppState>>;
}

/**
 * Mantém a jornada do desktop alinhada com a BD Supabase usada pelo mobile.
 * O pull aplica apenas alterações remotas, preservando edições locais ainda
 * por enviar; o push envia diferenças locais (incluindo eliminações).
 */
export function useRemoteJornada({ ready, snapshot, setSnapshot }: RemoteJornadaOptions) {
  const snapshotRef = useRef(snapshot);
  snapshotRef.current = snapshot;

  const baselineRef = useRef<JornadaIndex | null>(null);
  const remoteBaselineRef = useRef<JornadaSnapshot | null>(null);
  const initialisedRef = useRef(false);
  const pendingPushesRef = useRef(0);
  const queueRef = useRef<Promise<void>>(Promise.resolve());
  const loggedErrorRef = useRef(false);
  // Envio falhado: o baseline é reposto e o pull tenta publicar outra vez,
  // em vez de marcar os registos como sincronizados.
  const failedPushRef = useRef(false);

  const logSyncError = (error: unknown) => {
    if (loggedErrorRef.current) return;
    loggedErrorRef.current = true;
    console.warn('[Kima RH] sincronização da jornada indisponível.', error);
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
        const remote = await loadJornadaSnapshot();
        if (cancelled) return;

        const local = pickJornada(snapshotRef.current);
        const { merged, localOnly } = reconcileInitial(local, remote);

        baselineRef.current = indexOf(merged);
        remoteBaselineRef.current = remote;
        initialisedRef.current = true;
        loggedErrorRef.current = false;

        setSnapshot((prev) => ({ ...prev, ...merged }));

        const pushes = KEYS.flatMap((key) =>
          localOnly[key].map((record) => ({ collection: COLLECTION[key], record }))
        );

        if (pushes.length > 0) {
          pendingPushesRef.current += 1;
          queueRef.current = queueRef.current
            .then(async () => {
              await Promise.all(
                pushes.map(({ collection, record }) =>
                  pushJornadaRecord(collection, record)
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

        // Sem leitura remota, publica o que existe localmente: sem isto, uma
        // falha de leitura impedia qualquer escrita e os dados ficavam para
        // sempre presos neste dispositivo (initialisedRef a false bloqueava
        // também o envio de alterações seguintes).
        const local = pickJornada(snapshotRef.current);
        baselineRef.current = indexOf({
          attendance: [],
          leaveRequests: [],
          shifts: [],
          shiftAssignments: [],
          events: [],
        });
        // Baseline remota vazia: o primeiro pull com sucesso funde o que
        // existir no servidor em vez de apenas registar a fotografia.
        remoteBaselineRef.current = {
          attendance: [],
          leaveRequests: [],
          shifts: [],
          shiftAssignments: [],
          events: [],
        };
        initialisedRef.current = true;

        const pushes = KEYS.flatMap((key) =>
          local[key].map((record) => ({ collection: COLLECTION[key], record }))
        );

        if (pushes.length > 0) {
          pendingPushesRef.current += 1;
          queueRef.current = queueRef.current
            .then(async () => {
              await Promise.all(
                pushes.map(({ collection, record }) =>
                  pushJornadaRecord(collection, record)
                )
              );
            })
            .catch((pushError) => {
              failedPushRef.current = true;
              logSyncError(pushError);
            })
            .finally(() => {
              pendingPushesRef.current -= 1;
            });
        }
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

    const current = pickJornada(snapshot);
    const { pushes, deletes } = diffLocal(baseline, current);
    if (pushes.length === 0 && deletes.length === 0) return;

    const previousBaseline = baseline;
    baselineRef.current = indexOf(current);
    pendingPushesRef.current += 1;

    queueRef.current = queueRef.current
      .then(async () => {
        await Promise.all(
          pushes.map(({ collection, record }) =>
            pushJornadaRecord(collection, record as never)
          )
        );
        await Promise.all(
          deletes.map(({ collection, id }) => softDeleteJornada(collection, id))
        );
      })
      .catch((error) => {
        // Volta ao estado anterior: o envio é tentado de novo no próximo pull
        // em vez de os registos ficarem marcados como sincronizados.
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

    const pull = async (force = false) => {
      if (!initialisedRef.current) return;
      if (pendingPushesRef.current > 0) return;
      if (!force && typeof document !== 'undefined' && document.visibilityState !== 'visible') {
        return;
      }

      try {
        const remote = await loadJornadaSnapshot();
        const previousRemote = remoteBaselineRef.current;
        if (!previousRemote) {
          remoteBaselineRef.current = remote;
          return;
        }

        const local = pickJornada(snapshotRef.current);
        const baseline = baselineRef.current;
        if (!baseline) return;

        // Se existirem alterações locais por enviar, espera pelo push para não
        // as sobrepor com uma versão remota mais antiga.
        const pending = diffLocal(baseline, local);

        // Depois de um envio falhado, tenta publicar de novo o que ficou
        // pendente em vez de aceitar o remoto (que não tem estas alterações).
        if (
          failedPushRef.current &&
          (pending.pushes.length > 0 || pending.deletes.length > 0)
        ) {
          const previousBaseline = baseline;
          baselineRef.current = indexOf(local);
          pendingPushesRef.current += 1;
          queueRef.current = queueRef.current
            .then(async () => {
              await Promise.all(
                pending.pushes.map(({ collection, record }) =>
                  pushJornadaRecord(collection, record as never)
                )
              );
              await Promise.all(
                pending.deletes.map(({ collection, id }) => softDeleteJornada(collection, id))
              );
              failedPushRef.current = false;
              loggedErrorRef.current = false;
            })
            .catch((error) => {
              baselineRef.current = previousBaseline;
              logSyncError(error);
            })
            .finally(() => {
              pendingPushesRef.current -= 1;
            });
          return;
        }

        if (pending.pushes.length > 0 || pending.deletes.length > 0) return;

        const { next, changed } = applyRemoteChanges(local, previousRemote, remote);
        remoteBaselineRef.current = remote;
        loggedErrorRef.current = false;
        failedPushRef.current = false;

        if (!changed) return;

        baselineRef.current = indexOf(next);
        setSnapshot((prev) => ({ ...prev, ...next }));
      } catch (error) {
        logSyncError(error);
      }
    };

    const onVisible = () => {
      if (document.visibilityState === 'visible') void pull();
    };
    const onFocus = () => void pull(true);

    const interval = window.setInterval(() => void pull(), 15000);
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisible);

    // Realtime: qualquer alteração remota dispara um pull imediato, mesmo com
    // a janela em segundo plano. O debounce agrupa rajadas de eventos.
    let timer: number | undefined;
    const schedule = () => {
      if (timer) window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        timer = undefined;
        void pull(true);
      }, 800);
    };

    const notify = (
      collection: RealtimeCollection,
      action: string,
      payload: Record<string, unknown>
    ) => {
      if (action === 'delete') return;

      if (
        collection === 'leave_requests' &&
        action === 'create' &&
        (payload.status ?? 'Pendente') === 'Pendente'
      ) {
        toast('Novo pedido de licença', {
          description: `${String(payload.employee ?? 'Colaborador')} — ${String(
            payload.type ?? 'Licença'
          )}`,
          duration: 8000,
        });
      }

      if (collection === 'events' && action === 'create') {
        const date = String(payload.date ?? '').slice(0, 10);
        toast('Novo evento', {
          description: `${String(payload.title ?? 'Evento')}${date ? ` · ${date}` : ''}`,
          duration: 8000,
        });
      }
    };

    const unsubscribers = (Object.keys(COLLECTION) as JornadaKey[]).map((key) =>
      subscribeToCollection(COLLECTION[key], (event) => {
        // Eco do push deste desktop: nada mudou do lado remoto.
        if (isOwnOrigin(event.payload)) return;
        notify(COLLECTION[key], event.action, event.payload);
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
