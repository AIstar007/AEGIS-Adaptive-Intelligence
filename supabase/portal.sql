-- Run once after setup.sql. Safe to repeat. No changes to existing ticket contents.
begin;
alter table public.aegis_tickets add column if not exists last_sender text;
create table if not exists public.aegis_requests(
 ticket integer primary key references public.aegis_tickets(id) on delete cascade,
 customer uuid references auth.users(id) on delete set null,
 title text not null, reference text not null, opened timestamptz not null default now()
);
create index if not exists aegis_customer on public.aegis_requests(customer,opened);
create table if not exists public.aegis_messages(
 id bigint generated always as identity primary key,
 ticket integer not null references public.aegis_requests(ticket) on delete cascade,
 author uuid references auth.users(id) on delete set null,
 sender text not null check(sender in ('Customer','Support')),
 body text not null check(length(body) between 1 and 1500 and body ~ '[^[:space:]]'),
 sent timestamptz not null default clock_timestamp()
);
create index if not exists aegis_thread on public.aegis_messages(ticket,id);
create index if not exists aegis_author on public.aegis_messages(author,sent);
alter table public.aegis_requests enable row level security;
alter table public.aegis_messages enable row level security;
revoke all on public.aegis_requests,public.aegis_messages from public,anon,authenticated;

-- Only return original customer-supplied fields and current status.
create or replace function public.aegis_mine() returns jsonb
language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('id',r.ticket,'subject',r.title,
 'reference',r.reference,'stage',t.stage,'updated',t.updated,'sender',t.last_sender)
 order by t.updated desc,t.id desc),'[]'::jsonb)
 from public.aegis_requests r join public.aegis_tickets t on t.id=r.ticket
 where r.customer=auth.uid()
$$;

create or replace function public.aegis_open(title text,reference text,message text)
returns integer language plpgsql security definer set search_path='' as $$
declare
 actor uuid:=auth.uid();
 stamp bigint:=floor(extract(epoch from clock_timestamp())*1000)::bigint;
 result integer;
begin
 if actor is null or exists(select from public.aegis_members where user_id=actor)
 then raise exception 'Customer account required' using errcode='42501'; end if;
 perform pg_advisory_xact_lock(hashtext(actor::text));
 if (select count(*) from public.aegis_requests where customer=actor and opened>now()-interval '1 hour')>=10
 then raise exception 'Request limit' using errcode='PT429'; end if;
 if title !~ '[^[:space:]]' then raise exception 'Subject required'; end if;
 insert into public.aegis_tickets(subject,"order",amount,owner,priority,stage,due,created,updated,events,last_sender)
 values(trim(title),trim(reference),'','','Normal','Open',stamp+86400000,stamp,stamp,
 jsonb_build_array(jsonb_build_object('at',stamp,'change','Customer request','note','')),'Customer')
 returning id into result;
 insert into public.aegis_requests(ticket,customer,title,reference) values(result,actor,trim(title),trim(reference));
 insert into public.aegis_messages(ticket,author,sender,body) values(result,actor,'Customer',trim(message));
 return result;
end $$;

create or replace function public.aegis_thread(target integer)
returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('sender',m.sender,'body',m.body,'sent',m.sent) order by m.id),'[]'::jsonb)
 from public.aegis_messages m join public.aegis_requests r on r.ticket=m.ticket
 where m.ticket=target and (r.customer=auth.uid() or exists(select from public.aegis_members where user_id=auth.uid()))
$$;

create or replace function public.aegis_reply(target integer,message text)
returns integer language plpgsql security definer set search_path='' as $$
declare
 actor uuid:=auth.uid();
 who text;
 state text;
begin
 if actor is null then raise exception 'Denied' using errcode='42501'; end if;
 perform pg_advisory_xact_lock(hashtext(actor::text));
 select case when r.customer=actor then 'Customer' else 'Support' end,t.stage into who,state
 from public.aegis_requests r join public.aegis_tickets t on t.id=r.ticket
 where t.id=target and (r.customer=actor or exists(select from public.aegis_members
 where user_id=actor and role in ('agent','supervisor'))) for update of t;
 if who is null then raise exception 'Denied' using errcode='42501'; end if;
 if state='Resolved' then raise exception 'Resolved' using errcode='PT409'; end if;
 if who='Customer' and (select count(*) from public.aegis_messages where author=actor and sent>now()-interval '1 minute')>=12
 then raise exception 'Message limit' using errcode='PT429'; end if;
 insert into public.aegis_messages(ticket,author,sender,body) values(target,actor,who,trim(message));
 update public.aegis_tickets set last_sender=who,updated=greatest(updated+1,floor(extract(epoch from clock_timestamp())*1000)::bigint)
 where id=target;
 return target;
end $$;
revoke all on function public.aegis_mine(),public.aegis_open(text,text,text),public.aegis_thread(integer),public.aegis_reply(integer,text) from public,anon,authenticated;
grant execute on function public.aegis_mine(),public.aegis_open(text,text,text),public.aegis_thread(integer),public.aegis_reply(integer,text) to authenticated;
-- Public readiness probe has no table access.
create or replace function public.aegis_portal_ready() returns boolean
language sql stable security invoker set search_path='' as $$ select true $$;
grant execute on function public.aegis_portal_ready() to anon,authenticated;
notify pgrst,'reload schema';
commit;
