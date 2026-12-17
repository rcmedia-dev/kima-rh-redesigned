-- Kima RH — GRANTs de tabela para o papel `authenticated`
--
-- Diagnóstico (2026-12-17): as tabelas existem e a RLS está ativa, mas um
-- pedido com a chave publicável recebe "permission denied for table ..."
-- (42501). Sem GRANT, nem a RLS chega a ser avaliada: todas as leituras e
-- escritas da app falham, os dados ficam só no localStorage do navegador e
-- perdem-se quando ele é limpo. As migrations anteriores criaram políticas
-- RLS mas nenhum GRANT — em projetos onde os default privileges não
-- concedem acesso ao `authenticated` ao criar tabelas pelo SQL Editor,
-- falta este passo.
--
-- GRANT não abre acesso por si só: a RLS continua a exigir membership no
-- tenant de cada linha (políticas das migrations anteriores). O papel
-- `anon` não recebe nada (e perde qualquer concessão anterior).
--
-- Aplicar no SQL Editor do Supabase, depois de
-- 20261215000000_init.sql e 20261216000000_tenant_isolation.sql.
-- É idempotente: pode correr as vezes que for preciso.

grant usage on schema public to authenticated;

do $$
declare
  t text;
begin
  foreach t in array array[
    'company_settings', 'payroll_rules', 'attendance_settings',
    'employees', 'payroll_entries', 'departments', 'roles',
    'attendance_records', 'leave_requests', 'shifts', 'shift_assignments',
    'events', 'circulars', 'activity', 'invites'
  ]
  loop
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('revoke all on public.%I from anon', t);
  end loop;
end $$;

-- Empresa: a app lê/atualiza o documento do tenant (marca e configurações).
-- A criação continua a ser só pela função SECURITY DEFINER provision_company.
grant select, update on public.tenants to authenticated;
revoke all on public.tenants from anon;

-- Memberships: só leitura das próprias linhas (política memberships_select_own).
-- Escritas apenas via funções SECURITY DEFINER / service_role.
grant select on public.tenant_memberships to authenticated;
revoke all on public.tenant_memberships from anon;
