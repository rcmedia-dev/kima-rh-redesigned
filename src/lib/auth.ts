/**
 * Autenticação do Kima RH.
 *
 * - Com `NEXT_PUBLIC_SUPABASE_URL` e `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` definidos, usa o
 *   Supabase Auth: contas sincronizadas entre dispositivos e recuperação por
 *   código enviado por e-mail.
 * - Sem configuração Supabase, funciona localmente (localStorage) com hash +
 *   salt, para desenvolvimento e demonstração.
 *
 * A API exportada é a mesma nos dois modos; a UI só precisa de saber
 * `isRemoteAuth()` para ajustar as mensagens de recuperação.
 */

import { tenantIdForEmail } from './tenant';

export type UserRole = 'admin' | 'employee';
export type AuthBackend = 'supabase' | 'local';

/** Dados da empresa dona da conta. */
export interface CompanyProfile {
  name: string;
  nif: string;
  email: string;
  /** Pessoa responsável pela conta; indicada pelo utilizador, não vem da AGT. */
  responsibleName?: string;
}

export interface AuthSession {
  email: string;
  name: string;
  role: UserRole;
  /** ID do utilizador no Supabase Auth (ligação ao colaborador). */
  userId?: string;
  /** Identificador da empresa; isola os dados de cada conta. */
  tenantId: string;
  company: CompanyProfile;
}

/** Registo de uma conta de empresa: não existem contas pessoais. */
export interface SignUpInput {
  companyName: string;
  nif: string;
  responsibleName: string;
  companyEmail: string;
  password: string;
}

export interface ResetRequestResult {
  email: string;
  /** Código de demonstração — apenas no modo local. */
  code?: string;
  /** E-mail usado como identificador ao pedir o código OTP (verifyOtp recovery). */
  userId?: string;
}

export interface ResetPasswordInput {
  email: string;
  code: string;
  password: string;
  userId?: string;
}

interface StoredAccount {
  id: string;
  name: string;
  email: string;
  nif?: string;
  responsibleName?: string;
  salt: string;
  passwordHash: string;
  createdAt: string;
  resetCodeHash?: string;
  resetRequestedAt?: string;
  resetExpiresAt?: string;
}

export const ADMIN_EMAIL = 'cornelioteixeira226@gmail.com';
const ACCOUNTS_KEY = 'kima-rh-accounts';
const SESSION_KEY = 'kima-rh-user';
const RESET_TTL_MS = 15 * 60 * 1000;
const PASSWORD_MIN_LENGTH = 8;

const remoteEnabled = Boolean(
  Boolean(import.meta.env.NEXT_PUBLIC_SUPABASE_URL?.trim() || import.meta.env.VITE_SUPABASE_URL?.trim()) && Boolean(import.meta.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim() || import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim())
);

/** 'supabase' quando a autenticação remota está configurada; caso contrário 'local'. */
export const authBackend: AuthBackend = remoteEnabled ? 'supabase' : 'local';

/** Verdadeiro quando as contas são geridas pelo Supabase Auth. */
export function isRemoteAuth(): boolean {
  return authBackend === 'supabase';
}

