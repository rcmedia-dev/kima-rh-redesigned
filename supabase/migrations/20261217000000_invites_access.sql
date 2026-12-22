-- Kima RH — correcção de acesso à tabela `invites`
--
-- Alguns projectos tinham a tabela `invites` criada sem privilégios para
-- o papel `authenticated` (ou sem políticas RLS), o que fazia o PostgREST
-- responder "permission denied for table invites" ao convidar um colaborador.
-- Esta migração é idempotente: garante a tabela, as políticas e os GRANTs.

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

drop policy if exists invites_select_member on public.invites;
create policy invites_select_member on public.invites
  for select to authenticated
  using (
    tenant_id in (select tenant_id from public.tenant_memberships where user_id = auth.uid())
  );

drop policy if exists invites_insert_member on public.invites;
create policy invites_insert_member on public.invites
  for insert to authenticated
  with check (
    tenant_id in (select tenant_id from public.tenant_memberships where user_id = auth.uid())
  );

drop policy if exists invites_update_member on public.invites;
create policy invites_update_member on public.invites
  for update to authenticated
  using (
    tenant_id in (select tenant_id from public.tenant_memberships where user_id = auth.uid())
  )
  with check (
    tenant_id in (select tenant_id from public.tenant_memberships where user_id = auth.uid())
  );

drop policy if exists invites_delete_member on public.invites;
create policy invites_delete_member on public.invites
  for delete to authenticated
  using (
    tenant_id in (select tenant_id from public.tenant_memberships where user_id = auth.uid())
  );

-- Privilégios explícitos (o RLS continua a isolar por tenant).
grant select, insert, update, delete on public.invites to authenticated;
grant all on public.invites to service_role;