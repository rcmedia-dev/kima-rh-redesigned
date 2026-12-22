-- Kima RH — privilégios explícitos para todas as tabelas de domínio
--
-- Corrige erros "permission denied for table ..." (ex.: tenant_memberships,
-- invites) em projectos onde as tabelas foram criadas sem GRANT para o papel
-- `authenticated`. O RLS continua a isolar os dados por tenant.

do $$
declare
  t text;
begin
  foreach t in array array[
    'tenant_memberships', 'tenants',
    'company_settings', 'payroll_rules', 'attendance_settings',
    'employees', 'payroll_entries', 'departments', 'roles',
    'attendance_records', 'leave_requests', 'shifts', 'shift_assignments',
    'events', 'circulars', 'activity', 'invites'
  ]
  loop
    if to_regclass('public.' || t) is not null then
      execute format('grant select, insert, update, delete on public.%I to authenticated', t);
      execute format('grant all on public.%I to service_role', t);
    end if;
  end loop;
end $$;