/** Verdadeiro no modo local enquanto não existir nenhuma conta criada. */
export function isDemoMode(): boolean {
  return !remoteEnabled && readAccounts().length === 0;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const NIF_RE = /^5\d{9}$/;

export const isValidEmail = (value: string) => EMAIL_RE.test(value.trim());

/** Devolve a descrição do problema do NIF da empresa, ou null se for válido. */
export function nifProblem(nif: string): string | null {
  const digits = nif.replace(/\s+/g, '');
  if (!digits) return 'Indique o NIF da empresa.';
  if (!/^\d+$/.test(digits)) return 'O NIF só pode conter dígitos.';
  if (digits.length !== 10) return 'O NIF da empresa deve ter 10 dígitos.';
  if (!NIF_RE.test(digits)) return 'O NIF de empresa deve começar por 5.';
  return null;
}

/** Devolve a descrição do problema da palavra-passe, ou null se for aceitável. */
export function passwordProblem(password: string): string | null {
  if (password.length < PASSWORD_MIN_LENGTH) {
    return `A palavra-passe deve ter pelo menos ${PASSWORD_MIN_LENGTH} caracteres.`;
  }
  if (!/[a-zA-Z]/.test(password) || !/\d/.test(password)) {
    return 'A palavra-passe deve incluir letras e números.';
  }
  return null;
}

/**
 * Por agora não há distinção entre gestor de RH e funcionário: todas as
 * contas de empresa têm acesso completo às funcionalidades.
 */
export function resolveRole(): UserRole {
  return 'admin';
}

// ── Supabase (carregado apenas quando configurado) ───────────────────────────
const supabaseAuth = () => import('./supabase/auth');

const toSession = (
  email: string,
  name?: string,
  company?: Partial<CompanyProfile>,
  tenantId?: string,
  role: UserRole = resolveRole(),
  userId?: string
): AuthSession => {
  const normalizedEmail = email.trim().toLowerCase();
  const companyName = company?.name?.trim() || name?.trim() || normalizedEmail.split('@')[0];

  return {
    email: normalizedEmail,
    name: companyName,
    role,
    ...(userId ? { userId } : {}),
    // Remoto: ID da equipa Supabase da empresa. Local: hash determinístico.
    tenantId: tenantId?.trim() || tenantIdForEmail(normalizedEmail),
    company: {
      name: companyName,
      nif: company?.nif?.trim() || '',
      email: company?.email?.trim().toLowerCase() || normalizedEmail,
      responsibleName: company?.responsibleName?.trim() || '',
    },
  };
};

type SupabaseUserLike = {
  email: string;
  name: string;
  user_metadata?: Record<string, unknown>;
  id?: string;
};

/**
 * Tenant do utilizador: só a membership em `tenant_memberships`.
 *
 * O `tenantId` nunca é lido de `user_metadata` (o utilizador pode alterá-lo).
 *
 * Utilizador autenticado **sem** membership é provisionado aqui, no primeiro
 * login (a função `provision_company` é idempotente). Isto é indispensável:
 * com a confirmação de e-mail ativa, o registo (`signUpWithSupabase`) não tem
 * sessão e nunca chega a provisionar a empresa — a membership só pode nascer
 * no login seguinte. Também cobre utilizadores criados no dashboard Supabase
 * e contas anteriores à função de provisionamento.
 *
 * NUNCA cair para o hash do e-mail (`tenantIdForEmail`) neste caso: esse
 * tenant não tem membership, a RLS devolve leituras vazias ("sem erros") e
 * rejeita todas as escritas (42501). Os dados viviam só no localStorage e
 * perdiam-se ao limpar o navegador/mudar de dispositivo, sem nada no
 * Supabase. Sem tenant real, a falha tem de ser visível ao utilizador.
 */
export async function resolveSupabaseAccess(
  user: SupabaseUserLike
): Promise<{ tenantId: string; role: UserRole }> {
  if (!user.id) {
    return { tenantId: tenantIdForEmail(user.email), role: 'admin' };
  }

  const { resolveMembershipForUser, provisionCompany } = await import('./supabase/provisioning');
  const membership = await resolveMembershipForUser(user.id).catch(() => null);
  if (membership) {
    return {
      tenantId: membership.tenantId,
      // `colaborador` entra no portal do colaborador; o resto gere o RH.
      role: membership.role === 'colaborador' ? 'employee' : 'admin',
    };
  }

  const meta = user.user_metadata ?? {};
  const read = (key: string) => (typeof meta[key] === 'string' ? (meta[key] as string) : '');
  try {
    const tenantId = await provisionCompany({
      companyName: read('companyName') || user.name || 'Kima RH',
      nif: read('companyNif'),
      companyEmail: read('companyEmail') || user.email,
      responsibleName: read('responsibleName'),
    });
    return { tenantId, role: 'admin' };
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error ?? '');
    throw new Error(
      'Não foi possível preparar a empresa da sua conta no Supabase. ' +
        'Sem essa preparação os dados não são guardados no servidor. ' +
        (detail ? `(${detail})` : '') +
        ' Verifique a ligação e tente outra vez; se persistir, confirme se as migrations de supabase/migrations foram aplicadas.'
    );
  }
}

