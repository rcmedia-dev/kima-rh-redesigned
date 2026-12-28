/** Sessão ativa do colaborador (conta Supabase). */
export interface AuthSession {
  userId: string;
  email: string;
  name: string;
  /** ID da empresa (tenant) resolvido pela membership. */
  tenantId: string;
  /** Papel na empresa (usado no registo de atividade). */
  memberRole?: 'owner' | 'rh' | 'colaborador';
}
