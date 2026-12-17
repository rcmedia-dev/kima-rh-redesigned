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
  const supabase = requireSupabase();

  // Último recurso antes de devolver o utilizador guardado (token possivelmente
  // expirado): uma tentativa explícita de renovar a sessão. Sem isto, uma aba
  // com o refresh token já rodado noutra aba resolvia o tenant a partir de um
  // access token morto e caía para a sessão local antiga.
  const tryRefresh = async (): Promise<SupabaseUser | null> => {
    try {
      const { data } = await supabase.auth.refreshSession();
      return data.session?.user ? toUser(data.session.user) : null;
    } catch {
      return null;
    }
  };
  // getSession devolve a sessão guardada, mesmo sem rede. Só um erro com
  // sessão presente indica falha de rede/renovação: tentamos de novo antes
  // de declarar "sem sessão", para um refresh nunca deslogar por engano.
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const { data, error } = await supabase.auth.getSession();
      if (error) {
        if (attempt < 2) {
          await new Promise((resolve) => setTimeout(resolve, 500 * (attempt + 1)));
          continue;
        }
        // Falha persistente: tentar renovar antes de usar o guardado.
        return (await tryRefresh()) ?? storedSessionUser();
      }
      if (data.session?.user) return toUser(data.session.user);
      // Sem sessão em memória: pode estar só guardada (refresh/renovação).
      const stored = storedSessionUser();
      if (!stored) return null;
      const refreshed = await tryRefresh();
      if (refreshed) return refreshed;
      // Confirma no servidor; em falha de rede mantém o utilizador guardado.
      const { data: userData, error: userError } = await supabase.auth.getUser();
      if (userError) return stored;
      return userData.user ? toUser(userData.user) : stored;
    } catch {
      if (attempt < 2) {
        await new Promise((resolve) => setTimeout(resolve, 500 * (attempt + 1)));
        continue;
      }
      return (await tryRefresh()) ?? storedSessionUser();
    }
  }
  return (await tryRefresh()) ?? storedSessionUser();
}

/** Utilizador guardado no localStorage pelo Supabase (último recurso). */
function storedSessionUser(): SupabaseUser | null {
  try {
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const key = window.localStorage.key(i);
      if (!key || !/^sb-.*-auth-token$/.test(key)) continue;
      const raw = window.localStorage.getItem(key);
      if (!raw) continue;
      const parsed = JSON.parse(raw) as { currentSession?: { user?: { id: string; email?: string; user_metadata?: Record<string, unknown> } }; user?: { id: string; email?: string; user_metadata?: Record<string, unknown> } };
      const user = parsed.currentSession?.user ?? parsed.user;
      if (user?.id) return toUser(user);
    }
  } catch {
    // Sem acesso ao armazenamento: sem utilizador guardado.
  }
  return null;
}

/**
 * Ouve mudanças de sessão (login, refresh, expiração, logout noutra aba).
 * Devolve a função de cancelamento da subscrição.
 */
export async function onSupabaseAuthChange(
  callback: (user: SupabaseUser | null) => void
): Promise<() => void> {
  if (!SUPABASE_CONFIGURED) return () => {};
  const supabase = requireSupabase();
  const { data } = supabase.auth.onAuthStateChange((_event, session) => {
    callback(session?.user ? toUser(session.user) : null);
  });
  return () => data.subscription.unsubscribe();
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

  // Sem sessão após o registo: a confirmação por e-mail está ativa.
  // A conta já foi criada e o e-mail de confirmação já foi enviado.
  if (!data.session) {
    throw new Error(
      'Conta criada, mas falta confirmar o e-mail. Verifique a sua caixa de entrada (e a pasta de spam) e clique no link de confirmação. Depois faça login.'
    );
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

/**
 * Altera a palavra-passe do utilizador com sessão ativa, verificando primeiro
 * a palavra-passe atual (re-sign-in). Lança Error com mensagem para a UI.
 */
export async function changeCurrentPassword(
  currentPassword: string,
  newPassword: string
): Promise<void> {
  assertConfigured();
  const supabase = requireSupabase();
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();
  if (userError) throw userError;
  if (!user?.email) throw new Error('Não foi possível confirmar a sessão atual.');

  const { error: signInError } = await supabase.auth.signInWithPassword({
    email: user.email,
    password: currentPassword,
  });
  if (signInError) throw new Error('A palavra-passe atual está incorreta.');

  const { error } = await supabase.auth.updateUser({ password: newPassword });
  if (error) throw new Error(describeAuthError(error));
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

/** Reenvia o e-mail de confirmação de conta ainda não confirmada. */
export async function resendConfirmationEmail(email: string): Promise<void> {
  assertConfigured();
  const supabase = requireSupabase();
  const { error } = await supabase.auth.resend({
    type: 'signup',
    email: email.trim().toLowerCase(),
    options: { emailRedirectTo: window.location.origin },
  });
  if (error) throw error;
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

  // E-mail por confirmar: o Supabase responde 400 "Email not confirmed".
  if (/email not confirmed/.test(lower))
    return 'O e-mail ainda não foi confirmado. Verifique a sua caixa de entrada (e a pasta de spam) e clique no link de confirmação. Depois faça login.';
  if (status === 400 && /invalid login|invalid credentials/.test(lower))
    return 'E-mail ou palavra-passe inválidos.';
  if (status === 400 && /confirm|verification/.test(lower))
    return 'Confirme o seu e-mail antes de entrar. Verifique a caixa de entrada e a pasta de spam.';
  if (status === 403 && /confirm/.test(lower))
    return 'O e-mail ainda não foi confirmado. Verifique a caixa de entrada.';
  if (status === 401) return 'E-mail ou palavra-passe inválidos.';
  if (status === 403) return 'Acesso recusado. Confirme o seu e-mail ou o seu acesso à equipa.';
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
