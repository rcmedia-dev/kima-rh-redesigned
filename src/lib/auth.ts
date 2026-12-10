/**
 * Autenticação do Kima RH.
 *
 * - Com `VITE_APPWRITE_ENDPOINT` e `VITE_APPWRITE_PROJECT_ID` definidos, usa o
 *   Appwrite Auth: contas sincronizadas entre dispositivos e recuperação por
 *   código enviado por e-mail.
 * - Sem configuração Appwrite, funciona localmente (localStorage) com hash +
 *   salt, para desenvolvimento e demonstração.
 *
 * A API exportada é a mesma nos dois modos; a UI só precisa de saber
 * `isRemoteAuth()` para ajustar as mensagens de recuperação.
 */

import { tenantIdForEmail } from './tenant';

export type UserRole = 'admin' | 'employee';
export type AuthBackend = 'appwrite' | 'local';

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
  /** Identificador Appwrite devolvido ao pedir o código OTP. */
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
  import.meta.env.VITE_APPWRITE_ENDPOINT?.trim() && import.meta.env.VITE_APPWRITE_PROJECT_ID?.trim()
);

/** 'appwrite' quando a autenticação remota está configurada; caso contrário 'local'. */
export const authBackend: AuthBackend = remoteEnabled ? 'appwrite' : 'local';

/** Verdadeiro quando as contas são geridas pelo Appwrite Auth. */
export function isRemoteAuth(): boolean {
  return authBackend === 'appwrite';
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

// ── Appwrite (carregado apenas quando configurado) ───────────────────────────
const appwriteAuth = () => import('./appwrite/auth');

const toSession = (
  email: string,
  name?: string,
  company?: Partial<CompanyProfile>,
  tenantId?: string
): AuthSession => {
  const normalizedEmail = email.trim().toLowerCase();
  const companyName = company?.name?.trim() || name?.trim() || normalizedEmail.split('@')[0];

  return {
    email: normalizedEmail,
    name: companyName,
    role: resolveRole(),
    // Remoto: ID da equipa Appwrite da empresa. Local: hash determinístico.
    tenantId: tenantId?.trim() || tenantIdForEmail(normalizedEmail),
    company: {
      name: companyName,
      nif: company?.nif?.trim() || '',
      email: company?.email?.trim().toLowerCase() || normalizedEmail,
      responsibleName: company?.responsibleName?.trim() || '',
    },
  };
};

type AppwriteUserLike = {
  email: string;
  name: string;
  prefs?: Record<string, unknown>;
};

/**
 * Tenant do utilizador: preferência gravada → provisionamento → fallback.
 *
 * Contas criadas antes da migração não têm `prefs.tenantId`; a função de
 * provisionamento é idempotente e repara-as no login. Se a função ainda não
 * estiver publicada, o tenant por omissão mantém a app a funcionar.
 */
async function resolveAppwriteTenant(
  user: AppwriteUserLike,
  company: Partial<CompanyProfile>
): Promise<string> {
  const prefs = user.prefs ?? {};
  const stored = typeof prefs.tenantId === 'string' ? prefs.tenantId.trim() : '';
  if (stored) return stored;

  // Contas criadas antes da migração: têm os dados da empresa nas prefs mas
  // ainda apontam para o tenant do piloto. Provisionar aqui criaria uma
  // empresa nova e vazia — mantém-se o tenant por omissão até ao backfill.
  const legacyCompany = typeof prefs.companyNif === 'string' && prefs.companyNif.trim();
  const fallbackTenant = import.meta.env.VITE_DEFAULT_TENANT_ID?.trim() || '';
  if (legacyCompany && fallbackTenant) {
    return fallbackTenant;
  }

  try {
    const { provisionCompany } = await import('./appwrite/provisioning');
    return await provisionCompany({
      companyName: company.name?.trim() || user.name,
      nif: company.nif ?? '',
      companyEmail: company.email || user.email,
      responsibleName: company.responsibleName,
    });
  } catch (error) {
    if (fallbackTenant) {
      console.warn(
        '[Kima RH] provision-company indisponível; a usar o tenant por omissão.',
        error
      );
      return fallbackTenant;
    }
    throw new Error('Não foi possível associar a conta à empresa. Tente novamente.');
  }
}

/** Sessão a partir do utilizador Appwrite, recuperando a empresa das preferências. */
const sessionFromAppwriteUser = async (user: AppwriteUserLike): Promise<AuthSession> => {
  const prefs = user.prefs ?? {};
  const read = (key: string) => (typeof prefs[key] === 'string' ? (prefs[key] as string) : '');

  const company = {
    name: read('companyName') || user.name,
    nif: read('companyNif'),
    email: read('companyEmail') || user.email,
    responsibleName: read('responsibleName'),
  };

  const tenantId = await resolveAppwriteTenant(user, company);
  return toSession(user.email, user.name, company, tenantId);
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
    return toSession(parsed.email, parsed.name, parsed.company);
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
 * Restaura a sessão ativa: consulta o Appwrite quando configurado,
 * ou lê a sessão guardada localmente.
 */
export async function restoreSession(): Promise<AuthSession | null> {
  if (remoteEnabled) {
    const { getSessionUser } = await appwriteAuth();
    const user = await getSessionUser();
    return user ? await sessionFromAppwriteUser(user) : null;
  }
  return getLocalSession();
}

// ── Início de sessão ─────────────────────────────────────────────────────────
export async function signIn(email: string, password: string): Promise<AuthSession> {
  if (remoteEnabled) {
    const { loginWithAppwrite, describeAuthError } = await appwriteAuth();
    try {
      const user = await loginWithAppwrite(email.trim(), password);
      clearLocalSession();
      return await sessionFromAppwriteUser(user);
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
    const { signUpWithAppwrite, describeAuthError } = await appwriteAuth();
    try {
      const user = await signUpWithAppwrite(company, password);
      clearLocalSession();
      return await sessionFromAppwriteUser(user);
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
    const { requestRecoveryOTP, describeAuthError } = await appwriteAuth();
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
    const { completeRecoveryOTP, describeRecoveryError } = await appwriteAuth();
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
    const { logoutAppwrite } = await appwriteAuth();
    await logoutAppwrite();
  }
}
