/**
 * Helpers de acesso à BD Supabase (PostgREST) partilhados pelos repositórios.
 *
 * Modelo de dados: cada tabela guarda o documento da app como JSONB na
 * coluna `data` (campos camelCase, tal e qual os documentos anteriores
 * versão anterior), mais colunas de topo para isolamento e sincronização:
 * `id`, `tenant_id`, `client_updated_at`, `deleted_at`, `origin_device`,
 * `version`, `created_at`. Isto permite adicionar campos à app sem
 * migrações de colunas.
 *
 * Todas as operações alimentam o indicador de sincronização
 * (`syncStatus`) e lançam o erro do PostgREST quando falham — os hooks de
 * sync tratam o erro como antes.
 */

import { requireSupabase } from './client';
import { getRemoteTenant } from './tenantContext';
import { syncFailed, syncStarted, syncSucceeded } from './syncStatus';
import { getDeviceId } from '../device';

export type RowData = Record<string, unknown>;

/** Documento no formato dos repositórios: `$id` + campos camelCase. */
export type RemoteDocument = RowData & { $id: string };

interface TableRow extends RowData {
  id: string;
  tenant_id: string;
  data: RowData;
  client_updated_at: string | null;
  deleted_at: string | null;
  origin_device: string | null;
  version: number | null;
  created_at: string;
}

/** Campos de sincronização que vivem em colunas de topo, não dentro de `data`. */
const TOP_LEVEL_KEYS = new Set([
  '$id',
  '$createdAt',
  '$updatedAt',
  'tenantId',
  'clientUpdatedAt',
  'deletedAt',
  'originDevice',
  'version',
]);

/** Linha da BD → documento camelCase com `$id`. */
export function rowToDocument(row: TableRow): RemoteDocument {
  return {
    ...(row.data ?? {}),
    $id: row.id,
    $createdAt: row.created_at,
    tenantId: row.tenant_id,
    clientUpdatedAt: row.client_updated_at,
    deletedAt: row.deleted_at,
    originDevice: row.origin_device,
    version: row.version,
  } as RemoteDocument;
}

/** Objeto camelCase → linha snake_case do topo + payload `data`. */
function dataToRowParts(data: RowData): {
  tenantId: string;
  payload: RowData;
  clientUpdatedAt: string;
  deletedAt: string | null;
  originDevice: string;
  version: number;
} {
  const payload: RowData = {};
  for (const [key, value] of Object.entries(data)) {
    if (!TOP_LEVEL_KEYS.has(key)) payload[key] = value;
  }
  return {
    tenantId: typeof data.tenantId === 'string' ? data.tenantId : getRemoteTenant(),
    payload,
    clientUpdatedAt:
      typeof data.clientUpdatedAt === 'string' ? data.clientUpdatedAt : new Date().toISOString(),
    deletedAt: typeof data.deletedAt === 'string' ? data.deletedAt : null,
    originDevice: typeof data.originDevice === 'string' ? data.originDevice : getDeviceId(),
    version: typeof data.version === 'number' ? data.version : 1,
  };
}

async function tracked<T>(operation: () => Promise<T>): Promise<T> {
  syncStarted();
  try {
    const result = await operation();
    syncSucceeded();
    return result;
  } catch (error) {
    syncFailed(error);
    throw error;
  }
}

interface ListOptions {
  /** Nº máximo de documentos (por omissão 500, como na lista anterior). */
  limit?: number;
  /** Campo camelCase de ordenação (por omissão `clientUpdatedAt`). */
  orderBy?: string;
  ascending?: boolean;
  /** Filtros de igualdade sobre o documento (chaves camelCase). */
  filters?: Record<string, unknown>;
  /** Inclui linhas com `deletedAt` (soft delete). Por omissão exclui. */
  includeDeleted?: boolean;
}

/** Aplica filtros/ordenação/limite em memória sobre os documentos do tenant. */
function applyOptions(docs: RemoteDocument[], options: ListOptions): RemoteDocument[] {
  const { limit = 500, orderBy = 'clientUpdatedAt', ascending = true, filters } = options;
  let result = docs;
  for (const [key, value] of Object.entries(filters ?? {})) {
    result = result.filter((doc) => doc[key] === value);
  }
  result = [...result].sort((a, b) => {
    const av = String(a[orderBy] ?? '');
    const bv = String(b[orderBy] ?? '');
    const cmp = av < bv ? -1 : av > bv ? 1 : 0;
    return ascending ? cmp : -cmp;
  });
  return result.slice(0, limit);
}

