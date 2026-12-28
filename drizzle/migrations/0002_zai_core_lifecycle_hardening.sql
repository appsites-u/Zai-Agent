create or replace function public.zai_core_status() returns boolean language plpgsql security definer set search_path=public as $$ begin
if not public.has_role(auth.uid(),'admin') then raise exception 'Forbidden'; end if;
return exists(select 1 from public.zai_core_config); end $$;
revoke all on function public.zai_core_status() from public,anon; grant execute on function public.zai_core_status() to authenticated;

create or replace function public.zai_core_initialize(_gate_hash text) returns void language plpgsql security definer set search_path=public as $$ begin
if not public.has_role(auth.uid(),'admin') then raise exception 'Forbidden'; end if;
if _gate_hash is null or _gate_hash !~ '^[a-f0-9]{64}$' then raise exception 'Invalid configuration'; end if;
insert into public.zai_core_config(singleton,gate_hash) values(true,_gate_hash) on conflict(singleton) do nothing;
if not exists(select 1 from public.zai_core_config where gate_hash=_gate_hash) then raise exception 'Configuration mismatch'; end if;
insert into public.zai_core_audit(actor_id,action) values(auth.uid(),'core.initialize'); end $$;

create function public.zai_core_provision_expiring(_tenant_slug text,_app_slug text,_key_id text,_secret_hash text,_scopes text[],_models text[],_rpm integer,_quota integer,_expires_at timestamptz) returns uuid language plpgsql security definer set search_path=public as $$ declare t uuid; c uuid; begin
if not public.has_role(auth.uid(),'admin') then raise exception 'Forbidden'; end if;
if _tenant_slug is null or _app_slug is null or _key_id is null or _secret_hash is null or _scopes is null or _models is null or _rpm is null or _quota is null or _expires_at is null or _expires_at<=now() or _expires_at>now()+interval '366 days' or _tenant_slug !~ '^[a-z0-9-]{2,64}$' or _app_slug !~ '^[a-z0-9-]{2,64}$' or _key_id !~ '^zai_[a-zA-Z0-9_-]{4,64}$' or _secret_hash !~ '^[a-f0-9]{64}$' or cardinality(_scopes)=0 or array_position(_scopes,null) is not null or not(_scopes<@array['inference:read','inference:write']) or cardinality(_models)=0 or array_position(_models,null) is not null or not(_models<@array['@cf/meta/llama-3.1-8b-instruct']) or _rpm not between 1 and 1000 or _quota not between 1 and 100000 then raise exception 'Invalid client'; end if;
insert into public.zai_core_tenants(slug,name) values(_tenant_slug,_tenant_slug) on conflict(slug) do update set slug=excluded.slug returning id into t;
insert into public.zai_core_clients(tenant_id,slug,scopes,allowed_models,requests_per_minute,daily_quota) values(t,_app_slug,_scopes,_models,_rpm,_quota) on conflict(tenant_id,slug) do update set scopes=excluded.scopes,allowed_models=excluded.allowed_models,requests_per_minute=excluded.requests_per_minute,daily_quota=excluded.daily_quota returning id into c;
insert into public.zai_core_client_keys(client_id,key_id,secret_hash,expires_at) values(c,_key_id,_secret_hash,_expires_at) on conflict(key_id) do nothing;
if not exists(select 1 from public.zai_core_client_keys where key_id=_key_id and client_id=c and secret_hash=_secret_hash and expires_at=_expires_at and expires_at>now() and revoked_at is null) then raise exception 'Key ID unavailable'; end if;
insert into public.zai_core_audit(actor_id,client_id,action) values(auth.uid(),c,'client.provision'); return c; end $$;
revoke all on function public.zai_core_provision_expiring(text,text,text,text,text[],text[],integer,integer,timestamptz) from public,anon; grant execute on function public.zai_core_provision_expiring(text,text,text,text,text[],text[],integer,integer,timestamptz) to authenticated;
create or replace function public.zai_core_provision(_tenant_slug text,_app_slug text,_key_id text,_secret_hash text,_scopes text[],_models text[],_rpm integer,_quota integer) returns uuid language plpgsql security definer set search_path=public as $$ begin
return public.zai_core_provision_expiring(_tenant_slug,_app_slug,_key_id,_secret_hash,_scopes,_models,_rpm,_quota,now()+interval '90 days'); end $$;
comment on function public.zai_core_provision(text,text,text,text,text[],text[],integer,integer) is 'DEPRECATED: use zai_core_provision_expiring with explicit expiry';

