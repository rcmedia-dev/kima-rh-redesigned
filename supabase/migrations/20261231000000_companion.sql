-- Kima RH — companheiro no telemóvel (Opção A: mesma conta)
--
-- O desktop autenticado gera um código de uso único (mostrado em QR). O
-- telemóvel, ligado com a MESMA conta Supabase, troca esse código por um
-- pareamento e comunica com o desktop pelo Realtime Broadcast num canal
-- privado `companion:<pair_id>`.
--
-- Regras:
--   - O código só é aceite da mesma conta que o criou (`auth.uid()`).
--   - O código expira em 5 minutos e só pode ser usado uma vez.
--   - Depois de pareado, o telemóvel tem um segredo próprio (guardado só em
--     hash) que valida cada comando recebido pelo desktop.
--   - O canal privado só autoriza o dono do pareamento (políticas em
--     realtime.messages).
--
-- É idempotente. Aplicar depois de 20261229000000_personal_area_audit.sql.

-- ─── 1. Tabela de pareamentos ────────────────────────────────────────────────

create table if not exists public.companion_pairings (
  id                text primary key,
  user_id           uuid not null references auth.users (id) on delete cascade,
  tenant_id         text not null,
  desktop_device_id text not null,
  code_hash         text not null unique,
  phone_secret_hash text,
  phone_device_id   text,
  created_at        timestamptz not null default now(),
  expires_at        timestamptz not null,
  used_at           timestamptz,
  last_seen_at      timestamptz,
  revoked_at        timestamptz
);

create index if not exists ix_companion_pairings_user
  on public.companion_pairings (user_id, used_at, revoked_at, expires_at);

alter table public.companion_pairings enable row level security;

drop policy if exists companion_pairings_select_own on public.companion_pairings;
create policy companion_pairings_select_own on public.companion_pairings
  for select to authenticated
  using (user_id = auth.uid());

-- Escrita só através das funções abaixo (security definer).
revoke all on public.companion_pairings from public, anon;
grant select on public.companion_pairings to authenticated;
grant all on public.companion_pairings to service_role;

-- ─── 2. Funções de pareamento ────────────────────────────────────────────────

-- Cria um código de uso único para a conta autenticada num dos seus tenants.
create or replace function public.create_companion_pairing(
  p_code_hash text,
  p_device_id text,
  p_tenant_id text,
  p_ttl_seconds int default 300
)
returns table (pair_id text, expires_at timestamptz)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_id text;
  v_expires timestamptz;
  v_ttl int := greatest(60, least(coalesce(p_ttl_seconds, 300), 900));
begin
  if v_user is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;

  if not exists (
    select 1 from public.tenant_memberships m
     where m.user_id = v_user and m.tenant_id = p_tenant_id
  ) then
    raise exception 'tenant not allowed' using errcode = '42501';
  end if;

  if p_code_hash is null or length(p_code_hash) < 32 or coalesce(p_device_id, '') = '' then
    raise exception 'invalid pairing request';
  end if;

  -- Limpa códigos expirados desta conta (não toca em pareamentos ativos).
  delete from public.companion_pairings p
   where p.user_id = v_user
     and p.used_at is null
     and (p.expires_at <= now() or p.revoked_at is not null);

  v_id := 'cp_' || replace(gen_random_uuid()::text, '-', '');
  v_expires := now() + make_interval(secs => v_ttl);

  insert into public.companion_pairings
    (id, user_id, tenant_id, desktop_device_id, code_hash, expires_at)
  values
    (v_id, v_user, p_tenant_id, p_device_id, p_code_hash, v_expires);

  pair_id := v_id;
  expires_at := v_expires;
  return next;
end;
$$;

-- Troca o código do QR por um pareamento. Só funciona na mesma conta que o criou.
create or replace function public.redeem_companion_pairing(
  p_code_hash text,
  p_secret_hash text,
  p_phone_device_id text
)
returns table (pair_id text, tenant_id text, desktop_device_id text)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_pair text;
  v_tenant text;
  v_desktop text;
