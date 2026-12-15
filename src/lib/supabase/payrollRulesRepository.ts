import type { PayrollRulesConfig } from '../payroll/types';
import { normalizePayrollRules } from '../payroll/normalizePayrollRules';
import { getDeviceId } from '../device';
import { getDocument, upsertDocument } from './db';
import { getRemoteTenant } from './tenantContext';

const COLLECTION = 'payroll_rules';
const DOCUMENT_ID = () => getRemoteTenant();

const nowIso = () => new Date().toISOString();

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

    return normalizePayrollRules(value as unknown as PayrollRulesConfig);
  } catch {
    return null;
  }
}

/** Carrega as regras salariais partilhadas, ou null se ainda não existirem. */
export async function loadRemotePayrollRules(): Promise<PayrollRulesConfig | null> {
  try {
    const doc = await getDocument(COLLECTION, DOCUMENT_ID());
    return doc ? parseRules(doc.data) : null;
  } catch {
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
  await upsertDocument(COLLECTION, DOCUMENT_ID(), data);
}