/** Sessão a partir do utilizador Supabase, recuperando o perfil dos metadados. */
const sessionFromSupabaseUser = async (user: SupabaseUserLike): Promise<AuthSession> => {
  const meta = user.user_metadata ?? {};
  const read = (key: string) => (typeof meta[key] === 'string' ? (meta[key] as string) : '');

  const company = {
    name: read('companyName') || user.name,
    nif: read('companyNif'),
    email: read('companyEmail') || user.email,
    responsibleName: read('responsibleName'),
  };

  const access = await resolveSupabaseAccess(user);
  return toSession(user.email, user.name, company, access.tenantId, access.role, user.id);
};

// ── Armazenamento local ──────────────────────────────────────────────────────
function readAccounts(): StoredAccount[] {
  try {
    const raw = localStorage.getItem(ACCOUNTS_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is StoredAccount =>
        Boolean(item) && typeof item === 'object' && typeof (item as StoredAccount).email === 'string'
    );
  } catch {
    return [];
  }
}

function writeAccounts(accounts: StoredAccount[]) {
  localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(accounts));
}

// ── Hash ─────────────────────────────────────────────────────────────────────
const encoder = new TextEncoder();

const toHex = (bytes: Uint8Array) =>
  Array.from(bytes)
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');

const randomHex = (size = 16) => {
  const bytes = new Uint8Array(size);
  if (globalThis.crypto?.getRandomValues) {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let index = 0; index < size; index += 1) {
      bytes[index] = Math.floor(Math.random() * 256);
    }
  }
  return toHex(bytes);
};

/** Fallback determinístico para contextos sem Web Crypto (FNV-1a duplo). */
function fallbackHash(value: string): string {
  let first = 0x811c9dc5;
  let second = 0x01000193;
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    first = Math.imul(first ^ code, 0x01000193) >>> 0;
    second = Math.imul(second ^ (code + index), 0x85ebca6b) >>> 0;
  }
  return `${first.toString(16).padStart(8, '0')}${second.toString(16).padStart(8, '0')}`;
}

async function hashSecret(secret: string, salt: string): Promise<string> {
  const payload = `${salt}:${secret}`;
  const subtle = globalThis.crypto?.subtle;
  if (subtle) {
    const digest = await subtle.digest('SHA-256', encoder.encode(payload));
    return toHex(new Uint8Array(digest));
  }
  return fallbackHash(payload);
}

const makeId = () =>
  globalThis.crypto?.randomUUID ? globalThis.crypto.randomUUID() : `acc_${randomHex(8)}`;

// ── Sessão local ─────────────────────────────────────────────────────────────
function getLocalSession(): AuthSession | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<AuthSession>;
    if (!parsed?.email) return null;
    return toSession(
      parsed.email,
      parsed.name,
      parsed.company,
      parsed.tenantId,
      parsed.role === 'employee' ? 'employee' : 'admin',
      parsed.userId
    );
  } catch {
    return null;
  }
}

function saveLocalSession(session: AuthSession) {
  localStorage.setItem(SESSION_KEY, JSON.stringify(session));
}

function clearLocalSession() {
  localStorage.removeItem(SESSION_KEY);
}

/**
 * Tenant fictício derivado do e-mail (fallback histórico em `tenantIdForEmail`).
 * Em modo remoto esse tenant nunca tem membership: aceitá-lo de uma sessão
 * guardada faz todas as sincronizações falharem na RLS em silêncio.
 */
export const isHashTenantId = (tenantId: string): boolean =>
  /^empresa-[0-9a-f]{16}$/.test(tenantId.trim());

