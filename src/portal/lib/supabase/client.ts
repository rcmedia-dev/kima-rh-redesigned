// O portal do colaborador usa o mesmo cliente Supabase do site principal.
export {
  requireSupabase,
  SUPABASE_CONFIGURED as supabaseConfigured,
  SUPABASE_URL as supabaseUrl,
  SUPABASE_PUBLISHABLE_KEY as supabasePublishableKey,
} from '../../../lib/supabase/client';
