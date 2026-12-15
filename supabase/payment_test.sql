-- Isolated simulation. Never writes to orders, reviews, tickets or financial systems.
begin;
create schema aegis_test;
revoke all on schema aegis_test from public;
grant usage on schema aegis_test to anon,authenticated;
create table aegis_test.attempts(
 id uuid primary key, reference text not null check(reference ~ '^TEST-[A-Z0-9][A-Z0-9_-]{0,39}$'),
 method text not null check(method in ('UPI','COD')),
 amount bigint not null check(amount between 1 and 9999999999),
 created timestamptz not null default clock_timestamp(),
 expires timestamptz, secret uuid unique, receipt text unique,
 state text not null default 'Pending' check(state in ('Pending','Collected','Mismatch','Reconciled','Failed','Cancelled','Expired')),
 events jsonb not null
);
alter table aegis_test.attempts enable row level security;
revoke all on aegis_test.attempts from public,anon,authenticated;
create unique index one_test_collection on aegis_test.attempts(reference)
 where state in ('Pending','Collected','Mismatch','Reconciled');
create index recent_test_payments on aegis_test.attempts(created desc,id);
create index expiring_test_payments on aegis_test.attempts(expires) where state='Pending';

-- A QR capability discloses only the simulated amount and timeout. Single use.
create function aegis_test.scan(code uuid,action text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare t aegis_test.attempts%rowtype; outcome text;
begin
 select * into t from aegis_test.attempts where secret=code and method='UPI' and state='Pending' for update;
 if not found or t.expires<=clock_timestamp() then raise exception 'Test link unavailable' using errcode='PT410'; end if;
 if action='preview' then return jsonb_build_object('amount',t.amount,'expires',t.expires); end if;
 if action='success' then outcome:='Collected';
 elsif action='fail' then outcome:='Failed';
 else raise exception 'Invalid action' using errcode='22023'; end if;
 update aegis_test.attempts set state=outcome,secret=null,
 events=events||jsonb_build_object('at',clock_timestamp(),'actor','QR simulator','state',outcome)
 where id=t.id;
 return to_jsonb(outcome);
end $$;

create function aegis_test.manage(op text,p jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
 actor uuid:=auth.uid(); lvl text; who text;
 t aegis_test.attempts%rowtype; result text; ref text; cents bigint; detail jsonb:='{}';
begin
 select role into lvl from public.aegis_members where user_id=actor for share;
 if lvl is null or not exists(select from auth.sessions where user_id=actor and id=(auth.jwt()->>'session_id')::uuid
  and (not_after is null or not_after>now())) then raise exception 'Sign in' using errcode='42501'; end if;
 who:=lvl||' '||left(actor::text,8);
 if op in ('list','start') then
  update aegis_test.attempts set state='Expired',secret=null,
   events=events||jsonb_build_object('at',expires,'actor','Timer','state','Expired')
   where state='Pending' and expires<=now();
 end if;
 if op='list' then
  return (select coalesce(jsonb_agg(case when lvl='viewer' then to_jsonb(a)-'secret' else to_jsonb(a) end),'[]')
   from (select * from aegis_test.attempts order by created desc,id limit 100 offset greatest(0,(p->>'offset')::int)) a);
 end if;
 if lvl='viewer' then raise exception 'Read only' using errcode='42501'; end if;
 if op='start' then
  insert into aegis_test.attempts(id,reference,method,amount,expires,secret,events)
  values((p->>'id')::uuid,upper(trim(p->>'reference')),p->>'method',(p->>'amount')::bigint,
   case when p->>'method'='UPI' then clock_timestamp()+interval '10 minutes' end,
   case when p->>'method'='UPI' then gen_random_uuid() end,
   jsonb_build_array(jsonb_build_object('at',clock_timestamp(),'actor',who,'state','Pending')));
  return p->'id';
 end if;
 select * into t from aegis_test.attempts where id=(p->>'id')::uuid for update;
 if not found then raise exception 'Missing test' using errcode='PT404'; end if;
 if t.state='Pending' and t.expires<=clock_timestamp() then raise exception 'Expired' using errcode='PT410';
 elsif op='cancel' and t.state='Pending' then result:='Cancelled';
 elsif op='collect' and t.method='COD' and t.state='Pending' then result:='Collected';
 elsif op='reconcile' and lvl='supervisor' and t.state in ('Collected','Mismatch') then
  ref:=upper(trim(p->>'receipt')); cents:=(p->>'amount')::bigint;
  if ref is null or ref !~ '^TEST-[A-Z0-9][A-Z0-9_-]{0,39}$' or cents is null or cents not between 0 and 9999999999 then
   raise exception 'Test statement required' using errcode='22023';
  end if;
  result:=case when cents=t.amount then 'Reconciled' else 'Mismatch' end;
  detail:=jsonb_build_object('receipt',ref,'amount',cents);
 else raise exception 'Invalid transition' using errcode='PT409';
 end if;
 update aegis_test.attempts set state=result,secret=null,receipt=case when result='Reconciled' then ref end,
  events=events||(jsonb_build_object('at',clock_timestamp(),'actor',who,'state',result)||detail)
  where id=t.id;
 return to_jsonb(result);
end $$;
create function public.aegis_test_checkout(code uuid,action text) returns jsonb
language sql security invoker set search_path='' as $$ select aegis_test.scan(code,action) $$;
create function public.aegis_test_payments(op text,p jsonb) returns jsonb
language sql security invoker set search_path='' as $$ select aegis_test.manage(op,p) $$;
revoke all on all functions in schema aegis_test from public,anon,authenticated;
revoke all on function public.aegis_test_checkout(uuid,text),public.aegis_test_payments(text,jsonb) from public,anon,authenticated;
grant execute on function public.aegis_test_checkout(uuid,text),aegis_test.scan(uuid,text) to anon,authenticated;
grant execute on function public.aegis_test_payments(text,jsonb),aegis_test.manage(text,jsonb) to authenticated;
notify pgrst,'reload schema';
commit;
