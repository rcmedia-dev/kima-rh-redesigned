-- Kima RH — esquema inicial no Supabase (substitui o Appwrite)
--
-- Modelo: cada tabela de domínio guarda o documento da app como JSONB em
-- `data` (campos camelCase), mais colunas de topo de isolamento/sync:
-- id, tenant_id, client_updated_at, deleted_at, origin_device, version.
--
-- Isolamento multi-tenant: RLS exige que o utilizador autenticado tenha uma
-- linha em `tenant_memberships` para o `tenant_id` da linha. As políticas
-- são `TO authenticated` COM predicado de posse/membership — `authenticated`
-- sozinho não autoriza nada.
--
-- Como aplicar: Supabase Dashboard → SQL Editor → colar este ficheiro →
-- Run. (Não há CLI/MCP configurado neste ambiente.)
--
-- Depois, em Authentication → Providers → Email: ativar Email/Password.
-- Para a recuperação por código de 6 dígitos usada pela app, o template
-- de e-mail "Reset password" deve incluir {{ .Token }}; a app chama
-- verifyOtp(type=recovery) + updateUser(password). Sem isso, o Supabase
-- envia apenas o link de recuperação.

create extension if not exists pgcrypto;

-- ─── Tabelas ────────────────────────────────────────────────────────────────

create table if not exists public.tenant_memberships (
  user_id     uuid not null references auth.users (id) on delete cascade,
  tenant_id   text not null,
  role        text not null default 'owner',
  created_at  timestamptz not null default now(),
  primary key (user_id, tenant_id)
);

