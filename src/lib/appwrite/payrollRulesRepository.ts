import { AppwriteException } from 'appwrite';
import type { PayrollRulesConfig } from '../payroll/types';
import { getDeviceId } from '../device';
import { APPWRITE_DATABASE_ID, databases } from './client';
import { getRemoteTenant } from './tenantContext';
import { buildDocumentPermissions } from './permissions';

const DB = APPWRITE_DATABASE_ID;
const COLLECTION = 'payroll_rules';
const DOCUMENT_ID = () => getRemoteTenant();

const nowIso = () => new Date().toISOString();

const isNotFound = (error: unknown) =>
  error instanceof AppwriteException && error.code === 404;

/** Aceita apenas configurações com a forma esperada. */
function parseRules(raw: unknown): PayrollRulesConfig | null {
  if (typeof raw !== 'string' || !raw.trim()) return null;

  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;

    const value = parsed as Record<string, unknown>;
    if (!Array.isArray(value.versions) || !Array.isArray(value.overrides)) return null;
    // Sem nenhuma versão global o motor não consegue calcular a folha.
    if (value.versions.length === 0) return null;

    return value as unknown as PayrollRulesConfig;
  } catch {
    return null;
  }
}

/** Carrega as regras salariais partilhadas, ou null se ainda não existirem. */
export async function loadRemotePayrollRules(): Promise<PayrollRulesConfig | null> {
  try {
    const doc = await databases.getDocument(DB, COLLECTION, DOCUMENT_ID());
    return parseRules((doc as unknown as Record<string, unknown>).data);
  } catch (error) {
    if (error instanceof AppwriteException && error.code >= 500) throw error;
    return null;
  }
}

/** Publica as regras salariais (cria o documento se faltar). */
export async function pushPayrollRules(config: PayrollRulesConfig): Promise<void> {
  const data = {
    tenantId: getRemoteTenant(),
    data: JSON.stringify(config),
    version: 1,
    clientUpdatedAt: nowIso(),
    originDevice: getDeviceId(),
    deletedAt: null,
  };
  const permissions = await buildDocumentPermissions();

  try {
    await databases.updateDocument(DB, COLLECTION, DOCUMENT_ID(), data, permissions);
  } catch (error) {
    if (!isNotFound(error)) throw error;
    await databases.createDocument(DB, COLLECTION, DOCUMENT_ID(), data, permissions);
  }
}