begin
  if v_user is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;

  if p_code_hash is null or length(p_code_hash) < 32
     or p_secret_hash is null or length(p_secret_hash) < 32
     or coalesce(p_phone_device_id, '') = '' then
    raise exception 'invalid pairing request';
  end if;

  update public.companion_pairings p
     set used_at = now(),
         phone_secret_hash = p_secret_hash,
         phone_device_id = p_phone_device_id,
         last_seen_at = now(),
         -- O QR caduca em minutos; o pareamento fica ativo por 30 dias.
         expires_at = now() + interval '30 days'
   where p.code_hash = p_code_hash
     and p.user_id = v_user
     and p.used_at is null
     and p.revoked_at is null
     and p.expires_at > now()
  returning p.id, p.tenant_id, p.desktop_device_id
       into v_pair, v_tenant, v_desktop;

  if not found then
    return;
  end if;

  pair_id := v_pair;
  tenant_id := v_tenant;
  desktop_device_id := v_desktop;
  return next;
end;
$$;

-- Desliga um telemóvel (o desktop e o telemóvel podem revogar o mesmo par).
create or replace function public.revoke_companion_pairing(p_pair_id text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_updated int;
begin
  if v_user is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;

  update public.companion_pairings p
     set revoked_at = now()
   where p.id = p_pair_id
     and p.user_id = v_user
     and p.revoked_at is null;

  get diagnostics v_updated = row_count;
  return v_updated > 0;
end;
$$;

-- Atualiza a marca de presença do telemóvel (opcional, chamada depois de cada comando).
create or replace function public.touch_companion_pairing(p_pair_id text, p_secret_hash text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_updated int;
begin
  if v_user is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;

  update public.companion_pairings p
     set last_seen_at = now()
   where p.id = p_pair_id
     and p.user_id = v_user
     and p.phone_secret_hash = p_secret_hash
     and p.used_at is not null
     and p.revoked_at is null
     and p.expires_at > now();

  get diagnostics v_updated = row_count;
  return v_updated > 0;
end;
$$;

revoke all on function public.create_companion_pairing(text, text, text, int) from public, anon;
revoke all on function public.redeem_companion_pairing(text, text, text) from public, anon;
revoke all on function public.revoke_companion_pairing(text) from public, anon;
revoke all on function public.touch_companion_pairing(text, text) from public, anon;
grant execute on function public.create_companion_pairing(text, text, text, int) to authenticated;
grant execute on function public.redeem_companion_pairing(text, text, text) to authenticated;
grant execute on function public.revoke_companion_pairing(text) to authenticated;
grant execute on function public.touch_companion_pairing(text, text) to authenticated;

-- ─── 3. Realtime Broadcast: canal privado só para o dono do pareamento ───────

-- O desktop ouve alterações aos seus pareamentos para ligar o canal assim que
-- o telemóvel confirma o QR.
do $$
begin
  begin
    execute 'alter table public.companion_pairings replica identity full';
    execute 'alter publication supabase_realtime add table public.companion_pairings';
  exception when duplicate_object then null;
  end;
end $$;

create or replace function public.is_companion_topic(p_topic text)
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select exists (
    select 1
      from public.companion_pairings p
     where p_topic = 'companion:' || p.id
       and p.user_id = auth.uid()
       and p.used_at is not null
       and p.revoked_at is null
       and p.expires_at > now()
  );
$$;

revoke all on function public.is_companion_topic(text) from public, anon;
grant execute on function public.is_companion_topic(text) to authenticated;

do $$
begin
  begin
    alter table realtime.messages enable row level security;
  exception when insufficient_privilege then null;
  end;
end $$;

drop policy if exists companion_broadcast_read on realtime.messages;
create policy companion_broadcast_read on realtime.messages
  for select to authenticated
  using (public.is_companion_topic(realtime.topic()));

drop policy if exists companion_broadcast_write on realtime.messages;
create policy companion_broadcast_write on realtime.messages
  for insert to authenticated
  with check (public.is_companion_topic(realtime.topic()));

-- As leituras do tópico também usam o mesmo canal privado (broadcast apenas).
drop policy if exists companion_broadcast_update on realtime.messages;
create policy companion_broadcast_update on realtime.messages
  for update to authenticated
  using (public.is_companion_topic(realtime.topic()))
  with check (public.is_companion_topic(realtime.topic()));
