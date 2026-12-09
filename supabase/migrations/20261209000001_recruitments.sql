-- Recruiting rounds: when AIKU takes applications for a new generation, and
-- where to apply. The home page and Contact announce the round.
--
--   recruitments (generation_number, announced_from, opens_on, closes_on,
--                 announced_until, apply_url)
--     · generation_number is the "9" of the 9기 being recruited. It is not a
--       key to generations: that generation's row is made when its members
--       join, and making it earlier would retire the current generation
--       (members two generations behind the newest become OB).
--
-- The days, all Korean time, run in order:
--   announced_from ≤ opens_on ≤ closes_on ≤ announced_until
--   · from announced_from the round is announced ("곧 시작합니다");
--   · from the start of opens_on to the end of closes_on (23:59) applications are open;
--   · after that, to the end of announced_until, it says applications have closed.
-- Left empty, announced_from is opens_on and announced_until is closes_on.
--
-- Who may read and write: anyone may read (the dates and the link are public);
-- only the server writes (admin canvas and scripts, secret key).

create table public.recruitments (
  id uuid primary key default gen_random_uuid(),
  generation_number smallint not null unique
    constraint recruitments_generation_positive check (generation_number > 0),
  announced_from date not null,
  opens_on date not null,
  closes_on date not null,
  announced_until date not null,
  apply_url text not null
    constraint recruitments_apply_url_format check (apply_url ~* '^https?://'),
  created_at timestamptz not null default now(),
  constraint recruitments_days_ordered check (
    announced_from <= opens_on and opens_on <= closes_on and closes_on <= announced_until
  )
);

create function public.recruitments_fill_announcement()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.announced_from := coalesce(new.announced_from, new.opens_on);
  new.announced_until := coalesce(new.announced_until, new.closes_on);
  return new;
end;
$$;

create trigger recruitments_fill_announcement before insert or update on public.recruitments
  for each row execute function public.recruitments_fill_announcement();

alter table public.recruitments enable row level security;
create policy "Anyone can read recruitments" on public.recruitments
  for select to anon, authenticated using (true);
revoke insert, update, delete, truncate on public.recruitments from anon, authenticated;

-- Admin saves and undos reach this table too.
select public.admin_track('recruitments');
