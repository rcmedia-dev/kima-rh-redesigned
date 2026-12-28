-- Kima RH — equipa e permissões (papel `rh`)
--
-- - As memberships passam a ter `permissions` (jsonb), `email` e `display_name`.
-- - A conta principal (`owner`) mantém acesso total.
-- - O papel `rh` só vê/edita os módulos com nível `view` / `edit` atribuído.
-- - O portal do colaborador (`colaborador`) mantém o acesso atual, sem alterações.
-- - A gestão da equipa (convites, permissões, remoção) é exclusiva do `owner`.
--
-- Aplicar no SQL Editor do Supabase depois das migrações anteriores.
-- É idempotente.

-- ─── 1. Colunas novas ────────────────────────────────────────────────────────
alter table public.tenant_memberships
  add column if not exists permissions jsonb not null default '{}'::jsonb;
alter table public.tenant_memberships
  add column if not exists email text;
alter table public.tenant_memberships
  add column if not exists display_name text;

-- ─── 2. Funções auxiliares de autorização (SECURITY DEFINER) ─────────────────

create or replace function public.is_tenant_owner(p_tenant text)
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
       and role = 'owner'
  );
$$;

-- Nível efetivo do utilizador autenticado no módulo: 'edit', 'view' ou 'none'.
-- O colaborador mantém o acesso legacy (comportamento anterior do portal).
create or replace function public.tenant_permission(p_tenant text, p_module text)
returns text
language plpgsql
security definer
stable
set search_path = public
as $$
declare
  v_role text;
  v_perms jsonb;
  v_level text;
begin
  if auth.uid() is null then
    return 'none';
  end if;

  select role, permissions
    into v_role, v_perms
    from public.tenant_memberships
   where user_id = auth.uid()
     and tenant_id = p_tenant
   limit 1;

  if v_role is null then
    return 'none';
  end if;
  if v_role = 'owner' then
    return 'edit';
  end if;
  if v_role = 'colaborador' then
    return 'edit';
  end if;
  if v_role = 'rh' then
    v_level := coalesce(v_perms ->> p_module, 'none');
    if v_level in ('view', 'edit') then
      return v_level;
    end if;
    return 'none';
  end if;
  return 'none';
end;
$$;

-- Verdadeiro se o utilizador é `rh` com o nível indicado no módulo.
create or replace function public.rh_has_permission(p_tenant text, p_module text, p_level text)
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
       and role = 'rh'
       and coalesce(permissions ->> p_module, 'none') = p_level
  );
$$;

revoke all on function public.is_tenant_owner(text) from public, anon;
grant execute on function public.is_tenant_owner(text) to authenticated;
revoke all on function public.tenant_permission(text, text) from public, anon;
grant execute on function public.tenant_permission(text, text) to authenticated;
revoke all on function public.rh_has_permission(text, text, text) from public, anon;
grant execute on function public.rh_has_permission(text, text, text) to authenticated;

-- ─── 3. Memberships: o owner vê toda a equipa do seu tenant ──────────────────
drop policy if exists memberships_select_owner on public.tenant_memberships;
create policy memberships_select_owner on public.tenant_memberships
  for select to authenticated
  using (public.is_tenant_owner(tenant_id));

-- ─── 4. Permissões por módulo nas tabelas de domínio ─────────────────────────
do $$
declare
  tbls text[] := array[
    'employees',
    'payroll_entries', 'payroll_rules',
    'departments', 'roles',
    'attendance_records', 'attendance_settings',
    'leave_requests',
    'shifts', 'shift_assignments',
    'events', 'circulars',
    'company_settings'
  ];
  mods text[] := array[
    'employees',
    'payroll', 'payroll',
    'departments', 'roles',
    'attendance', 'attendance',
    'leave',
    'shifts', 'shifts',
    'events', 'events',
    'settings'
  ];
  i int;
  t text;
  m text;
