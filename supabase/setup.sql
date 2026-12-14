-- AEGIS single support team. Run in Supabase SQL Editor as project owner.
-- This creates no members. Add approved Auth user IDs in aegis_members.
begin;
create table if not exists public.aegis_members (
  user_id uuid primary key references auth.users(id) on delete cascade,
  role text not null check (role in ('supervisor','agent','viewer'))
);
create table if not exists public.aegis_tickets (
  id integer generated always as identity primary key,
  subject text not null check (length(trim(subject)) between 1 and 100),
  "order" text not null check ("order" ~ '^[A-Za-z0-9][A-Za-z0-9_./-]{0,63}$'),
  amount text not null check (amount='' or (amount ~ '^[0-9]{1,10}([.][0-9]{1,2})?$' and nullif(amount,'')::numeric>0)),
  owner text not null check(length(owner)<=40),
  priority text not null check(priority in ('Low','Normal','High','Urgent')),
  stage text not null check(stage in ('Open','In progress','Waiting','Resolved')),
  due bigint not null check(due between 0 and 253402300799999),
  created bigint not null, updated bigint not null, resolved bigint,
  events jsonb not null
);
alter table public.aegis_members enable row level security;
alter table public.aegis_tickets enable row level security;
revoke all on public.aegis_members,public.aegis_tickets from public,anon,authenticated;
grant select on public.aegis_members,public.aegis_tickets to authenticated;
drop policy if exists aegis_self on public.aegis_members;
create policy aegis_self on public.aegis_members for select to authenticated
using (user_id=(select auth.uid()));
drop policy if exists aegis_team on public.aegis_tickets;
create policy aegis_team on public.aegis_tickets for select to authenticated
using (exists(select 1 from public.aegis_members where user_id=(select auth.uid())));

-- Only this procedure can write on behalf of app users. It records actor,
-- time and changes itself, under the same row lock as the version check.
create or replace function public.aegis_save(
  ticket_id integer, expected integer, fields jsonb, work_note text
) returns integer language plpgsql security definer set search_path='' as $$
declare
  actor uuid:=auth.uid();
  access_level text;
  previous public.aegis_tickets%rowtype;
  stamp bigint;
  closing boolean;
  details text;
  history jsonb;
  finished bigint;
  result integer;
begin
  select role into access_level from public.aegis_members where user_id=actor for share;
  if access_level is null or access_level='viewer' then
    raise exception 'Write access denied' using errcode='42501';
  end if;
  if ticket_id is not null then
    select * into previous from public.aegis_tickets where id=ticket_id for update;
    if not found or jsonb_array_length(previous.events) is distinct from expected then
      raise exception 'Ticket changed' using errcode='PT409';
    end if;
  end if;
  if access_level <> 'supervisor' and
    (fields->>'stage'='Resolved' or previous.stage='Resolved') then
    raise exception 'Supervisor required' using errcode='42501';
  end if;
  closing:=fields->>'stage'='Resolved' and previous.stage is distinct from 'Resolved';
  if length(work_note)>1500 or (closing and coalesce(work_note,'') !~ '[^[:space:]]') then
    raise exception 'Check work note' using errcode='22023';
  end if;
  select string_agg(k||' → '||(fields->>k),' · ' order by k) into details
    from unnest(array['subject','order','amount','owner','priority','stage','due']) k
    where to_jsonb(previous)->>k is distinct from fields->>k;
  stamp:=floor(extract(epoch from clock_timestamp())*1000)::bigint;
  finished:=case when fields->>'stage'='Resolved' then coalesce(previous.resolved,stamp) end;
  history:=coalesce(previous.events,'[]'::jsonb)||jsonb_build_array(jsonb_build_object(
    'at',stamp,'actor',actor,'closed',closing,'note',coalesce(work_note,''),
    'change',coalesce(details,'Work note')||' · '||access_level||' '||left(actor::text,8)));
  if ticket_id is null then
    insert into public.aegis_tickets(subject,"order",amount,owner,priority,stage,due,created,updated,resolved,events)
    values(fields->>'subject',fields->>'order',fields->>'amount',fields->>'owner',
      fields->>'priority',fields->>'stage',(fields->>'due')::bigint,stamp,stamp,finished,history)
    returning id into result;
  else
    update public.aegis_tickets set subject=fields->>'subject',"order"=fields->>'order',
      amount=fields->>'amount',owner=fields->>'owner',priority=fields->>'priority',
      stage=fields->>'stage',due=(fields->>'due')::bigint,updated=stamp,resolved=finished,events=history
      where id=ticket_id returning id into result;
  end if;
  return result;
end $$;
revoke all on function public.aegis_save(integer,integer,jsonb,text) from public,anon,authenticated;
grant execute on function public.aegis_save(integer,integer,jsonb,text) to authenticated;
notify pgrst,'reload schema';
commit;
