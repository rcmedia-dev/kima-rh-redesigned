import { AppwriteException, ExecutionMethod } from 'appwrite';
import { ACCEPT_INVITE_FUNCTION_ID, appwriteConfigured, functions } from './client';

export interface AcceptInviteInput {
  token: string;
  password: string;
  name?: string;
}

export interface AcceptInviteResult {
  userId: string;
  email: string;
}

interface InviteResponse {
  ok?: boolean;
  error?: string;
  code?: string;
  userId?: string;
  email?: string;
}

/** Aceita um código ou o link completo do convite. */
export function extractInviteToken(input: string): string {
  const value = input.trim();
  const match = /[?&]token=([^&\s]+)/i.exec(value);
  return match ? decodeURIComponent(match[1]) : value;
}

/** Token pré-preenchido por deep link (?token=... ou #token=...). */
export function inviteTokenFromLocation(): string {
  if (typeof window === 'undefined') return '';

  const search = new URLSearchParams(window.location.search);
  const fromSearch = search.get('token');
  if (fromSearch) return fromSearch;

  const hash = window.location.hash.replace(/^#/, '');
  if (!hash) return '';

  const fromHash = new URLSearchParams(hash).get('token');
  if (fromHash) return fromHash;

  return extractInviteToken(hash);
}

/**
 * Chama a Function server-side que valida o convite, cria a conta Appwrite,
 * associa o colaborador à equipa (tenant) e liga `accountUserId`.
 */
export async function acceptInvite(input: AcceptInviteInput): Promise<AcceptInviteResult> {
  if (!appwriteConfigured) {
    throw new Error('O acesso online não está configurado nesta instalação.');
  }

  const token = extractInviteToken(input.token);
  if (!token) {
    throw new Error('Indique o código de convite.');
  }

  const execution = await functions.createExecution({
    functionId: ACCEPT_INVITE_FUNCTION_ID,
    body: JSON.stringify({
      token,
      password: input.password,
      name: input.name?.trim() || undefined,
    }),
    method: ExecutionMethod.POST,
    headers: { 'content-type': 'application/json' },
    xpath: '/',
  });

  let payload: InviteResponse | null = null;
  try {
    payload = execution.responseBody ? (JSON.parse(execution.responseBody) as InviteResponse) : null;
  } catch {
    payload = null;
  }

  if (execution.status === 'failed' && !payload?.error) {
    throw new Error('Não foi possível validar o convite. Tente novamente.');
  }

  if (!payload || payload.ok !== true || !payload.userId || !payload.email) {
    throw new Error(payload?.error || 'Não foi possível ativar a conta. Tente novamente.');
  }

  return { userId: payload.userId, email: payload.email };
}

/** Mensagem amigável para falhas de ativação. */
export function describeInviteError(error: unknown): string {
  if (error instanceof AppwriteException) {
    if (error.code === 401 || error.code === 403) {
      return 'Serviço de convites indisponível. Contacte o RH.';
    }
    if (error.code === 404) {
      return 'O serviço de convites ainda não está configurado. Contacte o RH.';
    }
    if (error.code === 429) {
      return 'Demasiadas tentativas. Tente novamente dentro de momentos.';
    }
    return error.message || 'Não foi possível ativar a conta.';
  }

  if (error instanceof TypeError) {
    return 'Sem ligação ao servidor. Verifique os dados móveis ou o Wi-Fi.';
  }

  return error instanceof Error ? error.message : 'Não foi possível ativar a conta.';
}
