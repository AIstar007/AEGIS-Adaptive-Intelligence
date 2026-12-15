-- Server-only journal. No browser role can create or approve a refund directly.
create table public.shopify_sandbox_refunds (
 id uuid primary key default gen_random_uuid(),
 store text not null, order_gid text not null, parent_gid text not null,
 amount bigint not null check(amount>0), paid bigint not null, refunded bigint not null,
 check(refunded>=0 and amount<=paid-refunded),
 state text not null default 'requested' check(state in ('requested','rejected','processing','failed','completed')),
 requester uuid not null, created_at timestamptz not null default now(),
 supervisor uuid, reviewed_at timestamptz, finished_at timestamptz, receipt text,
 check(state='requested' or (supervisor is not null and reviewed_at is not null)),
 check(state<>'completed' or receipt is not null)
);
alter table public.shopify_sandbox_refunds enable row level security;
revoke all on public.shopify_sandbox_refunds from public,anon,authenticated,service_role;
grant select,insert,update(state,supervisor,reviewed_at,finished_at,receipt) on public.shopify_sandbox_refunds to service_role;
create unique index sandbox_active on public.shopify_sandbox_refunds(store,order_gid)
 where state in ('requested','processing');
create unique index sandbox_once on public.shopify_sandbox_refunds(store,order_gid,refunded)
 where state in ('requested','processing','completed');
create index sandbox_history on public.shopify_sandbox_refunds(store,order_gid,created_at desc);
