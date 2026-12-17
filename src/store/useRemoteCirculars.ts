import { useEffect, useRef } from 'react';
import type { Dispatch, SetStateAction } from 'react';
import { toast } from 'sonner';
import type { Circular } from '../mockData';
import type { AppState } from '../lib/appState';
import { isOwnOrigin, subscribeToCollection } from '../lib/supabase/realtime';
import {
  loadCirculars,
  pushCircular,
  softDeleteCircular,
} from '../lib/supabase/circularsRepository';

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

const indexOf = (circulars: Circular[]) =>
  new Map(circulars.map((item) => [item.id, stableStringify(item)] as const));

const reconcileInitial = (local: Circular[], remote: Circular[]) => {
  if (remote.length === 0) {
    return { merged: [...local], localOnly: [...local] };
  }

  const remoteIds = new Set(remote.map((item) => item.id));
  const extra = local.filter((item) => !remoteIds.has(item.id));
  return { merged: [...remote, ...extra], localOnly: extra };
};

const applyRemoteChanges = (
  local: Circular[],
  previousRemote: Circular[],
  remote: Circular[]
) => {
  const previousById = new Map(previousRemote.map((item) => [item.id, item]));
  const remoteById = new Map(remote.map((item) => [item.id, item]));
  const localIds = new Set(local.map((item) => item.id));
  const result: Circular[] = [];
  let changed = false;

  for (const item of local) {
    const remoteItem = remoteById.get(item.id);
    if (!remoteItem) {
      if (previousById.has(item.id)) {
        changed = true;
      } else {
        result.push(item);
      }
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

  for (const remoteItem of remote) {
    if (localIds.has(remoteItem.id)) continue;
    const previous = previousById.get(remoteItem.id);
    if (!previous || stableStringify(previous) !== stableStringify(remoteItem)) {
      result.push(remoteItem);
      changed = true;
    }
  }

  return { next: result, changed };
};

const diffLocal = (baseline: Map<string, string>, current: Circular[]) => {
  const pushes: Circular[] = [];
  const deletes: string[] = [];
  const currentById = new Map(current.map((item) => [item.id, item]));
  const nextIndex = new Map<string, string>();

  for (const [id, item] of currentById) {
    const json = stableStringify(item);
    nextIndex.set(id, json);
    if (baseline.get(id) !== json) pushes.push(item);
  }

  for (const id of baseline.keys()) {
    if (!nextIndex.has(id)) deletes.push(id);
  }

  return { pushes, deletes };
};

interface RemoteCircularsOptions {
  ready: boolean;
  snapshot: AppState;
  setSnapshot: Dispatch<SetStateAction<AppState>>;
}

/**
 * Sincroniza os comunicados com a BD Supabase usada pelo mobile.
 * Tem um poll próprio (60s) para não misturar HTML longo com a Jornada.
 */
export function useRemoteCirculars({ ready, snapshot, setSnapshot }: RemoteCircularsOptions) {
  const snapshotRef = useRef(snapshot);
  snapshotRef.current = snapshot;

  const baselineRef = useRef<Map<string, string> | null>(null);
  const remoteBaselineRef = useRef<Circular[] | null>(null);
  const initialisedRef = useRef(false);
  const pendingPushesRef = useRef(0);
  const queueRef = useRef<Promise<void>>(Promise.resolve());
  const loggedErrorRef = useRef(false);
  // Envio falhado: o baseline é reposto e o pull tenta publicar outra vez,
  // em vez de os comunicados ficarem marcados como sincronizados.
  const failedPushRef = useRef(false);

  const logSyncError = (error: unknown) => {
    if (loggedErrorRef.current) return;
    loggedErrorRef.current = true;
    console.warn('[Kima RH] sincronização dos comunicados indisponível.', error);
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
        const remote = await loadCirculars();
        if (cancelled) return;

        const local = snapshotRef.current.circulars;
        const { merged, localOnly } = reconcileInitial(local, remote);

        baselineRef.current = indexOf(merged);
        remoteBaselineRef.current = remote;
        initialisedRef.current = true;
        loggedErrorRef.current = false;

        setSnapshot((prev) => ({ ...prev, circulars: merged }));

        if (localOnly.length > 0) {
          pendingPushesRef.current += 1;
          queueRef.current = queueRef.current
            .then(async () => {
              await Promise.all(localOnly.map((circular) => pushCircular(circular)));
            })
            .catch((error) => {
              // Deixa os comunicados locais como pendentes para nova tentativa.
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
        // sempre presos neste dispositivo.
        const local = snapshotRef.current.circulars;
        baselineRef.current = indexOf(local);
        // Baseline remota vazia: o primeiro pull com sucesso funde o que
        // existir no servidor em vez de apenas registar a fotografia.
        remoteBaselineRef.current = [];
        initialisedRef.current = true;

        if (local.length > 0) {
          pendingPushesRef.current += 1;
          queueRef.current = queueRef.current
            .then(async () => {
              await Promise.all(local.map((circular) => pushCircular(circular)));
            })
            .catch((pushError) => {
              baselineRef.current = indexOf([]);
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

    const current = snapshot.circulars;
    const { pushes, deletes } = diffLocal(baseline, current);
    if (pushes.length === 0 && deletes.length === 0) return;

    const previousBaseline = baseline;
    baselineRef.current = indexOf(current);
    pendingPushesRef.current += 1;

    queueRef.current = queueRef.current
      .then(async () => {
        await Promise.all(pushes.map((circular) => pushCircular(circular)));
        await Promise.all(deletes.map((id) => softDeleteCircular(id)));
      })
      .catch((error) => {
        // Volta ao estado anterior: o envio é tentado de novo no próximo pull
        // em vez de os comunicados ficarem marcados como sincronizados.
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
        const remote = await loadCirculars();
        const previousRemote = remoteBaselineRef.current;
        if (!previousRemote) {
          remoteBaselineRef.current = remote;
          return;
        }

        const local = snapshotRef.current.circulars;
        const baseline = baselineRef.current;
        if (!baseline) return;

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
              await Promise.all(pending.pushes.map((circular) => pushCircular(circular)));
              await Promise.all(pending.deletes.map((id) => softDeleteCircular(id)));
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
        setSnapshot((prev) => ({ ...prev, circulars: next }));
      } catch (error) {
        logSyncError(error);
      }
    };

    const onVisible = () => {
      if (document.visibilityState === 'visible') void pull();
    };
    const onFocus = () => void pull(true);

    const interval = window.setInterval(() => void pull(), 60000);
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisible);

    // Realtime: comunicados publicados noutro dispositivo entram de imediato.
    let timer: number | undefined;
    const schedule = () => {
      if (timer) window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        timer = undefined;
        void pull(true);
      }, 800);
    };

    const unsubscribe = subscribeToCollection('circulars', (event) => {
      if (isOwnOrigin(event.payload)) return;

      if (event.action === 'create' && event.payload.status === 'Publicado') {
        toast('Novo comunicado', {
          description: String(event.payload.title ?? 'Comunicado interno'),
          duration: 8000,
        });
      }

      schedule();
    });

    return () => {
      window.clearInterval(interval);
      if (timer) window.clearTimeout(timer);
      unsubscribe();
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [ready, setSnapshot]);
}
