-- Run in Supabase SQL Editor (Project: olivox)
-- Setarile (parole mysnep/FanCourier) nu se mai pot citi sau scrie cu cheia publica (anon).
-- Site-ul le citeste doar pe server, cu supabaseAdmin. De rulat DUPA publicarea codului.
-- products, product_categories si articles raman citibile public (catalogul de pe site).
-- Celelalte tabele sunt deja inchise prin RLS; aici li se iau si drepturile. Idempotent.
begin;

alter table public.settings enable row level security;
do $$
declare p record;
begin
  for p in select policyname from pg_policies where schemaname = 'public' and tablename = 'settings' loop
    execute format('drop policy %I on public.settings', p.policyname);
  end loop;
end $$;

revoke all on public.settings from anon, authenticated;
revoke insert, update, delete, truncate on public.products, public.product_categories, public.articles from anon, authenticated;

do $$
begin
  if to_regprocedure('public.exec_sql(text)') is not null then
    revoke all on function public.exec_sql(text) from public, anon, authenticated;
    grant execute on function public.exec_sql(text) to service_role;
  end if;
end $$;

commit;
notify pgrst, 'reload schema';

-- Control: trebuie sa apara "false" la toate coloanele.
select has_table_privilege('anon','public.settings','select') as citeste_setari,
       has_table_privilege('anon','public.settings','update') as scrie_setari,
       has_table_privilege('anon','public.products','update') as scrie_produse;
