begin;

alter function public.gl_edit(uuid,uuid,text,text,bigint,jsonb) set schema gl_private;
alter function gl_private.gl_edit(uuid,uuid,text,text,bigint,jsonb) rename to edit_directory_before_deletion;
revoke all on function gl_private.edit_directory_before_deletion(uuid,uuid,text,text,bigint,jsonb) from public,anon,authenticated;

create function public.gl_edit(p_workspace uuid,p_operation uuid,p_collection text,p_key text,p_expected bigint,p_body jsonb)
returns bigint language plpgsql security definer set search_path='' as $$
declare
  request_body jsonb;
  receipt public.gl_receipt;
  previous public.gl_record;
  linked boolean;
  result jsonb;
  revision bigint;
begin
  if p_collection is distinct from 'names' or p_body is not null then
    return gl_private.edit_directory_before_deletion(p_workspace,p_operation,p_collection,p_key,p_expected,p_body);
  end if;
  if not exists(select 1 from public.gl_membership where workspace=p_workspace and member=auth.uid() and role in ('owner','editor')) then
    raise exception 'Acesso negado' using errcode='42501';
  end if;
  perform 1 from public.gl_workspace where id=p_workspace for update;
  request_body=jsonb_build_array(p_collection,p_key,p_expected,p_body);
  select * into receipt from public.gl_receipt where workspace=p_workspace and operation=p_operation;
  if found then
    if receipt.request<>request_body then raise exception 'Operação divergente'; end if;
    return receipt.revision;
  end if;
  select * into previous from public.gl_record where workspace=p_workspace and collection='names' and id=p_key;
  if previous.revision is null or previous.revision is distinct from p_expected or
     coalesce(previous.body->>'kind','') not in ('client','service') then
    raise exception 'Conflito de revisão' using errcode='40001';
  end if;
  if exists (
    select 1 from public.gl_record sale
    cross join lateral jsonb_array_elements(sale.body->'contract'->'lines') line
    where sale.workspace=p_workspace and sale.collection='sales' and sale.body->>'status'='Ativo'
      and coalesce((sale.body->>'expires')::date,'infinity'::date)>=gl_private.business_day(p_workspace)
      and (sale.body->>'client'=p_key or line->>'item'=p_key)
      and (select count(*) from public.gl_record booking
        where booking.workspace=p_workspace and booking.collection='bookings'
          and booking.body->>'contractId'=sale.id and booking.body->>'status'='Concluído'
          and (sale.body#>>'{contract,together}'='true' or booking.body->>'service'=line->>'item')
      ) < case when sale.body#>>'{contract,together}'='true' then 1 else (line->>'quantity')::int end
  ) then
    raise exception 'Há sessões de pacote ou combo por utilizar. Conclua as sessões ou encerre o contrato antes de excluir o cadastro.';
  end if;
  -- Nested offer/contract snapshots, loyalty rules, financial corrections and imported records can carry references.
  select exists(select 1 from public.gl_record r where r.workspace=p_workspace and r.collection not in ('names','identity') and
    (jsonb_path_exists(r.body,'$.** ? (@ == $key)',jsonb_build_object('key',p_key))
     or (previous.body ? 'id' and (r.body->'clientId'=previous.body->'id' or r.body->'client_id'=previous.body->'id'
      or r.body->'service_id'=previous.body->'id')))) into linked;
  if linked then
    result=previous.body||jsonb_build_object('kind',case previous.body->>'kind' when 'client' then 'removedClient' else 'removedService' end);
  end if;
  perform gl_private.write_record(p_workspace,'names',p_key,result);
  revision=gl_private.write_record(p_workspace,'audit',p_operation::text,jsonb_build_object(
    'action','directoryDelete','origin',p_key,'name',previous.body->>'name','at',clock_timestamp(),'member',auth.uid()));
  insert into public.gl_receipt values(p_workspace,p_operation,request_body,revision);
  return revision;
end $$;
revoke all on function public.gl_edit(uuid,uuid,text,text,bigint,jsonb) from public,anon;
grant execute on function public.gl_edit(uuid,uuid,text,text,bigint,jsonb) to authenticated;

create function gl_private.validate_contract_services() returns trigger language plpgsql set search_path='' as $$
begin
  if exists(select 1 from public.gl_record offer cross join lateral jsonb_array_elements(offer.body->'lines') line
    where offer.workspace=new.workspace and offer.collection='register' and offer.id=new.request->>'offer' and not exists(
      select 1 from public.gl_record service where service.workspace=new.workspace and service.collection='names' and service.id=line->>'item'
      and service.body->>'kind'='service')) then
    raise exception 'Atualize os serviços desta oferta antes de contratar';
  end if;
  return new;
end $$;
revoke all on function gl_private.validate_contract_services() from public,anon,authenticated;
create trigger gl_validate_contract_services before insert on public.gl_receipt for each row
  when (new.request->>'action'='contract') execute function gl_private.validate_contract_services();

commit;
