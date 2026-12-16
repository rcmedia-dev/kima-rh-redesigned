import {
  requireSupabase,
  supabaseConfigured,
  supabasePublishableKey,
  supabaseUrl,
} from './client';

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
  userId?: string;
  email?: string;
  tenantId?: string;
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
 * Chama a Edge Function `accept-invite`, que valida o convite, cria a conta
 * Supabase Auth e cria a membership na empresa (via função SECURITY DEFINER).
 */
export async function acceptInvite(input: AcceptInviteInput): Promise<AcceptInviteResult> {
  if (!supabaseConfigured) {
    throw new Error('O acesso online não está configurado nesta instalação.');
  }

  const token = extractInviteToken(input.token);
  if (!token) {
    throw new Error('Indique o código de convite.');
  }

  const response = await fetch(`${supabaseUrl}/functions/v1/accept-invite`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: supabasePublishableKey,
      Authorization: `Bearer ${supabasePublishableKey}`,
    },
    body: JSON.stringify({
      token,
      password: input.password,
      name: input.name?.trim() || undefined,
    }),
  });

  let payload: InviteResponse | null = null;
  try {
    payload = (await response.json()) as InviteResponse;
  } catch {
    payload = null;
  }

  if (!response.ok || !payload || payload.ok !== true || !payload.userId || !payload.email) {
    throw new Error(payload?.error || 'Não foi possível ativar a conta. Tente novamente.');
  }

  return { userId: payload.userId, email: payload.email };
}

/** Mensagem amigável para falhas de ativação. */
export function describeInviteError(error: unknown): string {
  if (error instanceof TypeError) {
    return 'Sem ligação ao servidor. Verifique os dados móveis ou o Wi-Fi.';
  }
  return error instanceof Error ? error.message : 'Não foi possível ativar a conta.';
}

// Mantém o cliente importado disponível para chamadas autenticadas futuras.
export { requireSupabase };
