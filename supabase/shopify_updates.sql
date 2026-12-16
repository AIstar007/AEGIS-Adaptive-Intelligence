-- Single-store change signal. Does not contain an order identifier or payload.
create table public.aegis_shop_signal(
 singleton boolean primary key default true check(singleton),
 revision uuid not null default gen_random_uuid()
);
alter table public.aegis_shop_signal enable row level security;
revoke all on public.aegis_shop_signal from public,anon,authenticated;
grant select on public.aegis_shop_signal to authenticated;
grant update(revision),select on public.aegis_shop_signal to service_role;
create policy staff_signal on public.aegis_shop_signal for select to authenticated
 using(exists(select 1 from public.aegis_members where user_id=(select auth.uid()) and role in ('agent','supervisor')));
insert into public.aegis_shop_signal default values;
