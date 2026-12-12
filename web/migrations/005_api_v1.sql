create table if not exists public.api_v1_keys (
  id text primary key check (id ~ '^[a-f0-9]{32}$'),
  owner_id text not null,
  name text not null check (char_length(name) between 1 and 64),
  key_hash text not null unique check (key_hash ~ '^[a-f0-9]{64}$'),
  prefix text not null,
  created_at timestamptz not null default now(),
  last_used_at timestamptz,
  revoked_at timestamptz
);

create index if not exists api_v1_keys_owner on public.api_v1_keys (owner_id, created_at desc);

create or replace function public.create_api_v1_key(p_id text, p_owner_id text, p_name text, p_key_hash text, p_prefix text)
returns table(id text, name text, prefix text, created_at timestamptz, created boolean)
language plpgsql as $$
declare v_created_at timestamptz;
begin
  perform pg_advisory_xact_lock(hashtextextended('api-v1-keys:' || p_owner_id, 0));
  if (select count(*) from public.api_v1_keys where owner_id = p_owner_id and revoked_at is null) >= 10 then
    return query select p_id, p_name, p_prefix, null::timestamptz, false;
    return;
  end if;
  insert into public.api_v1_keys (id, owner_id, name, key_hash, prefix)
    values (p_id, p_owner_id, p_name, p_key_hash, p_prefix)
    returning api_v1_keys.created_at into v_created_at;
  return query select p_id, p_name, p_prefix, v_created_at, true;
end;
$$;

create table if not exists public.api_v1_usage (
  id text primary key check (id ~ '^[a-f0-9]{32}$'),
  owner_id text not null,
  month date not null,
  status text not null check (status in ('pending', 'succeeded')),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '30 minutes')
);

create index if not exists api_v1_usage_month on public.api_v1_usage (owner_id, month, status, expires_at);

create table if not exists public.api_v1_idempotency (
  owner_id text not null,
  key_hash text not null check (key_hash ~ '^[a-f0-9]{64}$'),
  fingerprint text not null check (fingerprint ~ '^[a-f0-9]{64}$'),
  reservation_id text not null check (reservation_id ~ '^[a-f0-9]{32}$'),
  status text not null check (status in ('pending', 'accepted')),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '24 hours'),
  primary key (owner_id, key_hash)
);

create index if not exists api_v1_idempotency_expiry on public.api_v1_idempotency (expires_at);

create or replace function public.reserve_api_v1_idempotency(p_owner_id text, p_key_hash text, p_fingerprint text, p_reservation_id text)
returns text language plpgsql as $$
declare v_status text; v_fingerprint text;
begin
  perform pg_advisory_xact_lock(hashtextextended('api-v1-idempotency:' || p_owner_id || ':' || p_key_hash, 0));
  with expired_rows as (
    select ctid from public.api_v1_idempotency where expires_at <= now()
      order by expires_at limit 100 for update skip locked
  )
  delete from public.api_v1_idempotency where ctid in (select ctid from expired_rows);
  delete from public.api_v1_idempotency where owner_id = p_owner_id and key_hash = p_key_hash and expires_at <= now();
  select status, fingerprint into v_status, v_fingerprint from public.api_v1_idempotency
    where owner_id = p_owner_id and key_hash = p_key_hash;
  if found then
    if v_fingerprint <> p_fingerprint then return 'conflict'; end if;
    return v_status;
  end if;
  insert into public.api_v1_idempotency (owner_id, key_hash, fingerprint, reservation_id, status)
    values (p_owner_id, p_key_hash, p_fingerprint, p_reservation_id, 'pending');
  return 'reserved';
end;
$$;

create or replace function public.accept_api_v1_idempotency(p_owner_id text, p_key_hash text, p_fingerprint text, p_reservation_id text)
returns void language plpgsql as $$
declare v_updated integer;
begin
  update public.api_v1_idempotency set status = 'accepted'
    where owner_id = p_owner_id and key_hash = p_key_hash and fingerprint = p_fingerprint and reservation_id = p_reservation_id
      and status = 'pending' and expires_at > now();
  get diagnostics v_updated = row_count;
  if v_updated <> 1 then raise exception 'API idempotency reservation could not be accepted'; end if;
end;
$$;

create or replace function public.release_api_v1_idempotency(p_owner_id text, p_key_hash text, p_reservation_id text)
returns void language sql as $$
  delete from public.api_v1_idempotency where owner_id = p_owner_id and key_hash = p_key_hash and reservation_id = p_reservation_id and status = 'pending';
$$;

create or replace function public.reserve_api_v1_call(p_owner_id text, p_month date, p_quota integer, p_id text)
returns boolean language plpgsql as $$
declare v_count integer;
begin
  perform pg_advisory_xact_lock(hashtextextended(p_owner_id || ':' || p_month::text, 0));
  select count(*) into v_count from public.api_v1_usage
    where owner_id = p_owner_id and month = p_month
      and (status = 'succeeded' or (status = 'pending' and expires_at > now()));
  if v_count >= p_quota then return false; end if;
  insert into public.api_v1_usage (id, owner_id, month, status) values (p_id, p_owner_id, p_month, 'pending');
  return true;
end;
$$;

create or replace function public.settle_api_v1_call(p_id text, p_key_id text, p_success boolean)
returns void language plpgsql as $$
declare v_updated integer;
begin
  if p_success then
    update public.api_v1_usage set status = 'succeeded' where id = p_id and status = 'pending';
    get diagnostics v_updated = row_count;
    if v_updated <> 1 then raise exception 'API usage reservation could not be settled'; end if;
    update public.api_v1_keys set last_used_at = now() where id = p_key_id and revoked_at is null;
    get diagnostics v_updated = row_count;
    if v_updated <> 1 then raise exception 'API key could not be marked used'; end if;
  else
    delete from public.api_v1_usage where id = p_id and status = 'pending';
  end if;
end;
$$;

revoke all on public.api_v1_keys, public.api_v1_usage from public;
revoke all on public.api_v1_idempotency from public;
revoke all on function public.create_api_v1_key(text, text, text, text, text) from public;
revoke all on function public.reserve_api_v1_call(text, date, integer, text) from public;
revoke all on function public.settle_api_v1_call(text, text, boolean) from public;
revoke all on function public.reserve_api_v1_idempotency(text, text, text, text) from public;
revoke all on function public.accept_api_v1_idempotency(text, text, text, text) from public;
revoke all on function public.release_api_v1_idempotency(text, text, text) from public;
