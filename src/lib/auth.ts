/**
 * Autenticação do Kima RH.
 *
 * Só existe o modo online (Supabase Auth). Não há contas locais nem
 * sessões de demonstração: as contas são sincronizadas entre dispositivos,
 * a recuperação é feita por código enviado por e-mail e a empresa vem
 * sempre da membership em `tenant_memberships`.
 */

import { permissionsForRole, type MemberRole, type Permissions } from './permissions';

export type UserRole = 'admin' | 'employee';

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
  /** `admin` = painel de RH; `employee` = portal do colaborador. */
  role: UserRole;
  /** Papel na equipa: conta principal, RH convidado ou colaborador. */
  memberRole: MemberRole;
  /** Permissões por módulo (só o papel `rh` tem permissões atribuídas). */
  permissions: Permissions;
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
  /** Utilizador do Supabase associado ao e-mail (verifyOtp recovery). */
  userId?: string;
}

export interface ResetPasswordInput {
  email: string;
  code: string;
  password: string;
  userId?: string;
}

export const ADMIN_EMAIL = 'cornelioteixeira226@gmail.com';
const PASSWORD_MIN_LENGTH = 8;
const OFFLINE_ERROR = 'O acesso online não está configurado nesta instalação.';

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

// ── Supabase (sempre obrigatório) ───────────────────────────────────────────
const supabaseAuth = () => import('./supabase/auth');

async function requireOnline() {
  const api = await supabaseAuth();
  if (!api.isSupabaseConfigured()) {
    throw new Error(OFFLINE_ERROR);
  }
  return api;
}

const toSession = (
  email: string,
  name: string | undefined,
  company: Partial<CompanyProfile> | undefined,
  tenantId: string,
  role: UserRole,
  memberRole: MemberRole,
  permissions: Permissions,
  userId?: string
): AuthSession => {
  const normalizedEmail = email.trim().toLowerCase();
  const companyName = company?.name?.trim() || name?.trim() || normalizedEmail.split('@')[0];

  return {
    email: normalizedEmail,
    name: companyName,
    role,
    memberRole,
    permissions,
    ...(userId ? { userId } : {}),
    tenantId,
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

export interface ResolvedAccess {
  tenantId: string;
  role: UserRole;
  memberRole: MemberRole;
  permissions: Permissions;
}

/**
 * Tenant e papel do utilizador: só a membership em `tenant_memberships`.
 *
 * O `tenantId` nunca é lido de `user_metadata` (o utilizador pode alterá-lo).
 * Utilizador autenticado **sem** membership é provisionado aqui, no primeiro
 * login (a função `provision_company` é idempotente). Isto é indispensável:
 * com a confirmação de e-mail ativa, o registo (`signUpWithSupabase`) não tem
 * sessão e nunca chega a provisionar a empresa — a membership só pode nascer
 * no login seguinte. Também cobre utilizadores criados no dashboard Supabase
 * e contas anteriores à função de provisionamento.
 */
export async function resolveSupabaseAccess(user: SupabaseUserLike): Promise<ResolvedAccess> {
  if (!user.id) {
    throw new Error('Sessão inválida. Volte a iniciar sessão.');
  }

  const { resolveMembershipForUser, provisionCompany } = await import('./supabase/provisioning');
  const membership = await resolveMembershipForUser(user.id).catch(() => null);
  if (membership) {
    const memberRole: MemberRole =
      membership.role === 'colaborador'
        ? 'colaborador'
        : membership.role === 'rh'
          ? 'rh'
          : 'owner';
    return {
      tenantId: membership.tenantId,
      role: memberRole === 'colaborador' ? 'employee' : 'admin',
      memberRole,
      permissions: permissionsForRole(memberRole, membership.permissions),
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
    return {
      tenantId,
      role: 'admin',
      memberRole: 'owner',
      permissions: permissionsForRole('owner'),
    };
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
  return toSession(
    user.email,
    user.name,
    company,
    access.tenantId,
    access.role,
    access.memberRole,
    access.permissions,
    user.id
  );
};

/**
 * Restaura a sessão ativa a partir do Supabase Auth. Sem sessão confirmada
 * devolve `null`; sem ligação ao servidor lança erro (não há sessão local).
 */
export async function restoreSession(): Promise<AuthSession | null> {
  const api = await requireOnline();
  const user = await api.getSessionUser().catch(() => {
    throw new Error('Não foi possível confirmar a sessão. Verifique a ligação e tente outra vez.');
  });
  if (!user) return null;
  return sessionFromSupabaseUser(user);
}

// ── Início de sessão ─────────────────────────────────────────────────────────
export async function signIn(email: string, password: string): Promise<AuthSession> {
  const api = await requireOnline();
  try {
    const user = await api.loginWithSupabase(email.trim(), password);
    return await sessionFromSupabaseUser(user);
  } catch (error) {
    throw new Error(api.describeAuthError(error));
  }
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

  const api = await requireOnline();
  try {
    const user = await api.signUpWithSupabase(company, password);
    return await sessionFromSupabaseUser(user);
  } catch (error) {
    throw new Error(api.describeAuthError(error));
  }
}

// ── Recuperação de palavra-passe ─────────────────────────────────────────────
export async function requestPasswordReset(email: string): Promise<ResetRequestResult> {
  const normalizedEmail = email.trim().toLowerCase();
  if (!isValidEmail(normalizedEmail)) {
    throw new Error('Indique um e-mail válido.');
  }

  const api = await requireOnline();
  try {
    const userId = await api.requestRecoveryOTP(normalizedEmail);
    return { email: normalizedEmail, userId };
  } catch (error) {
    throw new Error(api.describeAuthError(error));
  }
}

export async function resetPassword({
  code,
  password,
  userId,
}: ResetPasswordInput): Promise<void> {
  const problem = passwordProblem(password);
  if (problem) {
    throw new Error(problem);
  }
  if (!userId) {
    throw new Error('Recuperação inválida. Peça um novo código.');
  }

  const api = await requireOnline();
  try {
    await api.completeRecoveryOTP(userId, code.trim(), password);
  } catch (error) {
    throw new Error(api.describeRecoveryError(error));
  }
}

// ── Fim de sessão ────────────────────────────────────────────────────────────
export async function signOut(): Promise<void> {
  const api = await requireOnline();
  await api.logoutSupabase();
}
