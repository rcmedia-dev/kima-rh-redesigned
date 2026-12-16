-- Kima RH — fecho do isolamento multi-tenant
--
-- 1. Remove as políticas que deixavam qualquer utilizador autenticado
--    inserir/alterar/apagar as suas próprias memberships (e, com isso,
--    entrar em qualquer tenant).
-- 2. Remove a inserção directa em `tenants` pelo cliente.
-- 3. Cria funções SECURITY DEFINER para as duas únicas operações que
--    precisam de criar memberships:
--      - provision_company(...)        — chamada pelo registo (authenticated)
--      - accept_invite_membership(...) — chamada pela Edge Function
--        accept-invite com a chave service_role.
--
-- Aplicar no SQL Editor do Supabase (depois de 20261215000000_init.sql).

-- ─── 1. Fechar memberships e tenants ────────────────────────────────────────

drop policy if exists memberships_insert_own on public.tenant_memberships;
drop policy if exists memberships_update_own on public.tenant_memberships;
drop policy if exists memberships_delete_own on public.tenant_memberships;

-- Leitura das próprias memberships continua permitida (memberships_select_own).
-- Escrita: só service_role ou funções SECURITY DEFINER abaixo.

drop policy if exists tenants_insert_authenticated on public.tenants;

-- ─── 2. Provisionamento da empresa (registo) ────────────────────────────────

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

  -- Serializa chamadas concorrentes do mesmo utilizador (evita 2 empresas).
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
    id,
    tenant_id,
    data,
    client_updated_at,
    origin_device,
    version
  )
  values (
    v_tenant,
    v_tenant,
    jsonb_build_object(
      'name', coalesce(nullif(btrim(p_company_name), ''), 'Kima RH'),
      'nif', coalesce(btrim(p_nif), ''),
      'email', coalesce(btrim(p_company_email), ''),
      'responsibleName', coalesce(btrim(p_responsible_name), '')
    ),
    now(),
    'desktop',
    1
  );

  return v_tenant;
end;
$$;

revoke all on function public.provision_company(text, text, text, text) from public;
revoke all on function public.provision_company(text, text, text, text) from anon;
grant execute on function public.provision_company(text, text, text, text) to authenticated;

-- ─── 3. Aceite de convite (Edge Function com service_role) ──────────────────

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

  insert into public.tenant_memberships (user_id, tenant_id, role)
  values (p_user_id, v_invite.tenant_id, 'colaborador')
  on conflict (user_id, tenant_id) do nothing;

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

revoke all on function public.accept_invite_membership(text, uuid, text) from public;
revoke all on function public.accept_invite_membership(text, uuid, text) from anon;
revoke all on function public.accept_invite_membership(text, uuid, text) from authenticated;
grant execute on function public.accept_invite_membership(text, uuid, text) to service_role;
