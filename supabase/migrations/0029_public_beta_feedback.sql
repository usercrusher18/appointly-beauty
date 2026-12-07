create table if not exists public.beta_feedback (
  id uuid primary key default gen_random_uuid(),
  category text not null check (category in ('bug', 'suggestion', 'other')),
  message text not null check (char_length(btrim(message)) between 8 and 2000),
  page_path text not null default '/' check (char_length(page_path) <= 500),
  created_at timestamptz not null default now()
);

create index if not exists beta_feedback_created_at_idx
  on public.beta_feedback (created_at desc);

alter table public.beta_feedback enable row level security;

revoke all on table public.beta_feedback from public, anon, authenticated;
grant insert on table public.beta_feedback to service_role;
