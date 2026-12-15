import { requireSupabase, SUPABASE_CONFIGURED } from './client';
import { provisionCompany, resolveTenantForUser } from './provisioning';

export type SupabaseUser = {
  id: string;
  email: string;
  name: string;
  /** user_metadata: só perfil visual, nunca autorização */
  user_metadata?: Record<string, unknown>;
};

export function isSupabaseConfigured(): boolean {
  return SUPABASE_CONFIGURED;
}

const assertConfigured = () => {
  if (!SUPABASE_CONFIGURED) throw new Error('Supabase não está configurado.');
};

const toUser = (u: { id: string; email?: string; user_metadata?: Record<string, unknown> }): SupabaseUser => ({
  id: u.id,
  email: u.email ?? '',
  name: typeof u.user_metadata?.name === 'string' ? (u.user_metadata.name as string) : '',
  user_metadata: u.user_metadata ?? {},
});

/** Utilizador da sessão Supabase ativa, ou null. */
export async function getSessionUser(): Promise<SupabaseUser | null> {
  if (!SUPABASE_CONFIGURED) return null;
  try {
    const supabase = requireSupabase();
    const { data } = await supabase.auth.getSession();
    return data.session?.user ? toUser(data.session.user) : null;
  } catch {
    return null;
  }
}

export async function loginWithSupabase(email: string, password: string): Promise<SupabaseUser> {
  assertConfigured();
  const supabase = requireSupabase();
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) throw error;
  if (!data.user) throw new Error('Não foi possível iniciar sessão.');
  return toUser(data.user);
}

export interface CompanySignUp {
  name: string;
  nif: string;
  email: string;
  responsibleName?: string;
}

export async function signUpWithSupabase(
  company: CompanySignUp,
  password: string
): Promise<SupabaseUser> {
  assertConfigured();
  const supabase = requireSupabase();
  // signUp pode criar sessão imediata (se confirmação por e-mail desativada no dashboard)
  const { data, error } = await supabase.auth.signUp({
    email: company.email,
    password,
    options: {
      data: {
        name: company.responsibleName?.trim() || company.name,
        companyName: company.name,
        companyNif: company.nif,
        companyEmail: company.email,
        responsibleName: company.responsibleName?.trim() || '',
      },
    },
  });
  if (error) throw error;

  // Se não houver sessão (confirmação pendente), tenta iniciar com as credenciais.
  if (!data.session) {
    const { error: signInError } = await supabase.auth.signInWithPassword({
      email: company.email,
      password,
    });
    if (signInError) throw signInError;
  }

  await provisionCompany({
    companyName: company.name,
    nif: company.nif,
    companyEmail: company.email,
    responsibleName: company.responsibleName,
  });

  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) throw new Error('Não foi possível concluir o registo.');
  return toUser(userData.user);
}

/**
 * Recuperação por código de 6 dígitos: pede o e-mail de recuperação.
 * Devolve o e-mail (usado como identificador na app); a conclusão usa
 * verifyOtp(type:'recovery') + updateUser.
 * Requer template com {{ .Token }} no dashboard Supabase.
 */
export async function requestRecoveryOTP(email: string): Promise<string> {
  assertConfigured();
  const supabase = requireSupabase();
  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: window.location.origin,
  });
  if (error) throw error;
  return email;
}

export async function completeRecoveryOTP(
  emailOrUserId: string,
  code: string,
  password: string
): Promise<void> {
  assertConfigured();
  const supabase = requireSupabase();
  const { error: verifyError } = await supabase.auth.verifyOtp({
    email: emailOrUserId,
    token: code.trim(),
    type: 'recovery',
  });
  if (verifyError) throw verifyError;
  const { error: updateError } = await supabase.auth.updateUser({ password });
  if (updateError) throw updateError;
}

export async function logoutSupabase(): Promise<void> {
  if (!SUPABASE_CONFIGURED) return;
  try {
    await requireSupabase().auth.signOut();
  } catch {
    // Sessão já inexistente — ignorar.
  }
}

export async function hasSupabaseSession(): Promise<boolean> {
  return (await getSessionUser()) !== null;
}

const isNetworkFailure = (error: unknown): boolean =>
  error instanceof TypeError ||
  (error instanceof Error && /failed to fetch|networkerror|load failed|fetch/i.test(error.message)) ||
  (typeof error === 'object' && error !== null && 'message' in error &&
    /failed to fetch|networkerror|load failed/i.test(String((error as { message: unknown }).message)));

const errorStatus = (error: unknown): number | undefined => {
  if (typeof error === 'object' && error !== null && 'status' in error) {
    const s = (error as { status: unknown }).status;
    return typeof s === 'number' ? s : undefined;
  }
  return undefined;
};

const errorMessage = (error: unknown): string => {
  if (error instanceof Error) return error.message;
  if (typeof error === 'object' && error !== null && 'message' in error)
    return String((error as { message: unknown }).message);
  return '';
};

export function describeAuthError(error: unknown): string {
  const status = errorStatus(error);
  const msg = errorMessage(error);
  const lower = msg.toLowerCase();

  if (status === 400 && /invalid login|invalid credentials/.test(lower))
    return 'E-mail ou palavra-passe inválidos.';
  if (status === 401) return 'E-mail ou palavra-passe inválidos.';
  if (status === 403) return 'Acesso recusado. Confirme o seu acesso à equipa.';
  if (status === 409 || /already registered|already exists|user already/.test(lower))
    return 'Já existe uma conta com este e-mail.';
  if (status === 429 || /rate limit|too many/.test(lower))
    return 'Demasiadas tentativas. Tente novamente dentro de momentos.';
  if (isNetworkFailure(error))
    return 'Não foi possível ligar ao servidor. Se a internet funciona, verifique a ligação ou tente novamente.';
  if (msg) return msg;
  return 'Não foi possível iniciar sessão.';
}

export function describeRecoveryError(error: unknown): string {
  const status = errorStatus(error);
  const msg = errorMessage(error);
  const lower = msg.toLowerCase();
  if (status === 401 || /invalid|expired|token/.test(lower))
    return 'Código inválido ou expirado. Peça um novo código.';
  if (status === 429 || /rate limit|too many/.test(lower))
    return 'Demasiadas tentativas. Tente novamente dentro de momentos.';
  if (isNetworkFailure(error))
    return 'Não foi possível ligar ao servidor. Se a internet funciona, verifique a ligação ou tente novamente.';
  if (msg) return msg;
  return 'Não foi possível atualizar a palavra-passe.';
}

export function isCredentialError(error: unknown): boolean {
  const status = errorStatus(error);
  const lower = errorMessage(error).toLowerCase();
  return status === 401 || status === 403 || /invalid login|invalid credentials/.test(lower);
}

export { resolveTenantForUser };
