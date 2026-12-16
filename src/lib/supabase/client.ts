import { createClient } from '@supabase/supabase-js';
import type { SupabaseClient } from '@supabase/supabase-js';

/**
 * Cliente Supabase para a versão web (online-first).
 *
 * Usa apenas a chave publicável (`NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`):
 * o acesso é feito com a sessão do utilizador (Supabase Auth) e RLS por
 * tenant. A chave `service_role` nunca entra no bundle — só em funções
 * server-side/Edge Functions.
 *
 * As variáveis `NEXT_PUBLIC_*` são expostas ao Vite via `envPrefix` em
 * `vite.config.ts`; os aliases `VITE_SUPABASE_*` funcionam como alternativa.
 */
export const SUPABASE_URL =
  import.meta.env.NEXT_PUBLIC_SUPABASE_URL?.trim() ||
  import.meta.env.VITE_SUPABASE_URL?.trim() ||
  '';
export const SUPABASE_PUBLISHABLE_KEY =
  import.meta.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim() ||
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim() ||
  '';
const url = SUPABASE_URL;
const publishableKey = SUPABASE_PUBLISHABLE_KEY;

/** Verdadeiro quando o build trouxe URL e chave publicável do Supabase. */
export const SUPABASE_CONFIGURED = Boolean(url && publishableKey);

if (!SUPABASE_CONFIGURED) {
  console.warn(
    '[Kima RH] Supabase não configurado: faltam NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY.'
  );
}

// Sem configuração usamos um domínio reservado só para o cliente ser
// construível; nenhuma chamada deve ser feita nesse estado (ver
// `requireSupabase` nos helpers de BD/auth).
const UNCONFIGURED_URL = 'https://placeholder.supabase.co';

export const supabaseClient: SupabaseClient = createClient(
  SUPABASE_CONFIGURED ? url : UNCONFIGURED_URL,
  SUPABASE_CONFIGURED ? publishableKey : 'placeholder-publishable-key',
  {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  }
);

/** Lança quando o Supabase não está configurado neste build. */
export function requireSupabase(): SupabaseClient {
  if (!SUPABASE_CONFIGURED) {
    throw new Error(
      'Supabase não configurado. Defina NEXT_PUBLIC_SUPABASE_URL e NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY no .env.'
    );
  }
  return supabaseClient;
}

/** Bucket onde ficam o logótipo da empresa e as fotos dos colaboradores. */
export const SUPABASE_MEDIA_BUCKET_ID =
  import.meta.env.VITE_SUPABASE_MEDIA_BUCKET_ID?.trim() || 'media';
