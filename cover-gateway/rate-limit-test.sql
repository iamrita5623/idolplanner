-- V115 test-only persistent per-account fixed-window limits.
create table rita_cover_test_private.request_rate (
 owner_id uuid not null,
 action text not null check(action in ('upload','download')),
 minute_start timestamptz not null,
 hits integer not null check(hits between 1 and 60),
 primary key(owner_id,action)
);
alter table rita_cover_test_private.request_rate enable row level security;
revoke all on rita_cover_test_private.request_rate from public,anon,authenticated;
create function rita_cover_test_private.take_rate(p_owner uuid,p_action text)
returns boolean language plpgsql security invoker set search_path='' as $$
declare cap integer; slot timestamptz; accepted integer;
begin
 if p_owner is null or p_action is null or p_action not in ('upload','download') then return false; end if;
 cap:=case when p_action='upload' then 10 else 60 end;
 slot:=date_trunc('minute',clock_timestamp());
 insert into rita_cover_test_private.request_rate as rr(owner_id,action,minute_start,hits)
 values(p_owner,p_action,slot,1)
 on conflict(owner_id,action) do update set
 minute_start=excluded.minute_start,
 hits=case when rr.minute_start<excluded.minute_start then 1 else rr.hits+1 end
 where rr.minute_start<excluded.minute_start or (rr.minute_start=excluded.minute_start and rr.hits<cap)
 returning hits into accepted;
 return accepted is not null;
end $$;
revoke all on function rita_cover_test_private.take_rate(uuid,text) from public,anon,authenticated;
