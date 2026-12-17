import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Regressão do bug "dados nunca chegam ao Supabase": com a confirmação de
 * e-mail ativa, o registo não tem sessão e nunca provisiona a empresa; no
 * login seguinte, sem membership, a app caía para um tenant fictício
 * (hash do e-mail) cujas escritas a RLS rejeitava sempre.
 */
const mocks = vi.hoisted(() => ({
  resolveMembershipForUser: vi.fn(),
  provisionCompany: vi.fn(),
}));

vi.mock('../supabase/provisioning', () => mocks);

import { isHashTenantId, resolveSupabaseAccess } from '../auth';

const owner = {
  id: 'user-1',
  email: 'rh@empresa.com',
  name: 'Responsável',
  user_metadata: {
    companyName: 'Empresa X',
    companyNif: '5000000000',
    companyEmail: 'rh@empresa.com',
    responsibleName: 'Responsável',
  },
};

beforeEach(() => {
  vi.clearAllMocks();
});

describe('resolveSupabaseAccess', () => {
  it('usa a membership existente e não provisiona', async () => {
    mocks.resolveMembershipForUser.mockResolvedValue({ tenantId: 'tenant-real', role: 'colaborador' });

    await expect(resolveSupabaseAccess(owner)).resolves.toEqual({
      tenantId: 'tenant-real',
      role: 'employee',
    });
    expect(mocks.provisionCompany).not.toHaveBeenCalled();
  });

  it('sem membership provisiona a empresa no primeiro login', async () => {
    mocks.resolveMembershipForUser.mockResolvedValue(null);
    mocks.provisionCompany.mockResolvedValue('tenant-novo');

    await expect(resolveSupabaseAccess(owner)).resolves.toEqual({
      tenantId: 'tenant-novo',
      role: 'admin',
    });
    expect(mocks.provisionCompany).toHaveBeenCalledWith(
      expect.objectContaining({ companyName: 'Empresa X', nif: '5000000000' })
    );
  });

  it('se o provisionamento falhar, levanta erro em vez de usar um tenant fictício', async () => {
    mocks.resolveMembershipForUser.mockResolvedValue(null);
    mocks.provisionCompany.mockRejectedValue(new Error('permission denied'));

    await expect(resolveSupabaseAccess(owner)).rejects.toThrow(
      /Não foi possível preparar a empresa/
    );
  });

  it('sem id de utilizador mantém o fallback de demonstração', async () => {
    const result = await resolveSupabaseAccess({ email: 'demo@empresa.com', name: '' });

    expect(result.tenantId).toMatch(/^empresa-/);
    expect(mocks.provisionCompany).not.toHaveBeenCalled();
  });
});

describe('isHashTenantId', () => {
  it('reconhece o tenant fictício derivado do e-mail', () => {
    expect(isHashTenantId('empresa-811c9dc501000193')).toBe(true);
    expect(isHashTenantId('tenant-17ea90b8-07d5-4be2-9b56-aeadf81ffc0a')).toBe(false);
    expect(isHashTenantId('demo')).toBe(false);
    expect(isHashTenantId('')).toBe(false);
  });
});
