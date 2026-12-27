create table public.zai_core_config (singleton boolean primary key default true check (singleton), gate_hash text not null);
alter table public.zai_core_config enable row level security;
create table public.zai_core_tenants (id uuid primary key default gen_random_uuid(), slug text unique not null, name text not null, enabled boolean not null default true, created_at timestamptz not null default now());
create table public.zai_core_clients (id uuid primary key default gen_random_uuid(), tenant_id uuid not null references public.zai_core_tenants(id), slug text not null, enabled boolean not null default true, scopes text[] not null default array['inference:read','inference:write'], allowed_models text[] not null default array['@cf/meta/llama-3.1-8b-instruct'], requests_per_minute integer not null default 10 check(requests_per_minute between 1 and 1000), daily_quota integer not null default 100 check(daily_quota between 1 and 100000), created_at timestamptz not null default now(), unique(tenant_id,slug));
create index zai_core_clients_tenant_idx on public.zai_core_clients(tenant_id);
create table public.zai_core_client_keys (id uuid primary key default gen_random_uuid(), client_id uuid not null references public.zai_core_clients(id), key_id text unique not null, secret_hash text not null, created_at timestamptz not null default now(), expires_at timestamptz, revoked_at timestamptz, last_used_at timestamptz);
create index zai_core_keys_client_idx on public.zai_core_client_keys(client_id);
create table public.zai_core_requests (request_id uuid primary key, tenant_id uuid not null references public.zai_core_tenants(id), client_id uuid not null references public.zai_core_clients(id), key_id uuid not null references public.zai_core_client_keys(id), model text not null, stream boolean not null default false, status text not null default 'running', error_code text, http_status integer, latency_ms integer, input_chars integer not null default 0, output_chars integer not null default 0, created_at timestamptz not null default now(), finished_at timestamptz);
create index zai_core_requests_client_idx on public.zai_core_requests(client_id,created_at desc);
create index zai_core_requests_tenant_idx on public.zai_core_requests(tenant_id,created_at desc);
create index zai_core_requests_key_idx on public.zai_core_requests(key_id);
create table public.zai_core_rate_limits (client_id uuid not null references public.zai_core_clients(id), window_type text not null, window_start timestamptz not null, request_count integer not null default 0, primary key(client_id,window_type,window_start));
create table public.zai_core_audit (id bigint generated always as identity primary key, client_id uuid references public.zai_core_clients(id), actor_id uuid, action text not null, created_at timestamptz not null default now());
create index zai_core_audit_client_idx on public.zai_core_audit(client_id,created_at desc);
grant select on public.zai_core_tenants,public.zai_core_clients,public.zai_core_requests,public.zai_core_audit to authenticated;
revoke all on public.zai_core_config,public.zai_core_client_keys,public.zai_core_rate_limits from anon,authenticated;
alter table public.zai_core_tenants enable row level security;
alter table public.zai_core_clients enable row level security;
alter table public.zai_core_client_keys enable row level security;
alter table public.zai_core_requests enable row level security;
alter table public.zai_core_rate_limits enable row level security;
alter table public.zai_core_audit enable row level security;
create policy core_admin_read on public.zai_core_tenants for select to authenticated using ((select public.has_role((select auth.uid()),'admin')));
create policy core_admin_read on public.zai_core_clients for select to authenticated using ((select public.has_role((select auth.uid()),'admin')));
create policy core_admin_read on public.zai_core_requests for select to authenticated using ((select public.has_role((select auth.uid()),'admin')));
create policy core_admin_read on public.zai_core_audit for select to authenticated using ((select public.has_role((select auth.uid()),'admin')));

create function public.zai_core_initialize(_gate_hash text) returns void language plpgsql security definer set search_path=public as $$ begin
if not public.has_role(auth.uid(),'admin') then raise exception 'Forbidden'; end if;
if _gate_hash !~ '^[a-f0-9]{64}$' then raise exception 'Invalid configuration'; end if;
insert into public.zai_core_config(singleton,gate_hash) values(true,_gate_hash) on conflict(singleton) do update set gate_hash=excluded.gate_hash;
insert into public.zai_core_audit(actor_id,action) values(auth.uid(),'core.initialize'); end $$;
revoke all on function public.zai_core_initialize(text) from public,anon;
grant execute on function public.zai_core_initialize(text) to authenticated;

