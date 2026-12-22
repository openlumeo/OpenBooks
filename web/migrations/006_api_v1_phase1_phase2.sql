-- Phase 1 & 2 API v1 additive, idempotent schema updates.

alter table public.api_v1_keys
  add column if not exists scopes text[] not null default array['runs:write','usage:read'];

alter table public.api_v1_keys
  add column if not exists monthly_cap integer check (monthly_cap is null or monthly_cap >= 0);

alter table public.api_v1_keys
  add column if not exists expires_at timestamptz;

alter table public.api_v1_keys
  add column if not exists revoked_reason text;

alter table public.api_v1_keys
  add column if not exists rotated_from text;

create table if not exists public.api_v1_webhooks (
  id text primary key check (id ~ '^[a-f0-9]{32}$'),
  owner_id text not null,
  url text not null,
  secret_hash text not null check (secret_hash ~ '^[a-f0-9]{64}$'),
  events text[] not null default array[]::text[],
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create index if not exists api_v1_webhooks_owner on public.api_v1_webhooks (owner_id, created_at desc);

create table if not exists public.api_v1_idempotency_cache (
  owner_id text not null,
  key_hash text not null check (key_hash ~ '^[a-f0-9]{64}$'),
  response_status integer not null,
  response_content_type text not null,
  response_body text not null,
  expires_at timestamptz not null default (now() + interval '24 hours'),
  primary key (owner_id, key_hash)
);

create index if not exists api_v1_idempotency_cache_expiry on public.api_v1_idempotency_cache (expires_at);

revoke all on public.api_v1_webhooks from public;
revoke all on public.api_v1_idempotency_cache from public;
