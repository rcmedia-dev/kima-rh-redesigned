// O portal do colaborador usa o mesmo tenant ativo do site principal.
import {
  getRemoteTenant,
  setRemoteTenant,
} from '../../../lib/supabase/tenantContext';

export function setTenantId(tenantId: string | null): void {
  setRemoteTenant(tenantId);
}

export function getTenantId(): string {
  return getRemoteTenant();
}
