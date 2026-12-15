import { useEffect, useRef } from 'react';
import type { Dispatch, SetStateAction } from 'react';
import type { ActivityEntry } from '../mockData';
import type { DomainSnapshot } from '../lib/db/snapshot';
import {
  ACTIVITY_LIMIT,
  loadRemoteActivity,
  pushActivity,
} from '../lib/supabase/activityRepository';
import { isOwnOrigin, subscribeToCollection } from '../lib/supabase/realtime';

const remoteEnabled = Boolean(
  Boolean(import.meta.env.NEXT_PUBLIC_SUPABASE_URL?.trim() || import.meta.env.VITE_SUPABASE_URL?.trim()) && Boolean(import.meta.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim() || import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim())
);

const sortActivity = (entries: ActivityEntry[]) =>
  [...entries].sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));

const mergeActivity = (local: ActivityEntry[], remote: ActivityEntry[]) => {
  const localIds = new Set(local.map((entry) => entry.id));
  const extra = remote.filter((entry) => !localIds.has(entry.id));
  if (extra.length === 0) return null;
  return sortActivity([...local, ...extra]);
};

interface RemoteActivityOptions {
  ready: boolean;
  snapshot: DomainSnapshot;
  setSnapshot: Dispatch<SetStateAction<DomainSnapshot>>;
}

/**
 * Sincroniza o registo de atividade (auditoria) entre dispositivos.
 *
 * Os registos são imutáveis e apenas acrescentados: o merge é por ID, sem
 * conflitos. Entradas locais ainda não publicadas são enviadas no arranque e
 * novamente em cada pull (auto-recuperação de falhas de rede).
 */
export function useRemoteActivity({ ready, snapshot, setSnapshot }: RemoteActivityOptions) {
  const snapshotRef = useRef(snapshot);
  snapshotRef.current = snapshot;

  const publishedRef = useRef<Set<string>>(new Set());
  const pendingRef = useRef(0);
  const queueRef = useRef<Promise<void>>(Promise.resolve());
  const loggedErrorRef = useRef(false);
  const initialisedRef = useRef(false);

  const logSyncError = (error: unknown) => {
    if (loggedErrorRef.current) return;
    loggedErrorRef.current = true;
    console.warn('[Kima RH] sincronização do registo de atividade falhou.', error);
  };

  const pushEntries = (entries: ActivityEntry[]) => {
    if (entries.length === 0) return;

    for (const entry of entries) publishedRef.current.add(entry.id);
    pendingRef.current += 1;
    queueRef.current = queueRef.current
      .then(async () => {
        await Promise.all(entries.map((entry) => pushActivity(entry)));
        loggedErrorRef.current = false;
      })
      .catch((error) => {
        // Remove da lista de publicados para nova tentativa no próximo pull.
        for (const entry of entries) publishedRef.current.delete(entry.id);
        logSyncError(error);
      })
      .finally(() => {
        pendingRef.current -= 1;
      });
  };

  /** Entradas locais que o servidor ainda não tem (respeita o limite do pull). */
  const missingLocally = (remote: ActivityEntry[]): ActivityEntry[] => {
    const remoteIds = new Set(remote.map((entry) => entry.id));
    const cutoff =
      remote.length >= ACTIVITY_LIMIT ? remote[remote.length - 1]?.at ?? null : null;

    return snapshotRef.current.activity.filter(
      (entry) =>
        !remoteIds.has(entry.id) &&
        !publishedRef.current.has(entry.id) &&
        (!cutoff || entry.at >= cutoff)
    );
  };

  useEffect(() => {
    if (!ready || !remoteEnabled) return;

    let cancelled = false;

    (async () => {
      try {
        const remote = await loadRemoteActivity();
        if (cancelled) return;

        for (const entry of remote) publishedRef.current.add(entry.id);
        initialisedRef.current = true;
        loggedErrorRef.current = false;

        const merged = mergeActivity(snapshotRef.current.activity, remote);
        if (merged) setSnapshot((prev) => ({ ...prev, activity: merged }));

        pushEntries(missingLocally(remote));
      } catch (error) {
        // Deixa o pull seguinte tentar de novo; nada é perdido localmente.
        initialisedRef.current = true;
        logSyncError(error);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [ready, setSnapshot]);

  useEffect(() => {
    if (!initialisedRef.current || !remoteEnabled) return;

    const unpublished = snapshot.activity.filter(
      (entry) => !publishedRef.current.has(entry.id)
    );
    pushEntries(unpublished);
  }, [snapshot.activity]);

  useEffect(() => {
    if (!ready || !remoteEnabled) return;

    const pull = async () => {
      if (!initialisedRef.current) return;
      if (pendingRef.current > 0) return;
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;

      try {
        const remote = await loadRemoteActivity();
        for (const entry of remote) publishedRef.current.add(entry.id);
        loggedErrorRef.current = false;

        const merged = mergeActivity(snapshotRef.current.activity, remote);
        if (merged) setSnapshot((prev) => ({ ...prev, activity: merged }));

        pushEntries(missingLocally(remote));
      } catch (error) {
        logSyncError(error);
      }
    };

    const onVisible = () => {
      if (document.visibilityState === 'visible') void pull();
    };
    const onFocus = () => void pull();

    const interval = window.setInterval(() => void pull(), 20000);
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

    const unsubscribe = subscribeToCollection('activity', (event) => {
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
  }, [ready, setSnapshot]);
}
