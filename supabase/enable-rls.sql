-- Liga Row-Level Security em todas as tabelas do schema public, sem policy.
-- O app acessa o banco pelo Drizzle como `postgres` (DATABASE_URL), que ignora RLS.
-- A chave anon do Supabase fica só pro login (magic link) e não lê nem grava dado nenhum.
-- Rode depois de `npm run db:push` e sempre que criar tabela nova.
do $$
declare t text;
begin
  for t in
    select c.relname from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind in ('r', 'p') and not c.relrowsecurity
  loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;
