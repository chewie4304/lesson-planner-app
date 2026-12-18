create table if not exists public.lesson_templates (
  title_key text primary key,
  title text not null,
  subject text not null default '',
  objectives jsonb not null default '[]'::jsonb,
  "procedure" jsonb not null default '[]'::jsonb,
  assessment jsonb not null default '[]'::jsonb,
  materials jsonb not null default '{"textList": [], "links": [], "timeSlots": []}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.lesson_templates enable row level security;

grant select, insert, update on public.lesson_templates to anon, authenticated;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'lesson_templates'
      and policyname = 'lesson_templates_select'
  ) then
    execute 'create policy lesson_templates_select on public.lesson_templates for select to anon, authenticated using (true)';
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'lesson_templates'
      and policyname = 'lesson_templates_insert'
  ) then
    execute 'create policy lesson_templates_insert on public.lesson_templates for insert to anon, authenticated with check (true)';
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'lesson_templates'
      and policyname = 'lesson_templates_update'
  ) then
    execute 'create policy lesson_templates_update on public.lesson_templates for update to anon, authenticated using (true) with check (true)';
  end if;
end
$$;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
    and not exists (
      select 1
      from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'lesson_templates'
    ) then
    alter publication supabase_realtime add table public.lesson_templates;
  end if;
end
$$;
