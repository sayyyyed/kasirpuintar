begin;
alter table public.shifts
  add column if not exists closed_by uuid,
  add column if not exists close_reason text,
  add column if not exists close_source text check (close_source in ('owner','employee'));
alter table public.transaction_items
  add column if not exists category_id uuid,
  add column if not exists category_name text;

-- Resolve existing duplicates manually before creating the index. Never delete payroll data.
do $$
begin
  if exists (select user_id from public.shifts where status='open' and deleted_at is null
             group by user_id having count(*) > 1) then
    raise exception 'Ada shift aktif ganda. Tinjau jam kerja dan tutup duplikat sebelum migrasi.';
  end if;
end $$;
create unique index if not exists one_active_shift_per_employee on public.shifts(user_id)
  where status='open' and deleted_at is null;

create or replace function public.protect_shift_closure() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and old.status = 'closed' then
    new.status := old.status;
    new.clock_out_at := old.clock_out_at;
    new.closing_cash := old.closing_cash;
    new.closed_by := old.closed_by;
    new.close_source := old.close_source;
    new.close_reason := old.close_reason;
  elsif new.close_source = 'owner' and (
    new.closed_by is distinct from auth.uid() or not exists (
      select 1 from public.users where id = auth.uid() and role = 'owner'
        and active and deleted_at is null
    )) then
    raise exception 'Owner authentication required';
  end if;
  new.updated_at := clock_timestamp();
  return new;
end $$;
drop trigger if exists protect_shift_closure on public.shifts;
create trigger protect_shift_closure before insert or update on public.shifts
  for each row execute function public.protect_shift_closure();

create or replace function public.end_employee_shift(shift_id uuid, reason text)
returns public.shifts language plpgsql security invoker set search_path = '' as $$
declare result public.shifts;
begin
  if auth.uid() is null or nullif(trim(reason), '') is null then
    raise exception 'Owner and reason required';
  end if;
  update public.shifts set status='closed', clock_out_at=now(), closed_by=auth.uid(),
    close_source='owner', close_reason=trim(reason)
  where id=shift_id and status='open' and deleted_at is null returning * into result;
  if not found then raise exception 'Shift unavailable'; end if;
  return result;
end $$;
revoke execute on function public.end_employee_shift(uuid,text) from public, anon;
grant execute on function public.end_employee_shift(uuid,text) to authenticated;
commit;
