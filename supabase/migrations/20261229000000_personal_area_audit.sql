-- Kima RH — área pessoal para todos os perfis + auditoria da equipa
--
-- - Qualquer membro do tenant pode ler os dados do colaborador ligado à sua
--   conta (por `accountUserId` ou pelo e-mail) e registar o seu próprio ponto
--   e pedidos de férias, mesmo que o papel `rh` não tenha permissão de gestão
--   nesse módulo.
-- - O ponto pode ser ativado/desativado na configuração (jsonb `enabled`).
-- - O registo de atividade fica disponível a todos os membros; a UI mostra a
--   vista completa apenas ao `owner`.
--
-- É idempotente. Aplicar depois de 20261228000000_team_permissions.sql.

-- ─── 1. Colaborador ligado à conta autenticada ───────────────────────────────

create or replace function public.is_own_employee(p_tenant text, p_employee_id text)
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select exists (
    select 1
      from public.tenant_memberships m
      join public.employees e
        on e.tenant_id = m.tenant_id
       and e.deleted_at is null
     where m.user_id = auth.uid()
       and m.tenant_id = p_tenant
       and e.id = p_employee_id
       and (
         e.data->>'accountUserId' = auth.uid()::text
         or (
           coalesce(auth.jwt()->>'email', '') <> ''
           and lower(btrim(coalesce(e.data->>'email', ''))) = lower(btrim(auth.jwt()->>'email'))
         )
       )
  );
$$;

revoke all on function public.is_own_employee(text, text) from public, anon;
grant execute on function public.is_own_employee(text, text) to authenticated;

-- Verdadeiro se o utilizador pertence ao tenant.
create or replace function public.is_tenant_member(p_tenant text)
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select exists (
    select 1
      from public.tenant_memberships
     where user_id = auth.uid()
       and tenant_id = p_tenant
  );
$$;

revoke all on function public.is_tenant_member(text) from public, anon;
grant execute on function public.is_tenant_member(text) to authenticated;

-- ─── 2. Leitura dos dados pessoais (inclui o próprio RH) ─────────────────────

drop policy if exists employees_select_own on public.employees;
create policy employees_select_own on public.employees
  for select to authenticated
  using (public.is_own_employee(tenant_id, id));

drop policy if exists attendance_records_select_own on public.attendance_records;
create policy attendance_records_select_own on public.attendance_records
  for select to authenticated
  using (public.is_own_employee(tenant_id, data->>'employeeId'));

drop policy if exists leave_requests_select_own on public.leave_requests;
create policy leave_requests_select_own on public.leave_requests
  for select to authenticated
  using (public.is_own_employee(tenant_id, data->>'employeeId'));

drop policy if exists payroll_entries_select_own on public.payroll_entries;
create policy payroll_entries_select_own on public.payroll_entries
  for select to authenticated
  using (public.is_own_employee(tenant_id, data->>'employeeId'));

drop policy if exists shift_assignments_select_own on public.shift_assignments;
create policy shift_assignments_select_own on public.shift_assignments
  for select to authenticated
  using (public.is_own_employee(tenant_id, data->>'employeeId'));

-- Escalas ativas: qualquer membro pode ler os nomes/horários para a área pessoal.
drop policy if exists shifts_select_portal on public.shifts;
create policy shifts_select_portal on public.shifts
  for select to authenticated
  using (public.is_tenant_member(tenant_id));

-- Eventos e comunicados publicados: leitura na área pessoal.
drop policy if exists events_select_portal on public.events;
create policy events_select_portal on public.events
  for select to authenticated
  using (public.is_tenant_member(tenant_id));

drop policy if exists circulars_select_portal on public.circulars;
create policy circulars_select_portal on public.circulars
  for select to authenticated
  using (public.is_tenant_member(tenant_id));

-- Configuração de ponto (ativado/desativado e método): todos os membros leem.
drop policy if exists attendance_settings_select_portal on public.attendance_settings;
create policy attendance_settings_select_portal on public.attendance_settings
  for select to authenticated
  using (public.is_tenant_member(tenant_id));

-- ─── 3. Escrita pessoal: ponto e pedidos de férias ───────────────────────────

drop policy if exists attendance_records_insert_own on public.attendance_records;
create policy attendance_records_insert_own on public.attendance_records
  for insert to authenticated
  with check (
    public.is_own_employee(tenant_id, data->>'employeeId')
    and public.is_tenant_member(tenant_id)
  );

drop policy if exists attendance_records_update_own on public.attendance_records;
create policy attendance_records_update_own on public.attendance_records
  for update to authenticated
  using (public.is_own_employee(tenant_id, data->>'employeeId'))
  with check (public.is_own_employee(tenant_id, data->>'employeeId'));

drop policy if exists leave_requests_insert_own on public.leave_requests;
create policy leave_requests_insert_own on public.leave_requests
  for insert to authenticated
  with check (
    public.is_own_employee(tenant_id, data->>'employeeId')
    and public.is_tenant_member(tenant_id)
  );

-- ─── 4. Atividade: todos os membros registam e leem; a UI restringe ao owner ─

drop policy if exists activity_select_member on public.activity;
create policy activity_select_member on public.activity
  for select to authenticated
  using (public.is_tenant_member(tenant_id));

drop policy if exists activity_insert_member on public.activity;
create policy activity_insert_member on public.activity
  for insert to authenticated
  with check (public.is_tenant_member(tenant_id));

-- ─── 5. Realtime para configuração de ponto ──────────────────────────────────
do $$
begin
  begin
    execute 'alter table public.attendance_settings replica identity full';
    execute 'alter publication supabase_realtime add table public.attendance_settings';
  exception when duplicate_object then null;
  end;
end $$;
