create or replace function public.get_global_practice_totals()
returns table (scripture_total bigint, prostration_total bigint)
language sql
stable
security definer
set search_path = ''
as $$
  select
    coalesce(sum(records.scripture_count), 0)::bigint,
    coalesce(sum(records.prostration_count), 0)::bigint
  from public.records as records;
$$;

revoke all on function public.get_global_practice_totals() from public;
grant execute on function public.get_global_practice_totals() to authenticated;
