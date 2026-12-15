-- Run after setup.sql. Private implementation and authenticated invoker endpoints.
begin;
create schema if not exists aegis_private;
revoke all on schema aegis_private from public,anon,authenticated;
grant usage on schema aegis_private to authenticated;

create table aegis_private.invites(
 email text primary key, code uuid unique not null default gen_random_uuid(),
 assigned text not null check(assigned in ('agent','viewer')),
 expires timestamptz not null default now()+interval '48 hours'
);
create table aegis_private.access_log(
 id bigint generated always as identity primary key, happened timestamptz not null default now(),
 actor uuid not null, operation text not null, target text not null, assigned text
);
create table aegis_private.reviews(
 id uuid primary key, recorded timestamptz not null default now(), reviewer uuid not null,
 reference text not null check(reference ~ '^[A-Za-z0-9][A-Za-z0-9_./-]{0,63}$'),
 method text not null check(method in ('Unknown','UPI','COD','Card','Bank transfer','Other')),
 paid bigint not null check(paid between 1 and 999999999999),
 refunded bigint not null check(refunded between 0 and paid),
 requested bigint not null check(requested between 1 and 999999999999),
 threshold bigint not null check(threshold between 0 and 999999999999),
 intent text not null check(intent in ('yes','no','unknown')),
 verified boolean not null, approved boolean not null,
 decision text generated always as (case when intent='no' then 'Withdrawn'
 when intent<>'yes' then 'Confirm request' when not verified then 'Verify identity'
 when requested>paid-refunded then 'Over balance'
 when requested>threshold and not approved then 'Needs approval' else 'Eligible for review' end) stored
);
create index aegis_review_recent on aegis_private.reviews(recorded desc,id);
create index aegis_review_reference on aegis_private.reviews(reference);
alter table aegis_private.reviews enable row level security;
alter table aegis_private.invites enable row level security;
alter table aegis_private.access_log enable row level security;
revoke all on all tables in schema aegis_private from public,anon,authenticated;

create function aegis_private.tools(op text,p jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
 me uuid:=auth.uid();
 lvl text;
 addr text:=lower(trim(p->>'email'));
 dest uuid;
 newrole text:=p->>'role';
 inv aegis_private.invites%rowtype;
 rid uuid;
begin
 if me is null or not exists(select from auth.sessions where user_id=me
  and id=(auth.jwt()->>'session_id')::uuid and (not_after is null or not_after>now()))
 then raise exception 'Active session required' using errcode='42501'; end if;
 if op in ('invite','cancel','claim','role','remove') then
  perform pg_advisory_xact_lock(9327045);
 end if;
 select role into lvl from public.aegis_members where user_id=me for share;
 if op='claim' then
  select lower(email) into addr from auth.users where id=me and email_confirmed_at is not null;
  delete from aegis_private.invites where email=addr and code=(p->>'code')::uuid and expires>now() returning * into inv;
  if not found or lvl is not null then raise exception 'Invalid invitation' using errcode='42501'; end if;
  newrole:=inv.assigned;
  insert into public.aegis_members(user_id,role) values(me,newrole);
 elsif lvl is null then raise exception 'Membership required' using errcode='42501';
 elsif op='history' then
  return (select coalesce(jsonb_agg(to_jsonb(r)),'[]') from (
   select id,recorded as time,reference as "order",method,paid,refunded,requested,threshold,intent,
   verified as "identity",approved as supervisor,decision,left(reviewer::text,8) as reviewer
   from aegis_private.reviews order by recorded desc,id limit 250 offset greatest(0,(p->>'offset')::int)
  ) r);
 elsif op='record' and lvl in ('agent','supervisor') then
  rid:=(p->>'id')::uuid;
  if (p->>'supervisor')::boolean and lvl<>'supervisor' then raise exception 'Supervisor required' using errcode='42501'; end if;
  insert into aegis_private.reviews(id,reviewer,reference,method,paid,refunded,requested,threshold,intent,verified,approved)
  values(rid,me,p->>'order',p->>'method',(p->>'paid')::bigint,(p->>'refunded')::bigint,(p->>'requested')::bigint,
   (p->>'threshold')::bigint,p->>'intent',(p->>'identity')::boolean,(p->>'supervisor')::boolean)
  on conflict(id) do nothing;
  return (select to_jsonb(decision) from aegis_private.reviews where id=rid and reviewer=me);
 elsif lvl<>'supervisor' then raise exception 'Supervisor required' using errcode='42501';
 elsif op='roster' then
  return jsonb_build_object(
   'members',(select jsonb_agg(jsonb_build_object('id',m.user_id,'email',u.email,'role',m.role,'self',m.user_id=me) order by u.email)
    from public.aegis_members m join auth.users u on u.id=m.user_id),
   'pending',(select coalesce(jsonb_agg(jsonb_build_object('email',email,'role',assigned,'expires',expires)),'[]')
    from aegis_private.invites where expires>now()),
   'audit',(select coalesce(jsonb_agg(to_jsonb(a)),'[]') from
    (select happened,left(actor::text,8) as actor,operation,target,assigned from aegis_private.access_log order by id desc limit 40) a));
 elsif op='invite' then
  if length(addr)>254 or addr !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'
    or exists(select from auth.users u join public.aegis_members m on m.user_id=u.id where lower(u.email)=addr)
  then raise exception 'Check email or existing membership' using errcode='22023'; end if;
  insert into aegis_private.invites(email,assigned) values(addr,newrole)
   on conflict(email) do update set code=excluded.code,assigned=excluded.assigned,expires=excluded.expires returning * into inv;
 elsif op='cancel' then
  delete from aegis_private.invites where email=addr;
  if not found then raise exception 'Missing invitation'; end if;
 elsif op in ('remove','role') then
  dest:=(p->>'id')::uuid;
  if dest=me then raise exception 'Cannot modify yourself' using errcode='42501'; end if;
  select lower(email) into addr from auth.users where id=dest;
  if op='remove' then
   delete from public.aegis_members where user_id=dest and role=p->>'expected';
   newrole:=null;
  else
   update public.aegis_members set role=newrole where user_id=dest and role=p->>'expected';
  end if;
  if not found then raise exception 'Roster changed' using errcode='PT409'; end if;
 else raise exception 'Unsupported operation' using errcode='42501';
 end if;
 insert into aegis_private.access_log(actor,operation,target,assigned) values(me,op,addr,newrole);
 return case when op='invite' then to_jsonb(inv.code) else 'true'::jsonb end;
end $$;
create function public.aegis_tools(op text,p jsonb) returns jsonb
language sql security invoker set search_path='' as $$ select aegis_private.tools(op,p) $$;
revoke all on function aegis_private.tools(text,jsonb),public.aegis_tools(text,jsonb) from public,anon,authenticated;
grant execute on function aegis_private.tools(text,jsonb),public.aegis_tools(text,jsonb) to authenticated;
notify pgrst,'reload schema';
commit;