begin
  for i in 1 .. array_length(tbls, 1) loop
    t := tbls[i];
    m := mods[i];
    if to_regclass('public.' || t) is null then
      continue;
    end if;

    execute format('drop policy if exists %I on public.%I', t || '_select_member', t);
    execute format(
      'create policy %I on public.%I for select to authenticated using (public.tenant_permission(tenant_id, %L) in (''view'',''edit''))',
      t || '_select_member', t, m
    );

    execute format('drop policy if exists %I on public.%I', t || '_insert_member', t);
    execute format(
      'create policy %I on public.%I for insert to authenticated with check (public.tenant_permission(tenant_id, %L) = ''edit'')',
      t || '_insert_member', t, m
    );

    execute format('drop policy if exists %I on public.%I', t || '_update_member', t);
    execute format(
      'create policy %I on public.%I for update to authenticated using (public.tenant_permission(tenant_id, %L) = ''edit'') with check (public.tenant_permission(tenant_id, %L) = ''edit'')',
      t || '_update_member', t, m, m
    );

    execute format('drop policy if exists %I on public.%I', t || '_delete_member', t);
    execute format(
      'create policy %I on public.%I for delete to authenticated using (public.tenant_permission(tenant_id, %L) = ''edit'')',
      t || '_delete_member', t, m
    );
  end loop;
end $$;

-- Empresa (marca/configurações): escrita exige permissão de Configurações.
drop policy if exists tenants_select_member on public.tenants;
create policy tenants_select_member on public.tenants
  for select to authenticated
  using (
    tenant_id in (select tenant_id from public.tenant_memberships where user_id = auth.uid())
  );

drop policy if exists tenants_update_member on public.tenants;
create policy tenants_update_member on public.tenants
  for update to authenticated
  using (public.tenant_permission(tenant_id, 'settings') = 'edit')
  with check (public.tenant_permission(tenant_id, 'settings') = 'edit');

-- ─── 5. Convites: equipa só pelo owner; convites de colaborador por quem gere Funcionários ──
do $$
declare
  invite_rule text :=
    '(public.is_tenant_owner(tenant_id) or (public.rh_has_permission(tenant_id, ''employees'', ''edit'') and coalesce(data->>''role'', ''colaborador'') <> ''rh''))';
begin
  execute 'drop policy if exists invites_select_member on public.invites';
  execute format('create policy invites_select_member on public.invites for select to authenticated using (%s)', invite_rule);
  execute 'drop policy if exists invites_insert_member on public.invites';
  execute format('create policy invites_insert_member on public.invites for insert to authenticated with check (%s)', invite_rule);
  execute 'drop policy if exists invites_update_member on public.invites';
  execute format('create policy invites_update_member on public.invites for update to authenticated using (%s) with check (%s)', invite_rule, invite_rule);
  execute 'drop policy if exists invites_delete_member on public.invites';
  execute format('create policy invites_delete_member on public.invites for delete to authenticated using (%s)', invite_rule);
end $$;

-- ─── 6. RPCs de gestão da equipa (só owner) ──────────────────────────────────