create table if not exists public.tenants (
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

-- Tabelas de domínio com o mesmo formato genérico.
do $$
declare
  t text;
begin
  foreach t in array array[
    'company_settings',
    'payroll_rules',
    'attendance_settings',
    'employees',
    'payroll_entries',
    'departments',
    'roles',
    'attendance_records',
    'leave_requests',
    'shifts',
    'shift_assignments',
    'events',
    'circulars',
    'activity',
    'invites'
  ]
  loop
    execute format($fmt$
      create table if not exists public.%I (
        id                text primary key,
        tenant_id         text not null,
        data              jsonb not null default '{}'::jsonb,
        client_updated_at timestamptz not null default now(),
        deleted_at        timestamptz,
        origin_device     text,
        version           int not null default 1,
        created_at        timestamptz not null default now(),
        updated_at        timestamptz not null default now()
      )
    $fmt$, t);
    execute format(
      'create index if not exists %I on public.%I (tenant_id, client_updated_at)',
      'ix_' || t || '_tenant_updated', t
    );
  end loop;
end $$;

create index if not exists ix_tenants_tenant on public.tenants (tenant_id);
create index if not exists ix_memberships_tenant on public.tenant_memberships (tenant_id);

-- ─── RLS ────────────────────────────────────────────────────────────────────

alter table public.tenant_memberships enable row level security;
alter table public.tenants enable row level security;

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
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;

-- Memberships: cada utilizador só vê/cria as suas próprias linhas. É esta
-- tabela que as restantes políticas consultam (sem recursão: a política de
-- leitura é apenas `user_id = auth.uid()`).
drop policy if exists memberships_select_own on public.tenant_memberships;
create policy memberships_select_own on public.tenant_memberships
  for select to authenticated
  using (user_id = auth.uid());

drop policy if exists memberships_insert_own on public.tenant_memberships;
create policy memberships_insert_own on public.tenant_memberships
  for insert to authenticated
  with check (user_id = auth.uid());

drop policy if exists memberships_update_own on public.tenant_memberships;
create policy memberships_update_own on public.tenant_memberships
  for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

drop policy if exists memberships_delete_own on public.tenant_memberships;
create policy memberships_delete_own on public.tenant_memberships
  for delete to authenticated
  using (user_id = auth.uid());

-- Tenants: leitura só para membros; criação por qualquer autenticado
-- (linha de uma empresa nova, ainda sem membros resolvidos); escrita por
-- membros. O provisioning insere primeiro a membership e depois o tenant.
drop policy if exists tenants_select_member on public.tenants;
create policy tenants_select_member on public.tenants
  for select to authenticated
  using (
    tenant_id in (select tenant_id from public.tenant_memberships where user_id = auth.uid())
  );

drop policy if exists tenants_insert_authenticated on public.tenants;
create policy tenants_insert_authenticated on public.tenants
  for insert to authenticated
  with check (id = tenant_id);

drop policy if exists tenants_update_member on public.tenants;
create policy tenants_update_member on public.tenants
  for update to authenticated
  using (
    tenant_id in (select tenant_id from public.tenant_memberships where user_id = auth.uid())
  )
  with check (
    tenant_id in (select tenant_id from public.tenant_memberships where user_id = auth.uid())
  );

-- Domínio: todas as operações exigem membership no tenant da linha, em
-- USING e em WITH CHECK (UPDATE sem WITH CHECK deixava mover linhas
-- entre tenants).
do $$
declare
  t text;
  member_check text := 'tenant_id in (select tenant_id from public.tenant_memberships where user_id = auth.uid())';
begin
  foreach t in array array[
    'company_settings', 'payroll_rules', 'attendance_settings',
    'employees', 'payroll_entries', 'departments', 'roles',
    'attendance_records', 'leave_requests', 'shifts', 'shift_assignments',
    'events', 'circulars', 'activity', 'invites'
  ]
  loop
    execute format('drop policy if exists %I on public.%I', t || '_select_member', t);
    execute format(
      'create policy %I on public.%I for select to authenticated using (%s)',
      t || '_select_member', t, member_check
    );
    execute format('drop policy if exists %I on public.%I', t || '_insert_member', t);
    execute format(
      'create policy %I on public.%I for insert to authenticated with check (%s)',
      t || '_insert_member', t, member_check
    );
    execute format('drop policy if exists %I on public.%I', t || '_update_member', t);
    execute format(
      'create policy %I on public.%I for update to authenticated using (%s) with check (%s)',
      t || '_update_member', t, member_check, member_check
    );
    execute format('drop policy if exists %I on public.%I', t || '_delete_member', t);
    execute format(
      'create policy %I on public.%I for delete to authenticated using (%s)',
      t || '_delete_member', t, member_check
    );
  end loop;
end $$;

-- ─── Realtime ───────────────────────────────────────────────────────────────

do $$
declare
  t text;
begin
  foreach t in array array[
    'employees', 'payroll_entries', 'departments', 'roles',
    'payroll_rules', 'company_settings', 'activity',
    'attendance_records', 'leave_requests', 'shifts', 'shift_assignments',
    'events', 'circulars'
  ]
  loop
    execute format('alter table public.%I replica identity full', t);
    begin
      execute format('alter publication supabase_realtime add table public.%I', t);
    exception
      when duplicate_object then null;
    end;
  end loop;
end $$;

-- ─── Storage: bucket `media` ────────────────────────────────────────────────
-- Objetos em `<tenant_id>/<ficheiro>`. Leitura pública (URLs públicas nas
-- fotos/logótipo, como antes); escrita só por membros do tenant da pasta.

insert into storage.buckets (id, name, public)
values ('media', 'media', true)
on conflict (id) do nothing;

drop policy if exists media_select_public on storage.objects;
create policy media_select_public on storage.objects
  for select to public
  using (bucket_id = 'media');

drop policy if exists media_insert_member on storage.objects;
create policy media_insert_member on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'media'
    and (storage.foldername(name))[1] in (
      select tenant_id from public.tenant_memberships where user_id = auth.uid()
    )
  );

drop policy if exists media_update_member on storage.objects;
create policy media_update_member on storage.objects
  for update to authenticated
  using (
    bucket_id = 'media'
    and (storage.foldername(name))[1] in (
      select tenant_id from public.tenant_memberships where user_id = auth.uid()
    )
  )
  with check (
    bucket_id = 'media'
    and (storage.foldername(name))[1] in (
      select tenant_id from public.tenant_memberships where user_id = auth.uid()
    )
  );

drop policy if exists media_delete_member on storage.objects;
create policy media_delete_member on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'media'
    and (storage.foldername(name))[1] in (
      select tenant_id from public.tenant_memberships where user_id = auth.uid()
    )
  );
