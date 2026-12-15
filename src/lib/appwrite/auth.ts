import { AppwriteException, ID } from 'appwrite';
import type { Models } from 'appwrite';
import { account } from './client';
import { resetPermissionCache } from './permissions';
import { provisionCompany } from './provisioning';

export type AppwriteUser = Models.User<Models.Preferences>;

/** Verdadeiro quando o endpoint e o projeto Appwrite estão configurados. */
export function isAppwriteConfigured(): boolean {
  return Boolean(
    import.meta.env.VITE_APPWRITE_ENDPOINT?.trim() && import.meta.env.VITE_APPWRITE_PROJECT_ID?.trim()
  );
}

const assertConfigured = () => {
  if (!isAppwriteConfigured()) {
    throw new Error('Appwrite não está configurado.');
  }
};

/** Utilizador da sessão Appwrite ativa, ou null. */
export async function getSessionUser(): Promise<AppwriteUser | null> {
  if (!isAppwriteConfigured()) return null;

  try {
    return await account.get();
  } catch {
    return null;
  }
}

/** Cria uma sessão com e-mail/palavra-passe. */
export async function loginWithAppwrite(email: string, password: string): Promise<AppwriteUser> {
  assertConfigured();

  try {
    await account.deleteSession({ sessionId: 'current' });
  } catch {
    // Não havia sessão ativa — ignorar.
  }

  await account.createEmailPasswordSession({ email, password });
  resetPermissionCache();
  return account.get();
}

export interface CompanySignUp {
  name: string;
  nif: string;
  email: string;
  responsibleName?: string;
}

/**
 * Cria a conta de empresa no Appwrite e inicia sessão de imediato.
 * O nome legal e o NIF ficam nas preferências do utilizador, para que a mesma
 * empresa seja reconhecida em qualquer dispositivo.
 */
export async function signUpWithAppwrite(
  company: CompanySignUp,
  password: string
): Promise<AppwriteUser> {
  assertConfigured();

  await account.create({
    userId: ID.unique(),
    email: company.email,
    password,
    name: company.responsibleName?.trim() || company.name,
  });
  await account.createEmailPasswordSession({ email: company.email, password });
  resetPermissionCache();

  try {
    await account.updatePrefs({
      companyName: company.name,
      companyNif: company.nif,
      companyEmail: company.email,
      responsibleName: company.responsibleName?.trim() || '',
    });
  } catch (error) {
    // A conta já está criada; os dados da empresa podem ser completados depois.
    console.warn('[Kima RH] não foi possível guardar os dados da empresa no Appwrite.', error);
  }

  // Cria a equipa (tenant) da empresa e liga a conta a ela. Se falhar, a conta
  // fica criada sem empresa e o login seguinte volta a tentar (a função é
  // idempotente); não escondemos o problema do utilizador.
  await provisionCompany({
    companyName: company.name,
    nif: company.nif,
    companyEmail: company.email,
    responsibleName: company.responsibleName,
  });

  resetPermissionCache();
  return account.get();
}

/**
 * Pede um código de recuperação de 6 dígitos por e-mail.
 * Devolve o `userId` necessário para concluir a recuperação.
 */
export async function requestRecoveryOTP(email: string): Promise<string> {
  assertConfigured();

  const token = await account.createRecoveryOTP({ email });
  if (!token.userId) {
    throw new Error('Não foi possível iniciar a recuperação de palavra-passe.');
  }
  return token.userId;
}

/** Conclui a recuperação com o código recebido por e-mail. */
export async function completeRecoveryOTP(
  userId: string,
  code: string,
  password: string
): Promise<void> {
  assertConfigured();
  await account.updateRecoveryOTP({ userId, secret: code, password });
}

/** Termina a sessão Appwrite (se existir). */
export async function logoutAppwrite(): Promise<void> {
  if (!isAppwriteConfigured()) return;

  try {
    await account.deleteSession({ sessionId: 'current' });
  } catch {
    // Sessão já inexistente — ignorar.
  }

  resetPermissionCache();
}

/** Verdadeiro quando há sessão Appwrite válida. */
export async function hasAppwriteSession(): Promise<boolean> {
  return (await getSessionUser()) !== null;
}

/** Ligação falhou antes de chegar ao servidor: CORS, endpoint ou rede do browser. */
const isNetworkFailure = (error: unknown): boolean =>
  error instanceof TypeError ||
  (error instanceof Error &&
    /failed to fetch|networkerror|load failed|fetch/i.test(error.message));

/** Mensagem amigável para erros de autenticação. */
export function describeAuthError(error: unknown): string {
  if (error instanceof AppwriteException) {
    if (error.code === 400) return error.message || 'Dados inválidos. Verifique os campos introduzidos.';
    if (error.code === 401) return 'E-mail ou palavra-passe inválidos.';
    if (error.code === 403) return 'Acesso recusado. Confirme o seu acesso à equipa.';
    if (error.code === 409) return 'Já existe uma conta com este e-mail.';
    if (error.code === 429) return 'Demasiadas tentativas. Tente novamente dentro de momentos.';
    return error.message;
  }

  if (isNetworkFailure(error)) {
    return 'Não foi possível ligar ao servidor. Se a internet funciona, o endereço desta página pode não estar registado no Appwrite (CORS). Abra a app no endereço oficial ou registe este domínio nas plataformas web do projeto.';
  }

  return error instanceof Error ? error.message : 'Não foi possível iniciar sessão.';
}

/** Mensagem amigável para erros de recuperação de palavra-passe. */
export function describeRecoveryError(error: unknown): string {
  if (error instanceof AppwriteException) {
    if (error.code === 401) return 'Código inválido ou expirado. Peça um novo código.';
    if (error.code === 429) return 'Demasiadas tentativas. Tente novamente dentro de momentos.';
    return error.message;
  }

  if (isNetworkFailure(error)) {
    return 'Não foi possível ligar ao servidor. Se a internet funciona, o endereço desta página pode não estar registado no Appwrite (CORS). Abra a app no endereço oficial ou registe este domínio nas plataformas web do projeto.';
  }

  return error instanceof Error ? error.message : 'Não foi possível atualizar a palavra-passe.';
}

/** Verdadeiro se o erro indica credenciais/sessão inválidas (não falha de rede). */
export function isCredentialError(error: unknown): boolean {
  return error instanceof AppwriteException && (error.code === 401 || error.code === 403);
}
