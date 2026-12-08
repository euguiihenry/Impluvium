-- Impluvium — Schema para Supabase (Plano Free)
-- Cole e execute este script no SQL Editor do seu projeto Supabase.
-- Tarefas e labels do Ratio ficam no Todoist; Supabase armazena filtros do Impluvium, notas, contas Google e preferências.

drop table if exists public.ratio_tasks;
drop table if exists public.ratio_labels;

create table if not exists public.ratio_filters (
  user_id uuid not null references auth.users(id) on delete cascade,
  id text not null,
  name text not null,
  color text not null,
  scores jsonb not null default '[]'::jsonb,
  include_fixed boolean not null default false,
  categories jsonb not null default '[]'::jsonb,
  label_names jsonb not null default '[]'::jsonb,
  is_preset boolean not null default false,
  primary key (user_id, id)
);

create table if not exists public.quick_notes (
  user_id uuid not null references auth.users(id) on delete cascade,
  id text not null,
  title text not null,
  body text not null default '',
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

create table if not exists public.user_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  todoist_token text not null default '',
  todoist_project_id text not null default '',
  theme text not null default 'system',
  module_prefs jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.user_preferences
  drop column if exists google_calendar_name;
alter table public.user_preferences
  drop column if exists google_calendar_id;
alter table public.user_preferences
  add column if not exists module_prefs jsonb not null default '{}'::jsonb;
alter table public.user_preferences
  add column if not exists todoist_token text not null default '';
alter table public.user_preferences
  add column if not exists todoist_project_id text not null default '';
alter table public.user_preferences
  add column if not exists pluggy_client_id text not null default '';
alter table public.user_preferences
  add column if not exists pluggy_client_secret text not null default '';

create table if not exists public.google_calendar_accounts (
  user_id uuid not null references auth.users(id) on delete cascade,
  id text not null,
  email text not null,
  name text not null,
  picture text,
  calendars jsonb not null default '[]'::jsonb,
  visible_calendar_ids jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

create table if not exists public.open_finance_connections (
  user_id uuid not null references auth.users(id) on delete cascade,
  id text not null,
  item_id text not null,
  connector_name text not null default 'Instituição',
  connector_image_url text,
  status text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

-- Row Level Security: cada usuário só lê e escreve os próprios dados
alter table public.ratio_filters enable row level security;
alter table public.quick_notes enable row level security;
alter table public.user_preferences enable row level security;
alter table public.google_calendar_accounts enable row level security;
alter table public.open_finance_connections enable row level security;

create or replace function public.is_current_user_beta_allowed()
returns boolean
language sql
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.beta_allowed_emails
    where email = lower(trim(coalesce((select auth.jwt() ->> 'email'), '')))
  );
$$;

revoke all on function public.is_current_user_beta_allowed() from public;
grant execute on function public.is_current_user_beta_allowed() to authenticated;

drop policy if exists "ratio_filters_own" on public.ratio_filters;
create policy "ratio_filters_own" on public.ratio_filters
  for all to authenticated
  using ((select auth.uid()) = user_id and public.is_current_user_beta_allowed())
  with check ((select auth.uid()) = user_id and public.is_current_user_beta_allowed());

drop policy if exists "quick_notes_own" on public.quick_notes;
create policy "quick_notes_own" on public.quick_notes
  for all to authenticated
  using ((select auth.uid()) = user_id and public.is_current_user_beta_allowed())
  with check ((select auth.uid()) = user_id and public.is_current_user_beta_allowed());

drop policy if exists "user_preferences_own" on public.user_preferences;
create policy "user_preferences_own" on public.user_preferences
  for all to authenticated
  using ((select auth.uid()) = user_id and public.is_current_user_beta_allowed())
  with check ((select auth.uid()) = user_id and public.is_current_user_beta_allowed());

drop policy if exists "google_calendar_accounts_own" on public.google_calendar_accounts;
create policy "google_calendar_accounts_own" on public.google_calendar_accounts
  for all to authenticated
  using ((select auth.uid()) = user_id and public.is_current_user_beta_allowed())
  with check ((select auth.uid()) = user_id and public.is_current_user_beta_allowed());

drop policy if exists "open_finance_connections_own" on public.open_finance_connections;
create policy "open_finance_connections_own" on public.open_finance_connections
  for all to authenticated
  using ((select auth.uid()) = user_id and public.is_current_user_beta_allowed())
  with check ((select auth.uid()) = user_id and public.is_current_user_beta_allowed());

-- Garante permissões de tabela para usuários autenticados (evita erro 42501)
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on public.ratio_filters to authenticated;
grant select, insert, update, delete on public.quick_notes to authenticated;
grant select, insert, update, delete on public.user_preferences to authenticated;
grant select, insert, update, delete on public.google_calendar_accounts to authenticated;
grant select, insert, update, delete on public.open_finance_connections to authenticated;


-- ============================================================================
-- Controle de Acesso Beta (Códigos com Hash + E-mails Liberados)
-- ============================================================================
create extension if not exists pgcrypto with schema extensions;

create table if not exists public.beta_invites (
  id uuid primary key default gen_random_uuid(),
  code_hash text not null unique,
  max_uses integer not null default 1 check (max_uses > 0),
  uses_count integer not null default 0 check (uses_count >= 0),
  expires_at timestamptz,
  note text,
  created_at timestamptz not null default now()
);

create table if not exists public.beta_allowed_emails (
  email text primary key,
  invite_id uuid references public.beta_invites(id) on delete set null,
  activated_at timestamptz not null default now()
);

-- RLS ativado sem policies públicas: apenas funções SECURITY DEFINER acessam
alter table public.beta_invites enable row level security;
alter table public.beta_allowed_emails enable row level security;

create table if not exists public.beta_rate_limits (
  rate_key text primary key,
  attempts integer not null default 0,
  window_started_at timestamptz not null default now()
);

alter table public.beta_rate_limits enable row level security;

create or replace function public.consume_beta_rate_limit(
  p_key text,
  p_max_attempts integer,
  p_window_minutes integer default 15
) returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row public.beta_rate_limits%rowtype;
  v_cutoff timestamptz := now() - make_interval(mins => greatest(1, p_window_minutes));
begin
  select * into v_row
  from public.beta_rate_limits
  where rate_key = p_key
  for update;

  if not found or v_row.window_started_at < v_cutoff then
    insert into public.beta_rate_limits (rate_key, attempts, window_started_at)
    values (p_key, 1, now())
    on conflict (rate_key) do update
      set attempts = 1, window_started_at = now();
    return true;
  end if;

  if v_row.attempts >= p_max_attempts then
    return false;
  end if;

  update public.beta_rate_limits
  set attempts = attempts + 1
  where rate_key = p_key;

  return true;
end;
$$;

revoke all on function public.consume_beta_rate_limit(text, integer, integer) from public, anon, authenticated;

-- Minicódigo SQL para o administrador gerar um código Beta aleatório de uso único (salva apenas o hash SHA-256):
-- Exemplo de uso no SQL Editor:
--   select public.generate_beta_invite();
create or replace function public.generate_beta_invite()
returns text
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_raw text := upper(encode(extensions.gen_random_bytes(8), 'hex'));
  v_code text := substr(v_raw, 1, 4) || '-' || substr(v_raw, 5, 4) || '-' || substr(v_raw, 9, 4) || '-' || substr(v_raw, 13, 4);
  v_hash text;
begin
  v_hash := encode(extensions.digest(v_code, 'sha256'), 'hex');

  insert into public.beta_invites (code_hash, max_uses)
  values (v_hash, 1);

  return v_code;
end;
$$;

revoke all on function public.generate_beta_invite() from public, anon, authenticated;

-- Verifica se um e-mail já foi liberado no Beta (sem expor a lista de e-mails, com rate-limit)
create or replace function public.check_beta_email_access(p_email text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_email text := lower(trim(coalesce(p_email, '')));
begin
  if v_email = '' or position('@' in v_email) = 0 then
    return false;
  end if;

  if not public.consume_beta_rate_limit('check:' || v_email, 15, 15) then
    return false;
  end if;

  return exists (
    select 1
    from public.beta_allowed_emails
    where email = v_email
  );
end;
$$;

revoke all on function public.check_beta_email_access(text) from public;
grant execute on function public.check_beta_email_access(text) to anon, authenticated;

-- Valida e consome o código Beta no primeiro acesso, liberando o e-mail (com rate-limit contra força bruta)
create or replace function public.redeem_beta_invite(p_email text, p_code text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_email text := lower(trim(coalesce(p_email, '')));
  v_code text := upper(trim(coalesce(p_code, '')));
  v_hash text;
  v_invite public.beta_invites%rowtype;
begin
  if v_email = '' or position('@' in v_email) = 0 then
    return jsonb_build_object('ok', false, 'error', 'Informe um e-mail válido.');
  end if;

  if exists (select 1 from public.beta_allowed_emails where email = v_email) then
    return jsonb_build_object('ok', true, 'alreadyAllowed', true);
  end if;

  if v_code = '' then
    return jsonb_build_object('ok', false, 'error', 'Informe o código de acesso Beta.');
  end if;

  if not public.consume_beta_rate_limit('redeem:' || v_email, 5, 15) then
    return jsonb_build_object('ok', false, 'error', 'Muitas tentativas inválidas. Aguarde 15 minutos e tente novamente.');
  end if;

  v_hash := encode(extensions.digest(v_code, 'sha256'), 'hex');

  select *
  into v_invite
  from public.beta_invites
  where code_hash = v_hash
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'Código Beta inválido.');
  end if;

  if v_invite.expires_at is not null and v_invite.expires_at <= now() then
    return jsonb_build_object('ok', false, 'error', 'Este código Beta expirou.');
  end if;

  if v_invite.uses_count >= v_invite.max_uses then
    return jsonb_build_object('ok', false, 'error', 'Este código Beta já atingiu o limite de usos.');
  end if;

  update public.beta_invites
  set uses_count = uses_count + 1
  where id = v_invite.id;

  insert into public.beta_allowed_emails (email, invite_id)
  values (v_email, v_invite.id)
  on conflict (email) do nothing;

  return jsonb_build_object('ok', true, 'alreadyAllowed', false);
end;
$$;

revoke all on function public.redeem_beta_invite(text, text) from public;
grant execute on function public.redeem_beta_invite(text, text) to anon, authenticated;
