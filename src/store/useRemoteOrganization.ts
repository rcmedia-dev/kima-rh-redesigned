import { useEffect, useRef } from 'react';
import type { Dispatch, SetStateAction } from 'react';
import type { CompanySettings, Department, Role } from '../mockData';
import type { DomainSnapshot } from '../lib/db/snapshot';
import {
  loadRemoteOrganization,
  pushCompanySettings,
  pushDepartment,
  pushRole,
  softDeleteOrganization,
} from '../lib/supabase/organizationRepository';
import { isOwnOrigin, subscribeToCollection } from '../lib/supabase/realtime';

type OrgKey = 'departments' | 'roles';

const KEYS: OrgKey[] = ['departments', 'roles'];

const COLLECTION: Record<OrgKey, 'departments' | 'roles'> = {
  departments: 'departments',
  roles: 'roles',
};

const remoteEnabled = Boolean(
  Boolean(import.meta.env.NEXT_PUBLIC_SUPABASE_URL?.trim() || import.meta.env.VITE_SUPABASE_URL?.trim()) && Boolean(import.meta.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim() || import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim())
);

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

const pickOrg = (snapshot: DomainSnapshot) => ({
  departments: snapshot.departments,
  roles: snapshot.roles,
});

type OrgSlice = ReturnType<typeof pickOrg>;
type OrgIndex = Record<OrgKey, Map<string, string>>;

const indexOf = (slice: OrgSlice): OrgIndex => ({
  departments: new Map(slice.departments.map((item) => [item.id, stableStringify(item)] as const)),
  roles: new Map(slice.roles.map((item) => [item.id, stableStringify(item)] as const)),
});

const isRemoteEmpty = (remote: OrgSlice) =>
  remote.departments.length === 0 && remote.roles.length === 0;

const reconcileInitial = (local: OrgSlice, remote: OrgSlice) => {
  if (isRemoteEmpty(remote)) return { merged: local, localOnly: local };

  const merged: OrgSlice = { departments: [], roles: [] };
  const localOnly: OrgSlice = { departments: [], roles: [] };

  for (const key of KEYS) {
    const remoteIds = new Set(remote[key].map((item) => item.id));
    const extra = local[key].filter((item) => !remoteIds.has(item.id));
    merged[key] = [...remote[key], ...extra] as never;
    localOnly[key] = extra as never;
  }

  return { merged, localOnly };
};

const diffLocal = (baseline: OrgIndex, current: OrgSlice) => {
  const pushes: { key: OrgKey; record: never }[] = [];
  const deletes: { key: OrgKey; id: string }[] = [];

  for (const key of KEYS) {
    const currentById = new Map(current[key].map((item) => [item.id, item]));
    const nextIndex = new Map<string, string>();

    for (const [id, item] of currentById) {
      const json = stableStringify(item);
      nextIndex.set(id, json);
      if (baseline[key].get(id) !== json) pushes.push({ key, record: item as never });
    }

    for (const id of baseline[key].keys()) {
      if (!nextIndex.has(id)) deletes.push({ key, id });
    }
  }

  return { pushes, deletes };
};

const settingsKeyFor = (tenantId: string) => `kima-rh-settings-synced:${tenantId}`;

const readMarker = (tenantId: string): string | null => {
  try {
    return window.localStorage.getItem(settingsKeyFor(tenantId));
  } catch {
    return null;
  }
};

const writeMarker = (tenantId: string, json: string) => {
  try {
    window.localStorage.setItem(settingsKeyFor(tenantId), json);
  } catch {
    // Sem armazenamento local: a próxima sessão volta a reconciliar.
  }
};

interface RemoteOrganizationOptions {
  ready: boolean;
  snapshot: DomainSnapshot;
  setSnapshot: Dispatch<SetStateAction<DomainSnapshot>>;
  tenantId: string;
  /** O dispositivo já tinha dados próprios antes de sincronizar. */
  hadLocalData: boolean;
}

/**
 * Sincroniza departamentos, cargos e configurações da empresa.
 *
 * As listas seguem o mesmo padrão de funcionários/folha. As configurações são
 * publicadas no documento do tenant (`settingsJson`); no arranque, um
 * dispositivo sem dados adota as do servidor, e um dispositivo com dados
 * próprios publica os seus na primeira sincronização.
 */