/** Lista documentos do tenant, convertidos para `$id` + camelCase. */
export async function listDocuments(
  table: string,
  options: ListOptions = {}
): Promise<RemoteDocument[]> {
  const supabase = requireSupabase();
  const { includeDeleted = false } = options;

  return tracked(async () => {
    let query = supabase
      .from(table)
      .select('*')
      .eq('tenant_id', getRemoteTenant())
      .order('client_updated_at', { ascending: true })
      .limit(1000);
    if (!includeDeleted) query = query.is('deleted_at', null);
    const { data, error } = await query;
    if (error) throw error;
    const docs = (data ?? []).map((row) => rowToDocument(row as unknown as TableRow));
    return applyOptions(docs, options);
  });
}

/**
 * Alterações desde o cursor (`since` em `clientUpdatedAt`), incluindo
 * soft deletes. Sem `since`, devolve tudo (limitado a `limit`).
 */
export async function listChanges(
  table: string,
  since: string | null,
  limit = 200
): Promise<RemoteDocument[]> {
  const supabase = requireSupabase();

  return tracked(async () => {
    let query = supabase
      .from(table)
      .select('*')
      .eq('tenant_id', getRemoteTenant())
      .order('client_updated_at', { ascending: true })
      .limit(limit);
    if (since) query = query.gt('client_updated_at', since);
    const { data, error } = await query;
    if (error) throw error;
    return (data ?? []).map((row) => rowToDocument(row as unknown as TableRow));
  });
}

/** Documento por ID (do tenant ativo), ou `null` quando não existe. */
export async function getDocument(
  table: string,
  id: string
): Promise<RemoteDocument | null> {
  const supabase = requireSupabase();

  return tracked(async () => {
    const { data, error } = await supabase
      .from(table)
      .select('*')
      .eq('id', id)
      .eq('tenant_id', getRemoteTenant())
      .maybeSingle();
    if (error) throw error;
    return data ? rowToDocument(data as unknown as TableRow) : null;
  });
}

/** Cria ou atualiza o documento com o ID dado (upsert por `id`). */
export async function upsertDocument(
  table: string,
  id: string,
  data: RowData
): Promise<void> {
  const supabase = requireSupabase();
  const parts = dataToRowParts(data);

  await tracked(async () => {
    const { error } = await supabase.from(table).upsert(
      {
        id,
        tenant_id: parts.tenantId,
        data: parts.payload,
        client_updated_at: parts.clientUpdatedAt,
        deleted_at: parts.deletedAt,
        origin_device: parts.originDevice,
        version: parts.version,
      },
      { onConflict: 'id' }
    );
    if (error) throw error;
  });
}

/**
 * Atualiza campos de um documento existente (merge sobre `data`).
 * Sem linha correspondente, não faz nada — mesmo comportamento do antigo
 * "ignorar 404" ao publicar a marca da empresa.
 */
export async function updateDocument(
  table: string,
  id: string,
  patch: RowData
): Promise<void> {
  const supabase = requireSupabase();

  await tracked(async () => {
    const { data: existing, error: fetchError } = await supabase
      .from(table)
      .select('*')
      .eq('id', id)
      .maybeSingle();
    if (fetchError) throw fetchError;
    if (!existing) return;

    const row = existing as unknown as TableRow;
    const parts = dataToRowParts(patch);
    const { error } = await supabase
      .from(table)
      .update({
        data: { ...(row.data ?? {}), ...parts.payload },
        client_updated_at: parts.clientUpdatedAt,
        deleted_at: parts.deletedAt,
        origin_device: parts.originDevice,
        version: parts.version,
      })
      .eq('id', id);
    if (error) throw error;
  });
}

/** Soft delete: marca `deletedAt`/`clientUpdatedAt`/`originDevice`. */
export async function softDeleteDocument(table: string, id: string): Promise<void> {
  const now = new Date().toISOString();
  await updateDocument(table, id, {
    deletedAt: now,
    clientUpdatedAt: now,
    originDevice: getDeviceId(),
  });
}