create function public.zai_core_authenticate(_gate text,_credential text,_scope text) returns jsonb language plpgsql security definer set search_path=public as $$ declare k public.zai_core_client_keys; c public.zai_core_clients; begin
if not exists(select 1 from public.zai_core_config where gate_hash=encode(extensions.digest(_gate,'sha256'),'hex')) then return jsonb_build_object('code','not_configured'); end if;
if length(_credential)>256 or _credential !~ '^zai_[a-zA-Z0-9_-]{4,64}\.[a-zA-Z0-9_-]{32,128}$' then return jsonb_build_object('code','unauthorized'); end if;
select * into k from public.zai_core_client_keys where key_id=split_part(_credential,'.',1) and secret_hash=encode(extensions.digest(split_part(_credential,'.',2),'sha256'),'hex') and revoked_at is null and (expires_at is null or expires_at>now());
if k.id is null then return jsonb_build_object('code','unauthorized'); end if;
select * into c from public.zai_core_clients where id=k.client_id and enabled;
if c.id is null or not exists(select 1 from public.zai_core_tenants where id=c.tenant_id and enabled) then return jsonb_build_object('code','unauthorized'); end if;
if not (_scope=any(c.scopes)) then return jsonb_build_object('code','forbidden'); end if;
update public.zai_core_client_keys set last_used_at=now() where id=k.id;
return jsonb_build_object('code','ok','client_id',c.id,'tenant_id',c.tenant_id,'key_id',k.id,'allowed_models',c.allowed_models); end $$;
revoke all on function public.zai_core_authenticate(text,text,text) from public,authenticated;
grant execute on function public.zai_core_authenticate(text,text,text) to anon;

create function public.zai_core_begin(_gate text,_credential text,_request_id uuid,_model text,_stream boolean,_input_chars integer) returns jsonb language plpgsql security definer set search_path=public as $$ declare a jsonb; c public.zai_core_clients; minute_start timestamptz:=date_trunc('minute',now()); day_start timestamptz:=date_trunc('day',now() at time zone 'UTC') at time zone 'UTC'; n integer; begin
 a:=public.zai_core_authenticate(_gate,_credential,'inference:write'); if a->>'code'<>'ok' then return a; end if;
 select * into c from public.zai_core_clients where id=(a->>'client_id')::uuid for update;
 if not(_model=any(c.allowed_models)) then return jsonb_build_object('code','model_denied'); end if;
 if _input_chars<1 or _input_chars>32000 then return jsonb_build_object('code','invalid_input'); end if;
 select request_count into n from public.zai_core_rate_limits where client_id=c.id and window_type='minute' and window_start=minute_start;
 if coalesce(n,0)>=c.requests_per_minute then return jsonb_build_object('code','rate_limited','retry_after',greatest(1,ceil(extract(epoch from minute_start+interval '1 minute'-now()))::integer)); end if;
 select request_count into n from public.zai_core_rate_limits where client_id=c.id and window_type='day' and window_start=day_start;
 if coalesce(n,0)>=c.daily_quota then return jsonb_build_object('code','quota_exceeded','retry_after',greatest(1,ceil(extract(epoch from day_start+interval '1 day'-now()))::integer)); end if;
 insert into public.zai_core_requests(request_id,tenant_id,client_id,key_id,model,stream,input_chars) values(_request_id,c.tenant_id,c.id,(a->>'key_id')::uuid,_model,_stream,_input_chars);
 insert into public.zai_core_rate_limits(client_id,window_type,window_start,request_count) values(c.id,'minute',minute_start,1),(c.id,'day',day_start,1) on conflict(client_id,window_type,window_start) do update set request_count=zai_core_rate_limits.request_count+1;
 delete from public.zai_core_rate_limits where client_id=c.id and window_start<day_start-interval '1 day';
 return a; end $$;
revoke all on function public.zai_core_begin(text,text,uuid,text,boolean,integer) from public,authenticated;
grant execute on function public.zai_core_begin(text,text,uuid,text,boolean,integer) to anon;

