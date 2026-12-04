-- V107 REVIEW DRAFT ONLY. Not a migration. Never run on production.
-- Gateway must use a dedicated server-only DB connection and verified owner.
begin;
create schema rita_cover_test_private;
revoke all on schema rita_cover_test_private from public, anon, authenticated;
create table rita_cover_test_private.quota (
 singleton boolean primary key default true check(singleton),
 enabled boolean not null default false,
 limit_bytes bigint not null default 0 check(limit_bytes between 0 and 1000000000),
 headroom_bytes bigint not null default 0 check(headroom_bytes>=0),
 baseline_bytes bigint not null default 0 check(baseline_bytes>=0),
 usage_verified_at timestamptz,
 check(headroom_bytes<=limit_bytes)
);
insert into rita_cover_test_private.quota(singleton) values(true);
create table rita_cover_test_private.media (
 id uuid primary key,
 owner_id uuid not null,
 request_key text not null check(char_length(request_key) between 1 and 128),
 digest text not null check(digest ~ '^[0-9a-f]{64}$'),
 kind text not null check(kind in ('event','fandom')),
 bytes integer not null check(bytes between 1 and 1000000),
 state text not null default 'reserved' check(state in ('reserved','uploading','uncertain','stored','released')),
 created_at timestamptz not null default now(),
 unique(owner_id,request_key)
);
create index media_owner_state on rita_cover_test_private.media(owner_id,state);
alter table rita_cover_test_private.quota enable row level security;
alter table rita_cover_test_private.media enable row level security;
revoke all on all tables in schema rita_cover_test_private from public, anon, authenticated;
-- INVOKER, not exposed by Data API. Only grant execution to a dedicated server role after review.
create function rita_cover_test_private.reserve_cover(p_owner uuid,p_id uuid,p_key text,p_digest text,p_kind text,p_bytes integer)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
 q rita_cover_test_private.quota%rowtype;
 old rita_cover_test_private.media%rowtype;
 occupied bigint;
begin
 if p_owner is null or p_id is null or p_key is null or char_length(p_key) not between 1 and 128
 or p_digest is null or p_digest !~ '^[0-9a-f]{64}$' or p_kind is null or p_kind not in ('event','fandom')
 or p_bytes is null or p_bytes not between 1 and 1000000 then return jsonb_build_object('ok',false,'reason','invalid'); end if;
 select * into q from rita_cover_test_private.quota where singleton for update;
 if not found then return jsonb_build_object('ok',false,'reason','unavailable'); end if;
 select * into old from rita_cover_test_private.media where owner_id=p_owner and request_key=p_key;
 if found then
   if old.digest<>p_digest or old.bytes<>p_bytes or old.kind<>p_kind then return jsonb_build_object('ok',false,'reason','idempotency-conflict'); end if;
   return jsonb_build_object('ok',true,'id',old.id,'state',old.state,'bytes',old.bytes);
 end if;
 if not q.enabled or q.usage_verified_at is null or q.usage_verified_at>now() or q.usage_verified_at<now()-interval '15 minutes' then return jsonb_build_object('ok',false,'reason','unavailable'); end if;
 if (select count(*) from rita_cover_test_private.media where owner_id=p_owner and state in ('reserved','uploading','uncertain'))>=3 then return jsonb_build_object('ok',false,'reason','pending-limit'); end if;
 select coalesce(sum(bytes),0) into occupied from rita_cover_test_private.media where state<>'released';
 if q.baseline_bytes::numeric+q.headroom_bytes+occupied+p_bytes>q.limit_bytes then return jsonb_build_object('ok',false,'reason','quota-full'); end if;
 insert into rita_cover_test_private.media(id,owner_id,request_key,digest,kind,bytes) values(p_id,p_owner,p_key,p_digest,p_kind,p_bytes);
 return jsonb_build_object('ok',true,'id',p_id,'state','reserved','bytes',p_bytes);
end $$;
revoke all on function rita_cover_test_private.reserve_cover(uuid,uuid,text,text,text,integer) from public,anon,authenticated;
-- No role grants, bucket creation, configuration enablement or production access in this draft.
commit;
