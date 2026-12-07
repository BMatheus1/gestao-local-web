begin;

create function gl_private.resale_enabled(w uuid) returns boolean
language sql stable set search_path='' as $$
  select coalesce(
    (select (body->>'resale')::boolean from public.gl_record
      where workspace=w and collection='register' and id='features' and jsonb_typeof(body->'resale')='boolean'),
    exists(select 1 from public.gl_record where workspace=w and body is not null and (
      (collection='sales' and not (body ? 'contract') and coalesce(body->>'kind','') <> 'bookingCredit')
      or (collection='items' and coalesce(body->>'state','') <> 'archived' and coalesce(body->>'stockManaged','false') <> 'true'
        and (body->>'use' in ('Revenda','Uso misto') or (nullif(trim(body->>'use'),'') is null and (body->>'price')::numeric > 0)))
    ))
  )
$$;

-- Preserve the opt-in even if the last legacy product is later edited or removed.
do $$
declare studio uuid; previous jsonb;
begin
  for studio in select w.id from public.gl_workspace w
    where gl_private.resale_enabled(w.id) and not exists (
      select 1 from public.gl_record r where r.workspace=w.id and r.collection='register' and r.id='features' and r.body ? 'resale')
    order by w.id for update loop
    select body into previous from public.gl_record where workspace=studio and collection='register' and id='features';
    if not coalesce(previous ? 'resale',false) and gl_private.resale_enabled(studio) then
      perform gl_private.write_record(studio,'register','features',coalesce(previous,'{}'::jsonb)||'{"kind":"features","resale":true}'::jsonb);
    end if;
  end loop;
end $$;

alter function public.gl_offer(uuid,uuid,jsonb) rename to offer_before_resale;
alter function public.offer_before_resale(uuid,uuid,jsonb) set schema gl_private;
revoke all on function gl_private.offer_before_resale(uuid,uuid,jsonb) from public,anon,authenticated;

create function public.gl_offer(w uuid, op uuid, cmd jsonb) returns bigint
language plpgsql security definer set search_path='' as $$
declare old public.gl_record; receipt public.gl_receipt; rev bigint; next_body jsonb;
begin
  if cmd->>'action' is distinct from 'features' then return gl_private.offer_before_resale(w,op,cmd); end if;
  if not exists(select 1 from public.gl_membership where workspace=w and member=auth.uid() and role='owner') then
    raise exception 'Acesso negado' using errcode='42501';
  end if;
  perform 1 from public.gl_workspace where id=w for update;
  select * into receipt from public.gl_receipt where workspace=w and operation=op;
  if found then
    if receipt.request is distinct from cmd then raise exception 'Operação divergente'; end if;
    return receipt.revision;
  end if;
  if op is null or cmd->>'target' is distinct from 'features' then raise exception 'Preferências inválidas'; end if;
  select * into old from public.gl_record where workspace=w and collection='register' and id='features';
  if (cmd->>'expected')::bigint is distinct from coalesce(old.revision,0) then
    raise exception 'Preferências alteradas. Abra as configurações novamente.' using errcode='40001';
  end if;
  next_body=coalesce(old.body,'{}'::jsonb)||jsonb_build_object('kind','features',
    'combo',coalesce((cmd->>'combo')::boolean,false),'package',coalesce((cmd->>'package')::boolean,false),
    'loyalty',coalesce((cmd->>'loyalty')::boolean,false));
  if cmd ? 'resale' then
    if cmd->>'resale' is null then raise exception 'Preferência de revenda inválida'; end if;
    next_body=next_body||jsonb_build_object('resale',(cmd->>'resale')::boolean);
  end if;
  if exists(select 1 from public.gl_record where workspace=w and collection in ('audit','entries') and id=op::text) then raise exception 'Identificador já utilizado'; end if;
  rev=gl_private.write_record(w,'register','features',next_body);
  perform gl_private.write_record(w,'audit',op::text,jsonb_build_object('action','features','origin','features','member',auth.uid(),'at',clock_timestamp()));
  insert into public.gl_receipt values(w,op,cmd,rev);
  return rev;
end $$;

alter function public.gl_finance(uuid,uuid,jsonb) rename to finance_before_resale;
alter function public.finance_before_resale(uuid,uuid,jsonb) set schema gl_private;
revoke all on function gl_private.finance_before_resale(uuid,uuid,jsonb) from public,anon,authenticated;

create function public.gl_finance(w uuid,op uuid,cmd jsonb) returns bigint
language plpgsql security definer set search_path='' as $$
declare a text:=cmd->>'action'; k text:=cmd->>'target'; receipt public.gl_receipt;
  row_data public.gl_record; rev bigint; keep_history boolean;
