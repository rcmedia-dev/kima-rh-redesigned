/** Sessão ativa do colaborador (conta Appwrite). */
export interface AuthSession {
  userId: string;
  email: string;
  name: string;
  /** ID da equipa Appwrite que identifica a empresa (tenant). */
  tenantId: string;
}
