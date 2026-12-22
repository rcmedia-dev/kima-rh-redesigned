-- Kima RH — garantir configuração mínima (idempotente)
-- Aplicar no SQL Editor do Supabase (projecto Kima).

-- ─── Função de provisionamento (se não existir) ──────────────────────────────
create or replace function public.provision_company(
  p_company_name text,
  p_nif text,
  p_company_email text,
  p_responsible_name text default ''
)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_tenant text;
begin
  if v_uid is null then
    raise exception 'not_authenticated';
  end if;

  perform pg_advisory_xact_lock(hashtext(v_uid::text)::bigint);

  select tenant_id
    into v_tenant
    from public.tenant_memberships
   where user_id = v_uid
   order by created_at asc
   limit 1;

  if v_tenant is not null then
    return v_tenant;
  end if;

  v_tenant := 'tenant-' || gen_random_uuid()::text;

  insert into public.tenant_memberships (user_id, tenant_id, role)
  values (v_uid, v_tenant, 'owner');

  insert into public.tenants (
    id, tenant_id, data, client_updated_at, origin_device, version
  )
  values (
    v_tenant, v_tenant,
    jsonb_build_object(
      'name', coalesce(nullif(btrim(p_company_name), ''), 'Kima RH'),
      'nif', coalesce(btrim(p_nif), ''),
      'email', coalesce(btrim(p_company_email), ''),
      'responsibleName', coalesce(btrim(p_responsible_name), '')
    ),
    now(), 'desktop', 1
  );

  return v_tenant;
end;
$$;

revoke all on function public.provision_company(text, text, text, text) from public;
revoke all on function public.provision_company(text, text, text, text) from anon;
grant execute on function public.provision_company(text, text, text, text) to authenticated;

-- ─── Tabela invites (se não existir) ────────────────────────────────────────
create table if not exists public.invites (
  id                text primary key,
  tenant_id         text not null,
  data              jsonb not null default '{}'::jsonb,
  client_updated_at timestamptz not null default now(),
  deleted_at        timestamptz,
  origin_device     text,
  version           int not null default 1,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

create index if not exists ix_invites_tenant_updated on public.invites (tenant_id, client_updated_at);

alter table public.invites enable row level security;

-- Políticas de isolamento para invites (idempotente)
do $$
declare
  member_check text := 'tenant_id in (select tenant_id from public.tenant_memberships where user_id = auth.uid())';
begin
  execute 'drop policy if exists invites_select_member on public.invites';
  execute format('create policy invites_select_member on public.invites for select to authenticated using (%s)', member_check);
  execute 'drop policy if exists invites_insert_member on public.invites';
  execute format('create policy invites_insert_member on public.invites for insert to authenticated with check (%s)', member_check);
  execute 'drop policy if exists invites_update_member on public.invites';
  execute format('create policy invites_update_member on public.invites for update to authenticated using (%s) with check (%s)', member_check, member_check);
  execute 'drop policy if exists invites_delete_member on public.invites';
  execute format('create policy invites_delete_member on public.invites for delete to authenticated using (%s)', member_check);
end $$;

-- ─── GRANTs para todas as tabelas de domínio ────────────────────────────────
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