begin
  if a is null then raise exception 'Informe a operação'; end if;
  if a not in ('cart','sell','catalogDelete') then return gl_private.finance_before_resale(w,op,cmd); end if;
  if not exists(select 1 from public.gl_membership where workspace=w and member=auth.uid() and role in ('owner','editor')) then
    raise exception 'Acesso negado' using errcode='42501';
  end if;
  perform 1 from public.gl_workspace where id=w for update;
  select * into receipt from public.gl_receipt where workspace=w and operation=op;
  if found then
    if receipt.request is distinct from cmd then raise exception 'Operação divergente'; end if;
    return receipt.revision;
  end if;
  if a in ('cart','sell') then
    if not gl_private.resale_enabled(w) then raise exception 'Ative a revenda de produtos nas configurações.'; end if;
    return gl_private.finance_before_resale(w,op,cmd);
  end if;
  if op is null or k is null or exists(select 1 from public.gl_record where workspace=w and collection in ('audit','entries') and id=op::text) then raise exception 'Operação inválida'; end if;
  select * into strict row_data from public.gl_record where workspace=w and collection='register' and id=k and body->>'kind' in ('professional','supplier','plan','goal','reserve','blockedDay','offer');
  if row_data.revision is distinct from (cmd->>'expected')::bigint then raise exception 'Cadastro alterado' using errcode='40001'; end if;
  if exists(select 1 from public.gl_record where workspace=w and collection='bookings' and body->>'professional'=k and body->>'status' in ('Agendado','Confirmado','Em atendimento')) then
    raise exception 'Remarque os atendimentos ativos antes de excluir este profissional.';
  end if;
  select exists(select 1 from public.gl_record where workspace=w and body is not null and collection not in ('audit','identity')
    and (body->>'professional'=k or body->>'offer'=k or body->>'origin'=k or body->>'supplier'=k or body->>'supplierId'=k
      or (row_data.body->>'kind'='supplier' and body->>'supplier'=row_data.body->>'name'))) into keep_history;
  rev=gl_private.write_record(w,'register',k,case when keep_history then row_data.body||'{"state":"archived"}'::jsonb else null end);
  perform gl_private.write_record(w,'audit',op::text,jsonb_build_object('action',a,'origin',k,'name',row_data.body->>'name','member',auth.uid(),'at',clock_timestamp()));
  insert into public.gl_receipt values(w,op,cmd,rev);
  return rev;
end $$;
-- A queued product form can arrive after an owner has disabled resale.
alter function public.gl_stock(uuid,uuid,jsonb) rename to stock_before_resale;
alter function public.stock_before_resale(uuid,uuid,jsonb) set schema gl_private;
revoke all on function gl_private.stock_before_resale(uuid,uuid,jsonb) from public,anon,authenticated;

create function public.gl_stock(w uuid,op uuid,cmd jsonb) returns bigint
language plpgsql security definer set search_path='' as $$
declare original jsonb;
begin
  if cmd->>'action' in ('stockCreate','stockEdit') and cmd->>'use' in ('Revenda','Uso misto') then
    if not exists(select 1 from public.gl_membership where workspace=w and member=auth.uid() and role in ('owner','editor')) then
      raise exception 'Acesso negado' using errcode='42501';
    end if;
    perform 1 from public.gl_workspace where id=w for update;
    if not exists(select 1 from public.gl_receipt where workspace=w and operation=op) and not gl_private.resale_enabled(w) then
      select body into original from public.gl_record where workspace=w and collection='items' and id=cmd->>'target';
      if cmd->>'action'='stockCreate' or original->>'use' is distinct from cmd->>'use'
        or coalesce((original->>'price')::bigint,0) <> coalesce((cmd->>'price')::bigint,0) then
        raise exception 'Ative a revenda de produtos para definir a finalidade ou o preço de venda.';
      end if;
    end if;
  end if;
  return gl_private.stock_before_resale(w,op,cmd);
end $$;
revoke all on function public.gl_stock(uuid,uuid,jsonb) from public,anon;
grant execute on function public.gl_stock(uuid,uuid,jsonb) to authenticated;
revoke all on function gl_private.resale_enabled(uuid) from public,anon,authenticated;
revoke all on function public.gl_offer(uuid,uuid,jsonb),public.gl_finance(uuid,uuid,jsonb) from public,anon;
grant execute on function public.gl_offer(uuid,uuid,jsonb),public.gl_finance(uuid,uuid,jsonb) to authenticated;
commit;