create function public.zai_core_rotate(_client_id uuid,_key_id text,_secret_hash text,_expires_at timestamptz) returns void language plpgsql security definer set search_path=public as $$ begin
if not public.has_role(auth.uid(),'admin') then raise exception 'Forbidden'; end if;
perform 1 from public.zai_core_clients where id=_client_id for update; if not found then raise exception 'Client not found'; end if;
if _key_id is null or _secret_hash is null or _expires_at is null or _expires_at<=now() or _expires_at>now()+interval '366 days' or _key_id !~ '^zai_[a-zA-Z0-9_-]{4,64}$' or _secret_hash !~ '^[a-f0-9]{64}$' then raise exception 'Invalid key'; end if;
insert into public.zai_core_client_keys(client_id,key_id,secret_hash,expires_at) values(_client_id,_key_id,_secret_hash,_expires_at) on conflict(key_id) do nothing;
if not exists(select 1 from public.zai_core_client_keys where client_id=_client_id and key_id=_key_id and secret_hash=_secret_hash and expires_at=_expires_at and revoked_at is null and expires_at>now()) then raise exception 'Key ID unavailable'; end if;
insert into public.zai_core_audit(actor_id,client_id,action) values(auth.uid(),_client_id,'key.rotate'); end $$;
revoke all on function public.zai_core_rotate(uuid,text,text,timestamptz) from public,anon; grant execute on function public.zai_core_rotate(uuid,text,text,timestamptz) to authenticated;

create function public.zai_core_tenant_manage(_tenant_id uuid,_name text,_enabled boolean) returns void language plpgsql security definer set search_path=public as $$ begin
if not public.has_role(auth.uid(),'admin') then raise exception 'Forbidden'; end if;
if _name is null or length(trim(_name)) not between 1 and 120 or _enabled is null then raise exception 'Invalid tenant'; end if;
update public.zai_core_tenants set name=trim(_name),enabled=_enabled where id=_tenant_id; if not found then raise exception 'Tenant not found'; end if;
insert into public.zai_core_audit(actor_id,action) values(auth.uid(),'tenant.status'); end $$;
revoke all on function public.zai_core_tenant_manage(uuid,text,boolean) from public,anon; grant execute on function public.zai_core_tenant_manage(uuid,text,boolean) to authenticated;

create function public.zai_core_client_update(_client_id uuid,_scopes text[],_models text[],_rpm integer,_quota integer) returns void language plpgsql security definer set search_path=public as $$ begin
if not public.has_role(auth.uid(),'admin') then raise exception 'Forbidden'; end if;
if _scopes is null or _models is null or _rpm is null or _quota is null or cardinality(_scopes)=0 or array_position(_scopes,null) is not null or not(_scopes<@array['inference:read','inference:write']) or cardinality(_models)=0 or array_position(_models,null) is not null or not(_models<@array['@cf/meta/llama-3.1-8b-instruct']) or _rpm not between 1 and 1000 or _quota not between 1 and 100000 then raise exception 'Invalid client'; end if;
update public.zai_core_clients set scopes=_scopes,allowed_models=_models,requests_per_minute=_rpm,daily_quota=_quota where id=_client_id; if not found then raise exception 'Client not found'; end if;
insert into public.zai_core_audit(actor_id,client_id,action) values(auth.uid(),_client_id,'client.update'); end $$;
revoke all on function public.zai_core_client_update(uuid,text[],text[],integer,integer) from public,anon; grant execute on function public.zai_core_client_update(uuid,text[],text[],integer,integer) to authenticated;

create or replace function public.zai_core_manage(_client_id uuid,_enabled boolean,_revoke_key uuid default null) returns void language plpgsql security definer set search_path=public as $$ begin
if not public.has_role(auth.uid(),'admin') then raise exception 'Forbidden'; end if;
if _enabled is null then raise exception 'Invalid client'; end if;
perform 1 from public.zai_core_clients where id=_client_id for update; if not found then raise exception 'Client not found'; end if;
if _revoke_key is not null then
update public.zai_core_client_keys set revoked_at=coalesce(revoked_at,now()) where id=_revoke_key and client_id=_client_id; if not found then raise exception 'Key not found'; end if;
else update public.zai_core_clients set enabled=_enabled where id=_client_id; end if;
insert into public.zai_core_audit(actor_id,client_id,action) values(auth.uid(),_client_id,case when _revoke_key is not null then 'key.revoke' else 'client.status' end); end $$;

