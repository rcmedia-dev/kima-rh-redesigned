import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Sessão online: a empresa e o papel vêm sempre da membership no Supabase.
 * Sem membership, a empresa é provisionada no primeiro login (owner).
 */
const mocks = vi.hoisted(() => ({
  resolveMembershipForUser: vi.fn(),
  provisionCompany: vi.fn(),
}));

vi.mock('../supabase/provisioning', () => mocks);

import { resolveSupabaseAccess } from '../auth';
import { ALL_PERMISSIONS, NO_PERMISSIONS, permissionsForRole } from '../permissions';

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
  it('colaborador entra no portal do colaborador', async () => {
    mocks.resolveMembershipForUser.mockResolvedValue({ tenantId: 'tenant-real', role: 'colaborador' });

    await expect(resolveSupabaseAccess(owner)).resolves.toEqual({
      tenantId: 'tenant-real',
      role: 'employee',
      memberRole: 'colaborador',
      permissions: NO_PERMISSIONS,
    });
    expect(mocks.provisionCompany).not.toHaveBeenCalled();
  });

  it('owner tem todas as permissões', async () => {
    mocks.resolveMembershipForUser.mockResolvedValue({ tenantId: 'tenant-real', role: 'owner' });

    await expect(resolveSupabaseAccess(owner)).resolves.toEqual({
      tenantId: 'tenant-real',
      role: 'admin',
      memberRole: 'owner',
      permissions: ALL_PERMISSIONS,
    });
  });

  it('rh fica com as permissões atribuídas, normalizadas', async () => {
    mocks.resolveMembershipForUser.mockResolvedValue({
      tenantId: 'tenant-real',
      role: 'rh',
      permissions: { employees: 'edit', payroll: 'view', dashboard: 'edit', bogus: 'edit' },
    });

    const access = await resolveSupabaseAccess(owner);
    expect(access.role).toBe('admin');
    expect(access.memberRole).toBe('rh');
    expect(access.permissions.employees).toBe('edit');
    expect(access.permissions.payroll).toBe('view');
    expect(access.permissions.leave).toBe('none');
    // Visão Geral é apenas ver.
    expect(access.permissions.dashboard).toBe('view');
  });

  it('sem membership provisiona a empresa no primeiro login como owner', async () => {
    mocks.resolveMembershipForUser.mockResolvedValue(null);
    mocks.provisionCompany.mockResolvedValue('tenant-novo');

    await expect(resolveSupabaseAccess(owner)).resolves.toEqual({
      tenantId: 'tenant-novo',
      role: 'admin',
      memberRole: 'owner',
      permissions: ALL_PERMISSIONS,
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

  it('sem id de utilizador não há acesso (não existe modo local)', async () => {
    await expect(resolveSupabaseAccess({ email: 'demo@empresa.com', name: '' })).rejects.toThrow(
      /Sessão inválida/
    );
    expect(mocks.provisionCompany).not.toHaveBeenCalled();
  });
});

describe('permissionsForRole', () => {
  it('colaborador não tem permissões de gestão', () => {
    expect(permissionsForRole('colaborador', { employees: 'edit' })).toEqual(NO_PERMISSIONS);
  });

  it('rh sem dados fica sem acesso', () => {
    expect(permissionsForRole('rh', null)).toEqual(NO_PERMISSIONS);
  });
});