create function public.zai_core_finish(_gate text,_request_id uuid,_status text,_error_code text,_http_status integer,_latency_ms integer,_output_chars integer) returns void language plpgsql security definer set search_path=public as $$ begin
if not exists(select 1 from public.zai_core_config where gate_hash=encode(extensions.digest(_gate,'sha256'),'hex')) then raise exception 'Forbidden'; end if;
if _status not in ('succeeded','failed','timed_out','aborted') or _output_chars<0 or _latency_ms<0 then raise exception 'Invalid status'; end if;
update public.zai_core_requests set status=_status,error_code=_error_code,http_status=_http_status,latency_ms=_latency_ms,output_chars=_output_chars,finished_at=now() where request_id=_request_id and status='running'; end $$;
revoke all on function public.zai_core_finish(text,uuid,text,text,integer,integer,integer) from public,authenticated;
grant execute on function public.zai_core_finish(text,uuid,text,text,integer,integer,integer) to anon;

create function public.zai_core_provision(_tenant_slug text,_app_slug text,_key_id text,_secret_hash text,_scopes text[],_models text[],_rpm integer,_quota integer) returns uuid language plpgsql security definer set search_path=public as $$ declare t uuid; c uuid; begin
if not public.has_role(auth.uid(),'admin') then raise exception 'Forbidden'; end if;
if _tenant_slug !~ '^[a-z0-9-]{2,64}$' or _app_slug !~ '^[a-z0-9-]{2,64}$' or _key_id !~ '^zai_[a-zA-Z0-9_-]{4,64}$' or _secret_hash !~ '^[a-f0-9]{64}$' or cardinality(_scopes)=0 or not(_scopes<@array['inference:read','inference:write']) or cardinality(_models)=0 then raise exception 'Invalid client'; end if;
insert into public.zai_core_tenants(slug,name) values(_tenant_slug,_tenant_slug) on conflict(slug) do update set name=excluded.name returning id into t;
insert into public.zai_core_clients(tenant_id,slug,scopes,allowed_models,requests_per_minute,daily_quota) values(t,_app_slug,_scopes,_models,_rpm,_quota) on conflict(tenant_id,slug) do update set scopes=excluded.scopes,allowed_models=excluded.allowed_models,requests_per_minute=excluded.requests_per_minute,daily_quota=excluded.daily_quota returning id into c;
insert into public.zai_core_client_keys(client_id,key_id,secret_hash) values(c,_key_id,_secret_hash) on conflict(key_id) do nothing;
if not exists(select 1 from public.zai_core_client_keys where key_id=_key_id and client_id=c and secret_hash=_secret_hash and revoked_at is null) then raise exception 'Key ID unavailable'; end if;
insert into public.zai_core_audit(actor_id,client_id,action) values(auth.uid(),c,'client.provision'); return c; end $$;
revoke all on function public.zai_core_provision(text,text,text,text,text[],text[],integer,integer) from public,anon;
grant execute on function public.zai_core_provision(text,text,text,text,text[],text[],integer,integer) to authenticated;

create function public.zai_core_manage(_client_id uuid,_enabled boolean,_revoke_key uuid default null) returns void language plpgsql security definer set search_path=public as $$ begin
if not public.has_role(auth.uid(),'admin') then raise exception 'Forbidden'; end if;
update public.zai_core_clients set enabled=_enabled where id=_client_id;
if _revoke_key is not null then update public.zai_core_client_keys set revoked_at=coalesce(revoked_at,now()) where id=_revoke_key and client_id=_client_id; end if;
insert into public.zai_core_audit(actor_id,client_id,action) values(auth.uid(),_client_id,case when _revoke_key is not null then 'key.revoke' else 'client.status' end); end $$;
revoke all on function public.zai_core_manage(uuid,boolean,uuid) from public,anon;
grant execute on function public.zai_core_manage(uuid,boolean,uuid) to authenticated;
create function public.zai_core_key_metadata() returns table(id uuid,client_id uuid,key_id text,created_at timestamptz,expires_at timestamptz,revoked_at timestamptz,last_used_at timestamptz) language plpgsql security definer set search_path=public as $$ begin
if not public.has_role(auth.uid(),'admin') then raise exception 'Forbidden'; end if;
return query select k.id,k.client_id,k.key_id,k.created_at,k.expires_at,k.revoked_at,k.last_used_at from public.zai_core_client_keys k order by k.created_at desc limit 100; end $$;
revoke all on function public.zai_core_key_metadata() from public,anon;
grant execute on function public.zai_core_key_metadata() to authenticated;