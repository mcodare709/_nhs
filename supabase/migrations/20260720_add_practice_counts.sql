alter table public.records
  add column if not exists scripture_count integer not null default 0,
  add column if not exists prostration_count integer not null default 0;

alter table public.records
  drop constraint if exists records_scripture_count_nonnegative,
  drop constraint if exists records_prostration_count_nonnegative;

alter table public.records
  add constraint records_scripture_count_nonnegative check (scripture_count >= 0),
  add constraint records_prostration_count_nonnegative check (prostration_count >= 0);