/**
 * Restaura a sessão ativa: consulta o Supabase quando configurado,
 * ou lê a sessão guardada localmente.
 *
 * Em modo remoto, uma falha de rede/renovação não limpa a sessão: se o
 * Supabase não confirmar nada, cai para a sessão guardada localmente —
 * EXCEPTO se essa sessão tiver um tenant fictício (hash do e-mail), caso em
 * que é descartada e a app volta ao login para resolver o tenant real a
 * partir da membership. A sessão local é re-gravada com o tenant resolvido
 * sempre que o Supabase confirma o utilizador.
 */
export async function restoreSession(): Promise<AuthSession | null> {
  if (remoteEnabled) {
    try {
      const { getSessionUser } = await supabaseAuth();
      const user = await getSessionUser();
      if (user) {
        const session = await sessionFromSupabaseUser(user);
        saveLocalSession(session);
        return session;
      }
    } catch {
      // Sem confirmação do Supabase: usar a sessão guardada, se existir.
      const local = getLocalSession();
      if (local && !isHashTenantId(local.tenantId)) return local;
      if (local) return null;
      throw new Error('Não foi possível confirmar a sessão. Verifique a ligação e tente outra vez.');
    }
    // Sem utilizador confirmado nem guardado: não há sessão.
    return null;
  }
  return getLocalSession();
}

// ── Início de sessão ─────────────────────────────────────────────────────────
export async function signIn(email: string, password: string): Promise<AuthSession> {
  if (remoteEnabled) {
    const { loginWithSupabase, describeAuthError } = await supabaseAuth();
    try {
      const user = await loginWithSupabase(email.trim(), password);
      const session = await sessionFromSupabaseUser(user);
      saveLocalSession(session);
      return session;
    } catch (error) {
      throw new Error(describeAuthError(error));
    }
  }

  const normalizedEmail = email.trim().toLowerCase();
  const accounts = readAccounts();

  // Primeiro acesso sem contas criadas: mantém o modo demonstração.
  if (accounts.length === 0) {
    const session = toSession(email);
    saveLocalSession(session);
    return session;
  }

  const account = accounts.find((item) => item.email === normalizedEmail);
  if (!account) {
    throw new Error('E-mail ou palavra-passe inválidos.');
  }

  const candidate = await hashSecret(password, account.salt);
  if (candidate !== account.passwordHash) {
    throw new Error('E-mail ou palavra-passe inválidos.');
  }

  const session = toSession(account.email, account.name, {
    name: account.name,
    nif: account.nif ?? '',
    email: account.email,
    responsibleName: account.responsibleName ?? '',
  });
  saveLocalSession(session);
  return session;
}

// ── Registo (apenas contas de empresa) ───────────────────────────────────────
export async function signUp({
  companyName,
  nif,
  responsibleName,
  companyEmail,
  password,
}: SignUpInput): Promise<AuthSession> {
  const normalizedName = companyName.trim();
  const normalizedEmail = companyEmail.trim().toLowerCase();
  const normalizedNif = nif.replace(/\s+/g, '');
  const normalizedResponsible = responsibleName.trim();

  if (normalizedName.length < 2) {
    throw new Error('Indique o nome da empresa.');
  }
  const nifIssue = nifProblem(normalizedNif);
  if (nifIssue) {
    throw new Error(nifIssue);
  }
  if (normalizedResponsible.length < 2) {
    throw new Error('Indique o nome do responsável pela conta.');
  }
  if (!isValidEmail(normalizedEmail)) {
    throw new Error('Indique o e-mail da empresa.');
  }
  const problem = passwordProblem(password);
  if (problem) {
    throw new Error(problem);
  }

  const company: CompanyProfile = {
    name: normalizedName,
    nif: normalizedNif,
    email: normalizedEmail,
    responsibleName: normalizedResponsible,
  };

  if (remoteEnabled) {
    const { signUpWithSupabase, describeAuthError } = await supabaseAuth();
    try {
      const user = await signUpWithSupabase(company, password);
      const session = await sessionFromSupabaseUser(user);
      saveLocalSession(session);
      return session;
    } catch (error) {
      throw new Error(describeAuthError(error));
    }
  }

  const accounts = readAccounts();
  if (accounts.some((item) => item.email === normalizedEmail)) {
    throw new Error('Já existe uma conta com este e-mail.');
  }

  const salt = randomHex(16);
  const account: StoredAccount = {
    id: makeId(),
    name: normalizedName,
    email: normalizedEmail,
    nif: normalizedNif,
    responsibleName: normalizedResponsible,
    salt,
    passwordHash: await hashSecret(password, salt),
    createdAt: new Date().toISOString(),
  };

  writeAccounts([...accounts, account]);

  const session = toSession(account.email, account.name, company);
  saveLocalSession(session);
  return session;
}