create or replace function public.zai_core_authenticate(_gate text,_credential text,_scope text) returns jsonb language plpgsql security definer set search_path=public as $$ declare k public.zai_core_client_keys; c public.zai_core_clients; begin
if _gate is null or not exists(select 1 from public.zai_core_config where gate_hash=encode(extensions.digest(_gate,'sha256'),'hex')) then return jsonb_build_object('code','not_configured'); end if;
if _credential is null or length(_credential)>256 or _credential !~ '^zai_[a-zA-Z0-9_-]{4,64}\.[a-zA-Z0-9_-]{32,128}$' then return jsonb_build_object('code','unauthorized'); end if;
select * into k from public.zai_core_client_keys where key_id=split_part(_credential,'.',1) and secret_hash=encode(extensions.digest(split_part(_credential,'.',2),'sha256'),'hex') and revoked_at is null and (expires_at is null or expires_at>now());
if k.id is null then return jsonb_build_object('code','unauthorized'); end if;
select * into c from public.zai_core_clients where id=k.client_id and enabled;
if c.id is null or not exists(select 1 from public.zai_core_tenants where id=c.tenant_id and enabled) then return jsonb_build_object('code','unauthorized'); end if;
if _scope is null or not (_scope=any(c.scopes)) then return jsonb_build_object('code','forbidden'); end if;
update public.zai_core_client_keys set last_used_at=now() where id=k.id;
return jsonb_build_object('code','ok','client_id',c.id,'tenant_id',c.tenant_id,'key_id',k.id,'allowed_models',c.allowed_models); end $$;

create or replace function public.zai_core_begin(_gate text,_credential text,_request_id uuid,_model text,_stream boolean,_input_chars integer) returns jsonb language plpgsql security definer set search_path=public as $$ declare a jsonb; c public.zai_core_clients; minute_start timestamptz:=date_trunc('minute',now()); day_start timestamptz:=date_trunc('day',now() at time zone 'UTC') at time zone 'UTC'; n integer; begin
 a:=public.zai_core_authenticate(_gate,_credential,'inference:write'); if a->>'code'<>'ok' then return a; end if;
 select * into c from public.zai_core_clients where id=(a->>'client_id')::uuid for update;
 perform 1 from public.zai_core_tenants where id=c.tenant_id and enabled for share; if not found or not c.enabled then return jsonb_build_object('code','unauthorized'); end if;
 perform 1 from public.zai_core_client_keys where id=(a->>'key_id')::uuid and revoked_at is null and (expires_at is null or expires_at>now()) for share; if not found then return jsonb_build_object('code','unauthorized'); end if;
 if not('inference:write'=any(c.scopes)) then return jsonb_build_object('code','forbidden'); end if;
 if _model is null or not(_model=any(c.allowed_models)) or _model<>'@cf/meta/llama-3.1-8b-instruct' then return jsonb_build_object('code','model_denied'); end if;
 if _request_id is null or _stream is null or _input_chars is null or _input_chars<1 or _input_chars>32000 then return jsonb_build_object('code','invalid_input'); end if;
 select request_count into n from public.zai_core_rate_limits where client_id=c.id and window_type='minute' and window_start=minute_start;
 if coalesce(n,0)>=c.requests_per_minute then return jsonb_build_object('code','rate_limited','retry_after',greatest(1,ceil(extract(epoch from minute_start+interval '1 minute'-now()))::integer)); end if;
 select request_count into n from public.zai_core_rate_limits where client_id=c.id and window_type='day' and window_start=day_start;
 if coalesce(n,0)>=c.daily_quota then return jsonb_build_object('code','quota_exceeded','retry_after',greatest(1,ceil(extract(epoch from day_start+interval '1 day'-now()))::integer)); end if;
 insert into public.zai_core_requests(request_id,tenant_id,client_id,key_id,model,stream,input_chars) values(_request_id,c.tenant_id,c.id,(a->>'key_id')::uuid,_model,_stream,_input_chars);
 insert into public.zai_core_rate_limits(client_id,window_type,window_start,request_count) values(c.id,'minute',minute_start,1),(c.id,'day',day_start,1) on conflict(client_id,window_type,window_start) do update set request_count=zai_core_rate_limits.request_count+1;
 delete from public.zai_core_rate_limits where client_id=c.id and window_start<day_start-interval '1 day';
 return a; end $$;

create or replace function public.zai_core_finish(_gate text,_request_id uuid,_status text,_error_code text,_http_status integer,_latency_ms integer,_output_chars integer) returns void language plpgsql security definer set search_path=public as $$ begin
if _gate is null or not exists(select 1 from public.zai_core_config where gate_hash=encode(extensions.digest(_gate,'sha256'),'hex')) then raise exception 'Forbidden'; end if;
if _status is null or _status not in ('succeeded','failed','timed_out','aborted') or _output_chars is null or _output_chars<0 or _output_chars>200000 or _latency_ms is null or _latency_ms<0 or _http_status is null or _http_status not between 100 and 599 then raise exception 'Invalid status'; end if;
update public.zai_core_requests set status=_status,error_code=nullif(_error_code,''),http_status=_http_status,latency_ms=_latency_ms,output_chars=_output_chars,finished_at=now() where request_id=_request_id and status='running'; end $$;