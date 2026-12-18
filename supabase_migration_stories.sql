-- ============================================================
-- CLA021POKER - Migration: stories backlog
-- Ejecutar en: Supabase Dashboard > SQL Editor
-- ============================================================

create table if not exists stories (
  id              uuid primary key default gen_random_uuid(),
  room_id         uuid not null references rooms(id) on delete cascade,
  title           text not null,
  status          text not null default 'pending'
                    check (status in ('pending', 'active', 'estimated', 'skipped')),
  sort_order      int not null default 0,
  final_estimate  text,
  round_id        uuid references rounds(id) on delete set null,
  created_at      timestamptz default now()
);

create index if not exists idx_stories_room_order
  on stories(room_id, sort_order);

alter table stories enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_policies where tablename = 'stories' and policyname = 'stories_all'
  ) then
    create policy "stories_all" on stories for all using (true) with check (true);
  end if;
end $$;

-- Realtime (ignorar error si ya está en la publication)
do $$
begin
  alter publication supabase_realtime add table stories;
exception
  when duplicate_object then null;
end $$;
