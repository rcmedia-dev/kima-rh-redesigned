/**
 * Companheiro no telemóvel — Opção A (mesma conta).
 *
 * O desktop cria um código de uso único (QR). O telemóvel, com a mesma conta
 * Supabase, troca o código por um pareamento com segredo próprio. O segredo
 * fica guardado no telemóvel e só o hash vai para a base de dados.
 */
import { requireSupabase, SUPABASE_CONFIGURED } from '../supabase/client';
import { getRemoteTenant } from '../supabase/tenantContext';

export const PAIRING_TTL_SECONDS = 300;
export const COMPANION_SESSION_KEY = 'kima-companion-session';
export const COMPANION_CHANNEL_PREFIX = 'companion:';

export interface CompanionSession {
  pairId: string;
  tenantId: string;
  desktopDeviceId: string;
  secret: string;
}

export interface ActivePairing {
  id: string;
  tenantId: string;
  desktopDeviceId: string;
  phoneDeviceId: string | null;
  createdAt: string;
  lastSeenAt: string | null;
  expiresAt: string;
}

export interface CreatedPairing {
  pairId: string;
  code: string;
  url: string;
  expiresAt: string;
}

export const isCompanionAvailable = (): boolean => SUPABASE_CONFIGURED;

/** Token aleatório em base64url (URL-safe). */
export function randomToken(bytes = 24): string {
  const buffer = new Uint8Array(bytes);
  if (typeof globalThis.crypto?.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(buffer);
  } else {
    for (let i = 0; i < bytes; i += 1) buffer[i] = Math.floor(Math.random() * 256);
  }
  let binary = '';
  for (const byte of buffer) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

/** Hash SHA-256 em hexadecimal (o que a base de dados guarda). */
export async function sha256Hex(text: string): Promise<string> {
  const data = new TextEncoder().encode(text);
  const digest = await globalThis.crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}

/** URL que o QR mostra. A PWA abre diretamente no ecrã Companheiro. */
export function buildCompanionUrl(code: string, origin?: string): string {
  const base =
    origin ??
    (typeof window !== 'undefined' ? window.location.origin : 'https://localhost');
  return `${base.replace(/\/+$/, '')}/#/companion?pair=${encodeURIComponent(code)}`;
}

export function loadCompanionSession(): CompanionSession | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(COMPANION_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CompanionSession>;
    if (
      typeof parsed.pairId !== 'string' ||
      typeof parsed.secret !== 'string' ||
      typeof parsed.tenantId !== 'string' ||
      typeof parsed.desktopDeviceId !== 'string'
    ) {
      return null;
    }
    return {
      pairId: parsed.pairId,
      tenantId: parsed.tenantId,
      desktopDeviceId: parsed.desktopDeviceId,
      secret: parsed.secret,
    };
  } catch {
    return null;
  }
}

export function saveCompanionSession(session: CompanionSession): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(COMPANION_SESSION_KEY, JSON.stringify(session));
  } catch {
    // Sem armazenamento: a sessão vive só enquanto a aba estiver aberta.
  }
}

export function clearCompanionSession(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(COMPANION_SESSION_KEY);
  } catch {
    // Nada a limpar.
  }
}

interface CreateRow {
  pair_id: string;
  expires_at: string;
}

/** Desktop: cria um código de uso único para a conta atual. */
export async function createPairing(
  tenantId: string,
  desktopDeviceId: string,
  now: () => number = Date.now,
): Promise<CreatedPairing> {
  const supabase = requireSupabase();
  const code = randomToken(24);
  const codeHash = await sha256Hex(code);
  const { data, error } = await supabase.rpc('create_companion_pairing', {
    p_code_hash: codeHash,
    p_device_id: desktopDeviceId,
    p_tenant_id: tenantId,
    p_ttl_seconds: PAIRING_TTL_SECONDS,
  });
  if (error) throw error;
  const rows = (Array.isArray(data) ? data : data ? [data] : []) as CreateRow[];
  const row = rows[0];
  if (!row?.pair_id) throw new Error('Não foi possível criar o código de pareamento.');
  return {
    pairId: row.pair_id,
    code,
    url: buildCompanionUrl(code),
    expiresAt: row.expires_at || new Date(now() + PAIRING_TTL_SECONDS * 1000).toISOString(),
  };
}