// ── Recuperação de palavra-passe ─────────────────────────────────────────────
export async function requestPasswordReset(email: string): Promise<ResetRequestResult> {
  const normalizedEmail = email.trim().toLowerCase();
  if (!isValidEmail(normalizedEmail)) {
    throw new Error('Indique um e-mail válido.');
  }

  if (remoteEnabled) {
    const { requestRecoveryOTP, describeAuthError } = await supabaseAuth();
    try {
      const userId = await requestRecoveryOTP(normalizedEmail);
      return { email: normalizedEmail, userId };
    } catch (error) {
      throw new Error(describeAuthError(error));
    }
  }

  const accounts = readAccounts();
  const index = accounts.findIndex((item) => item.email === normalizedEmail);
  if (index === -1) {
    throw new Error('Não encontrámos nenhuma conta com este e-mail.');
  }

  const code = String(Math.floor(Math.random() * 900000) + 100000);
  const now = new Date();
  const account = accounts[index];

  accounts[index] = {
    ...account,
    resetCodeHash: await hashSecret(code, account.salt),
    resetRequestedAt: now.toISOString(),
    resetExpiresAt: new Date(now.getTime() + RESET_TTL_MS).toISOString(),
  };
  writeAccounts(accounts);

  return { email: normalizedEmail, code };
}

export async function resetPassword({
  email,
  code,
  password,
  userId,
}: ResetPasswordInput): Promise<void> {
  const normalizedEmail = email.trim().toLowerCase();
  const problem = passwordProblem(password);
  if (problem) {
    throw new Error(problem);
  }

  if (remoteEnabled) {
    if (!userId) {
      throw new Error('Recuperação inválida. Peça um novo código.');
    }
    const { completeRecoveryOTP, describeRecoveryError } = await supabaseAuth();
    try {
      await completeRecoveryOTP(userId, code.trim(), password);
    } catch (error) {
      throw new Error(describeRecoveryError(error));
    }
    return;
  }

  const accounts = readAccounts();
  const index = accounts.findIndex((item) => item.email === normalizedEmail);
  if (index === -1) {
    throw new Error('Não encontrámos nenhuma conta com este e-mail.');
  }

  const account = accounts[index];
  if (!account.resetCodeHash) {
    throw new Error('Código de recuperação inválido. Peça um novo código.');
  }
  if (!account.resetExpiresAt || Date.parse(account.resetExpiresAt) < Date.now()) {
    throw new Error('O código expirou. Peça um novo código de recuperação.');
  }

  const candidate = await hashSecret(code.trim(), account.salt);
  if (candidate !== account.resetCodeHash) {
    throw new Error('Código de recuperação inválido.');
  }

  const salt = randomHex(16);
  accounts[index] = {
    ...account,
    salt,
    passwordHash: await hashSecret(password, salt),
    resetCodeHash: undefined,
    resetRequestedAt: undefined,
    resetExpiresAt: undefined,
  };
  writeAccounts(accounts);
}

// ── Fim de sessão ────────────────────────────────────────────────────────────
export async function signOut(): Promise<void> {
  clearLocalSession();
  if (remoteEnabled) {
    const { logoutSupabase } = await supabaseAuth();
    await logoutSupabase();
  }
}