export function useRemoteOrganization({
  ready,
  snapshot,
  setSnapshot,
  tenantId,
  hadLocalData,
}: RemoteOrganizationOptions) {
  const snapshotRef = useRef(snapshot);
  snapshotRef.current = snapshot;

  const baselineRef = useRef<OrgIndex | null>(null);
  const settingsBaselineRef = useRef<string | null>(null);
  const initialisedRef = useRef(false);
  const pendingPushesRef = useRef(0);
  const queueRef = useRef<Promise<void>>(Promise.resolve());
  const loggedErrorRef = useRef(false);
  const failedPushRef = useRef(false);

  const logSyncError = (error: unknown) => {
    if (loggedErrorRef.current) return;
    loggedErrorRef.current = true;
    console.warn('[Kima RH] sincronização de departamentos/cargos/configurações falhou.', error);
  };

  const enqueue = (work: () => Promise<void>, onError?: () => void) => {
    pendingPushesRef.current += 1;
    queueRef.current = queueRef.current
      .then(work)
      .catch((error) => {
        onError?.();
        failedPushRef.current = true;
        logSyncError(error);
      })
      .finally(() => {
        pendingPushesRef.current -= 1;
      });
  };

  useEffect(() => {
    if (!ready || !remoteEnabled) return;

    let cancelled = false;

    (async () => {
      try {
        const remote = await loadRemoteOrganization();
        if (cancelled) return;

        const local = pickOrg(snapshotRef.current);
        const remoteLists: OrgSlice = {
          departments: remote.departments,
          roles: remote.roles,
        };
        const { merged, localOnly } = reconcileInitial(local, remoteLists);
        const localSettings = snapshotRef.current.settings;
        const localJson = stableStringify(localSettings);
        const remoteJson = remote.settings ? stableStringify(remote.settings) : null;
        const marker = readMarker(tenantId);

        // Configurações: adota o servidor quando este dispositivo não tem dados
        // próprios ou quando nada mudou localmente desde a última sincronização.
        let settings = localSettings;
        let pushSettings = false;

        if (!remoteJson) {
          pushSettings = true;
        } else if (remote.settings && remoteJson !== localJson) {
          if (!hadLocalData || marker === localJson) {
            settings = remote.settings;
          } else {
            pushSettings = true;
          }
        }

        const mergedJson = stableStringify(settings);
        baselineRef.current = indexOf(merged);
        settingsBaselineRef.current = mergedJson;
        initialisedRef.current = true;
        loggedErrorRef.current = false;

        setSnapshot((prev) => ({
          ...prev,
          departments: merged.departments,
          roles: merged.roles,
          settings,
        }));

        const pushes = KEYS.flatMap((key) => localOnly[key].map((record) => ({ key, record })));
        if (pushes.length > 0 || pushSettings) {
          enqueue(
            async () => {
              await Promise.all(
                pushes.map(({ key, record }) =>
                  key === 'departments'
                    ? pushDepartment(record as unknown as Department)
                    : pushRole(record as unknown as Role)
                )
              );
              if (pushSettings) {
                await pushCompanySettings(settings);
                writeMarker(tenantId, mergedJson);
              }
            },
            () => {
              // Tudo o que ficou por publicar fica marcado como pendente.
              baselineRef.current = indexOf({ departments: [], roles: [] });
              if (pushSettings) settingsBaselineRef.current = '';
            }
          );
        } else if (remote.settings && settings === remote.settings) {
          writeMarker(tenantId, mergedJson);
        }
      } catch (error) {
        logSyncError(error);
        if (cancelled) return;

        // Sem leitura remota, publica o que existe localmente.
        const local = pickOrg(snapshotRef.current);
        baselineRef.current = indexOf({ departments: [], roles: [] });
        settingsBaselineRef.current = stableStringify(snapshotRef.current.settings);
        initialisedRef.current = true;

        enqueue(
          async () => {
            await Promise.all([
              ...local.departments.map((department) => pushDepartment(department)),
              ...local.roles.map((role) => pushRole(role)),
              pushCompanySettings(snapshotRef.current.settings),
            ]);
            writeMarker(tenantId, stableStringify(snapshotRef.current.settings));
          },
          () => {
            settingsBaselineRef.current = '';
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
    if (!baseline) return;

    const current = pickOrg(snapshot);
    const { pushes, deletes } = diffLocal(baseline, current);
    const settingsJson = stableStringify(snapshot.settings);
    const settingsChanged = settingsBaselineRef.current !== settingsJson;

    if (pushes.length === 0 && deletes.length === 0 && !settingsChanged) return;

    const previousBaseline = baseline;
    const previousSettings = settingsBaselineRef.current;
    baselineRef.current = indexOf(current);
    settingsBaselineRef.current = settingsJson;

    enqueue(
      async () => {
        await Promise.all(
          pushes.map(({ key, record }) =>
            key === 'departments'
              ? pushDepartment(record as unknown as Department)
              : pushRole(record as unknown as Role)
          )
        );
        await Promise.all(
          deletes.map(({ key, id }) => softDeleteOrganization(COLLECTION[key], id))
        );
        if (settingsChanged) {
          await pushCompanySettings(snapshot.settings);
          writeMarker(tenantId, settingsJson);
        }
      },
      () => {
        // Volta ao baseline para tentar de novo e não deixar o pull sobrepor
        // alterações locais.
        baselineRef.current = previousBaseline;
        settingsBaselineRef.current = previousSettings;
      }
    );
  }, [snapshot, tenantId]);

  useEffect(() => {
    if (!ready || !remoteEnabled) return;

    const pull = async () => {
      if (!initialisedRef.current) return;
      if (pendingPushesRef.current > 0) return;
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;

      const local = pickOrg(snapshotRef.current);
      const baseline = baselineRef.current;
      if (!baseline) return;

      const pending = diffLocal(baseline, local);
      const localSettingsJson = stableStringify(snapshotRef.current.settings);
      const settingsPending =
        settingsBaselineRef.current !== null &&
        settingsBaselineRef.current !== localSettingsJson;

      // Publica de novo o que ficou pendente após uma falha.
      if (
        failedPushRef.current &&
        (pending.pushes.length > 0 || pending.deletes.length > 0 || settingsPending)
      ) {
        const previousBaseline = baseline;
        const previousSettings = settingsBaselineRef.current;
        baselineRef.current = indexOf(local);
        settingsBaselineRef.current = localSettingsJson;
        enqueue(
          async () => {
            await Promise.all(
              pending.pushes.map(({ key, record }) =>
                key === 'departments'
                  ? pushDepartment(record as unknown as Department)
                  : pushRole(record as unknown as Role)
              )
            );
            await Promise.all(
              pending.deletes.map(({ key, id }) => softDeleteOrganization(COLLECTION[key], id))
            );
            if (settingsPending) {
              await pushCompanySettings(snapshotRef.current.settings);
              writeMarker(tenantId, localSettingsJson);
            }
          },
          () => {
            baselineRef.current = previousBaseline;
            settingsBaselineRef.current = previousSettings;
          }
        );
        return;
      }

      if (pending.pushes.length > 0 || pending.deletes.length > 0 || settingsPending) return;

      try {
        const remote = await loadRemoteOrganization();
        const remoteJson = remote.settings ? stableStringify(remote.settings) : null;

        const listsChanged =
          remote.departments.length !== local.departments.length ||
          remote.roles.length !== local.roles.length ||
          remote.departments.some((item) => {
            const current = local.departments.find((entry) => entry.id === item.id);
            return !current || stableStringify(current) !== stableStringify(item);
          }) ||
          remote.roles.some((item) => {
            const current = local.roles.find((entry) => entry.id === item.id);
            return !current || stableStringify(current) !== stableStringify(item);
          });

        const settingsChanged = Boolean(remoteJson) && remoteJson !== localSettingsJson;

        if (!listsChanged && !settingsChanged) return;

        loggedErrorRef.current = false;
        failedPushRef.current = false;

        if (listsChanged) {
          baselineRef.current = indexOf({
            departments: remote.departments,
            roles: remote.roles,
          });
          setSnapshot((prev) => ({
            ...prev,
            departments: remote.departments,
            roles: remote.roles,
          }));
        }

        if (settingsChanged && remote.settings) {
          const json = stableStringify(remote.settings);
          settingsBaselineRef.current = json;
          writeMarker(tenantId, json);
          setSnapshot((prev) => ({ ...prev, settings: remote.settings as CompanySettings }));
        }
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

    const unsubscribers = (Object.keys(COLLECTION) as OrgKey[]).map((key) =>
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
  }, [ready, setSnapshot, tenantId]);
}