interface RedeemRow {
  pair_id: string;
  tenant_id: string;
  desktop_device_id: string;
}

/**
 * Telemóvel: troca o código do QR por um pareamento.
 * Devolve null quando o código é inválido, expirado ou de outra conta.
 */
export async function redeemPairing(
  code: string,
  phoneDeviceId: string,
): Promise<CompanionSession | null> {
  if (!isCompanionAvailable()) throw new Error('O acesso online não está configurado.');
  const supabase = requireSupabase();
  const secret = randomToken(24);
  const [codeHash, secretHash] = await Promise.all([sha256Hex(code), sha256Hex(secret)]);
  const { data, error } = await supabase.rpc('redeem_companion_pairing', {
    p_code_hash: codeHash,
    p_secret_hash: secretHash,
    p_phone_device_id: phoneDeviceId,
  });
  if (error) throw error;
  const rows = (Array.isArray(data) ? data : data ? [data] : []) as RedeemRow[];
  const row = rows[0];
  if (!row?.pair_id) return null;
  const session: CompanionSession = {
    pairId: row.pair_id,
    tenantId: row.tenant_id,
    desktopDeviceId: row.desktop_device_id,
    secret,
  };
  saveCompanionSession(session);
  return session;
}

interface PairingRecord {
  id: string;
  tenant_id: string;
  desktop_device_id: string;
  phone_device_id: string | null;
  created_at: string;
  last_seen_at: string | null;
  expires_at: string;
}

const toActivePairing = (row: PairingRecord): ActivePairing => ({
  id: row.id,
  tenantId: row.tenant_id,
  desktopDeviceId: row.desktop_device_id,
  phoneDeviceId: row.phone_device_id,
  createdAt: row.created_at,
  lastSeenAt: row.last_seen_at,
  expiresAt: row.expires_at,
});

/** Pareamentos ativos (usados, não revogados, dentro da validade). */
export async function listActivePairings(): Promise<ActivePairing[]> {
  if (!isCompanionAvailable()) return [];
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('companion_pairings')
    .select('id, tenant_id, desktop_device_id, phone_device_id, created_at, last_seen_at, expires_at')
    .not('used_at', 'is', null)
    .is('revoked_at', null)
    .gt('expires_at', new Date().toISOString())
    .order('last_seen_at', { ascending: false, nullsFirst: false });
  if (error) throw error;
  return ((data ?? []) as PairingRecord[]).map(toActivePairing);
}

/** Pareamentos ativos criados por este desktop (para a ponte Realtime). */
export async function listDesktopPairings(
  desktopDeviceId: string,
): Promise<Array<ActivePairing & { phoneSecretHash: string | null }>> {
  if (!isCompanionAvailable()) return [];
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('companion_pairings')
    .select(
      'id, tenant_id, desktop_device_id, phone_device_id, created_at, last_seen_at, expires_at, phone_secret_hash',
    )
    .eq('desktop_device_id', desktopDeviceId)
    .not('used_at', 'is', null)
    .is('revoked_at', null)
    .gt('expires_at', new Date().toISOString());
  if (error) throw error;
  const rows = (data ?? []) as Array<PairingRecord & { phone_secret_hash: string | null }>;
  return rows.map((row) => ({
    ...toActivePairing(row),
    phoneSecretHash: row.phone_secret_hash,
  }));
}

/** Desliga um telemóvel. */
export async function revokePairing(pairId: string): Promise<boolean> {
  if (!isCompanionAvailable()) return false;
  const supabase = requireSupabase();
  const { data, error } = await supabase.rpc('revoke_companion_pairing', {
    p_pair_id: pairId,
  });
  if (error) throw error;
  return data === true;
}

/** Telemóvel: regista presença e confirma que o pareamento continua válido. */
export async function touchPairing(session: CompanionSession): Promise<boolean> {
  if (!isCompanionAvailable()) return false;
  try {
    const supabase = requireSupabase();
    const secretHash = await sha256Hex(session.secret);
    const { data, error } = await supabase.rpc('touch_companion_pairing', {
      p_pair_id: session.pairId,
      p_secret_hash: secretHash,
    });
    return !error && data === true;
  } catch {
    return false;
  }
}

/** Tenant ativo da sessão (para o desktop criar o QR). */
export const currentTenantId = (): string => getRemoteTenant();