create or replace function public.update_member_permissions(
  p_user_id uuid,
  p_permissions jsonb
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_tenant text;
  v_target_role text;
begin
  if v_uid is null then
    raise exception 'not_authenticated';
  end if;

  select tenant_id
    into v_tenant
    from public.tenant_memberships
   where user_id = v_uid
     and role = 'owner'
   order by created_at asc
   limit 1;

  if v_tenant is null then
    raise exception 'not_allowed';
  end if;

  select role
    into v_target_role
    from public.tenant_memberships
   where user_id = p_user_id
     and tenant_id = v_tenant;

  if v_target_role is null then
    raise exception 'member_not_found';
  end if;
  if v_target_role <> 'rh' then
    raise exception 'not_allowed';
  end if;

  update public.tenant_memberships
     set permissions = coalesce(p_permissions, '{}'::jsonb)
   where user_id = p_user_id
     and tenant_id = v_tenant;
end;
$$;

create or replace function public.remove_team_member(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_tenant text;
  v_target_role text;
begin
  if v_uid is null then
    raise exception 'not_authenticated';
  end if;
  if p_user_id = v_uid then
    raise exception 'not_allowed';
  end if;

  select tenant_id
    into v_tenant
    from public.tenant_memberships
   where user_id = v_uid
     and role = 'owner'
   order by created_at asc
   limit 1;

  if v_tenant is null then
    raise exception 'not_allowed';
  end if;

  select role
    into v_target_role
    from public.tenant_memberships
   where user_id = p_user_id
     and tenant_id = v_tenant;

  if v_target_role is null then
    raise exception 'member_not_found';
  end if;
  if v_target_role <> 'rh' then
    raise exception 'not_allowed';
  end if;

  delete from public.tenant_memberships
   where user_id = p_user_id
     and tenant_id = v_tenant;
end;
$$;

revoke all on function public.update_member_permissions(uuid, jsonb) from public, anon;
grant execute on function public.update_member_permissions(uuid, jsonb) to authenticated;
revoke all on function public.remove_team_member(uuid) from public, anon;
grant execute on function public.remove_team_member(uuid) to authenticated;

-- ─── 7. Aceite de convite: papel e permissões vêm do convite ─────────────────

create or replace function public.accept_invite_membership(
  p_token_hash text,
  p_user_id uuid,
  p_user_email text
)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_invite public.invites%rowtype;
  v_email text := lower(btrim(coalesce(p_user_email, '')));
  v_role text;
  v_perms jsonb;
  v_name text;
begin
  select *
    into v_invite
    from public.invites
   where data->>'tokenHash' = p_token_hash
     and deleted_at is null
   limit 1
   for update;

  if not found then
    raise exception 'invalid_invite';
  end if;

  if coalesce(v_invite.data->>'status', 'Pendente') <> 'Pendente' then
    raise exception 'invite_not_pending';
  end if;

  if coalesce((v_invite.data->>'expiresAt')::timestamptz, now() - interval '1 second') < now() then
    raise exception 'invite_expired';
  end if;

  if v_email = '' or v_email <> lower(btrim(coalesce(v_invite.data->>'email', ''))) then
    raise exception 'email_mismatch';
  end if;

  v_role := case when v_invite.data->>'role' = 'rh' then 'rh' else 'colaborador' end;
  v_perms := case
    when v_role = 'rh' then coalesce(v_invite.data->'permissions', '{}'::jsonb)
    else '{}'::jsonb
  end;
  v_name := coalesce(nullif(btrim(coalesce(v_invite.data->>'name', '')), ''), '');

  insert into public.tenant_memberships (user_id, tenant_id, role, permissions, email, display_name)
  values (p_user_id, v_invite.tenant_id, v_role, v_perms, v_email, v_name)
  on conflict (user_id, tenant_id) do update
    set role = excluded.role,
        permissions = excluded.permissions,
        email = excluded.email,
        display_name = coalesce(nullif(excluded.display_name, ''), public.tenant_memberships.display_name);

  update public.invites
     set data = jsonb_set(
                  jsonb_set(
                    jsonb_set(data, '{status}', '"Aceite"'::jsonb),
                    '{acceptedAt}', to_jsonb(now()::text)
                  ),
                  '{acceptedByUserId}', to_jsonb(p_user_id::text)
                ),
         client_updated_at = now(),
         version = coalesce(version, 1) + 1
   where id = v_invite.id;

  -- Liga a conta ao colaborador da mesma empresa (se existir).
  update public.employees
     set data = jsonb_set(data, '{accountUserId}', to_jsonb(p_user_id::text)),
         client_updated_at = now(),
         version = coalesce(version, 1) + 1
   where tenant_id = v_invite.tenant_id
     and lower(btrim(coalesce(data->>'email', ''))) = v_email
     and deleted_at is null;

  return v_invite.tenant_id;
end;
$$;

revoke all on function public.accept_invite_membership(text, uuid, text) from public, anon, authenticated;
grant execute on function public.accept_invite_membership(text, uuid, text) to service_role;

-- ─── 8. Realtime para a equipa e convites ────────────────────────────────────
do $$
begin
  begin
    execute 'alter table public.tenant_memberships replica identity full';
    execute 'alter publication supabase_realtime add table public.tenant_memberships';
  exception when duplicate_object then null;
  end;
  begin
    execute 'alter table public.invites replica identity full';
    execute 'alter publication supabase_realtime add table public.invites';
  exception when duplicate_object then null;
  end;
end $$;
