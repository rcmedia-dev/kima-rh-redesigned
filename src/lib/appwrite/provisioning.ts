import { ExecutionMethod, Functions } from 'appwrite';
import { appwriteClient } from './client';

/**
 * Provisionamento da empresa no Appwrite.
 *
 * Chama a Function `provision-company`, que cria a equipa (tenant) da empresa,
 * a membership do utilizador, o documento do tenant e grava `prefs.tenantId`.
 * É idempotente: pode ser chamada em cada login para reparar contas antigas.
 */

const FUNCTION_ID = 'provision-company';

const functions = new Functions(appwriteClient);

export interface ProvisionInput {
  companyName: string;
  nif: string;
  companyEmail: string;
  responsibleName?: string;
}

interface ProvisionResponse {
  ok?: boolean;
  tenantId?: string;
  code?: string;
  error?: string;
}

/** Cria (ou recupera) a empresa do utilizador e devolve o `tenantId`. */
export async function provisionCompany(input: ProvisionInput): Promise<string> {
  const execution = await functions.createExecution({
    functionId: FUNCTION_ID,
    body: JSON.stringify(input),
    method: ExecutionMethod.POST,
    headers: { 'content-type': 'application/json' },
  });

  let parsed: ProvisionResponse = {};
  try {
    parsed = JSON.parse(execution.responseBody || '{}') as ProvisionResponse;
  } catch {
    parsed = {};
  }

  if (execution.responseStatusCode >= 400 || parsed.ok === false) {
    throw new Error(parsed.error || 'Não foi possível preparar a empresa no servidor.');
  }

  const tenantId = parsed.tenantId?.trim();
  if (!tenantId) {
    throw new Error('O servidor não devolveu a empresa da conta.');
  }
  return tenantId;
}
