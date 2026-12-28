-- OriginX Supabase schema setup
-- Run this in Supabase SQL Editor.

create extension if not exists pgcrypto;

create table if not exists public.claims (
    id uuid primary key default gen_random_uuid(),
    claim_text text not null,
    created_at timestamptz not null default now()
);

create table if not exists public.verification_history (
    id uuid primary key default gen_random_uuid(),
    claim_text text not null,
    verification_result text,
    verdict text,
    credibility_score numeric,
    summary text,
    sources jsonb,
    created_at timestamptz not null default now()
);

alter table public.verification_history
add column if not exists verdict text;

alter table public.claims enable row level security;
alter table public.verification_history enable row level security;

-- Run this migration before using the server-side service-role key.
-- The anonymous and authenticated browser roles do not have direct table access.
drop policy if exists "Allow anon insert claims" on public.claims;
drop policy if exists "Allow anon select claims" on public.claims;
drop policy if exists "Allow anon insert verification history" on public.verification_history;
drop policy if exists "Allow anon select verification history" on public.verification_history;
revoke all on table public.claims, public.verification_history from anon, authenticated;

grant select, insert on table public.claims, public.verification_history to service_role;
