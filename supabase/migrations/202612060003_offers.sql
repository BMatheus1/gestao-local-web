begin;
-- Catalog and contract records travel in the regular revision stream and signed backup.
create function public.gl_offer(w uuid, op uuid, cmd jsonb) returns bigint
language plpgsql security definer set search_path='' as $$
declare
  a text:=cmd->>'action'; k text:=cmd->>'target'; data jsonb; old public.gl_record; product public.gl_record;
  rules jsonb; receipt public.gl_receipt; rev bigint; feature text; line jsonb; service jsonb;
  lines jsonb:='[]'; total bigint:=0; mins bigint:=0; cost bigint:=0; units int; discount bigint;
  price bigint; deposit bigint; parts int; i int; terms jsonb:='[]'; booked date:=coalesce((cmd->>'date')::date,current_date);
  expires date; reason text:=trim(cmd->>'reason');
begin
  if not exists(select 1 from public.gl_membership where workspace=w and member=auth.uid() and role in ('owner','editor')) then raise exception 'Acesso negado' using errcode='42501';end if;
  perform 1 from public.gl_workspace where id=w for update;
  select * into receipt from public.gl_receipt where workspace=w and operation=op;
  if found then
    if receipt.request is distinct from cmd then raise exception 'Operação divergente';end if;
    return receipt.revision;
  end if;
  if op is null or k is null or exists(select 1 from public.gl_record where workspace=w and collection in ('audit','entries') and id=op::text) then raise exception 'Operação inválida';end if;
  select body into rules from public.gl_record where workspace=w and collection='register' and id='features';
  if a in ('features','offer') then
    select * into old from public.gl_record where workspace=w and collection='register' and id=k;
    if coalesce(old.revision,0) is distinct from (cmd->>'expected')::bigint then raise exception 'Conflito de revisão' using errcode='40001';end if;
    if a='features' then
      if k<>'features' or not exists(select 1 from public.gl_membership where workspace=w and member=auth.uid() and role='owner') then raise exception 'Acesso negado' using errcode='42501';end if;
      data=jsonb_build_object('kind','features','combo',(cmd->>'combo')::boolean,'package',(cmd->>'package')::boolean,'loyalty',(cmd->>'loyalty')::boolean);
    else
      perform k::uuid; feature=cmd->>'type';
      if feature is null or feature not in ('combo','package') or (rules->>feature)::boolean is not true then raise exception 'Recurso desativado';end if;
      if old.body is not null and (old.body->>'kind' is distinct from 'offer' or old.body->>'type' is distinct from feature) then raise exception 'Cadastro incompatível';end if;
      if coalesce(length(trim(cmd->>'name')),0) not between 1 and 120 or length(coalesce(cmd->>'description',''))>500 or length(coalesce(cmd->>'notes',''))>500 or coalesce(cmd->>'state','') not in ('active','archived') then raise exception 'Revise a oferta';end if;
      if jsonb_typeof(cmd->'lines') is distinct from 'array' or jsonb_array_length(cmd->'lines') not between 1 and 50 then raise exception 'Selecione serviços';end if;
      for line in select value from jsonb_array_elements(cmd->'lines') loop
        select body into strict service from public.gl_record where workspace=w and collection='names' and id=line->>'item' and body->>'kind'='service';
        units=(line->>'quantity')::int;
        if units is null or units not between 1 and 100 or lines @> jsonb_build_array(jsonb_build_object('item',line->>'item')) then raise exception 'Quantidade ou serviço inválido';end if;
        lines=lines||jsonb_build_array(jsonb_build_object('item',line->>'item','name',service->>'name','quantity',units,'price',coalesce((service->>'price')::bigint,0),'duration',coalesce((service->>'duration')::int,60),'cost',coalesce((service->>'cost')::bigint,0)));
        total=total+units*coalesce((service->>'price')::bigint,0);
        mins=mins+units*coalesce((service->>'duration')::int,60);
        cost=cost+units*coalesce((service->>'cost')::bigint,0);
      end loop;
      if feature='combo' and (cmd->>'together')::boolean and mins>1440 then raise exception 'Combo excede a duração de um atendimento';end if;
      discount=(cmd->>'discount')::bigint;
      if cmd->>'discountKind'='percent' then
        if discount not between 0 and 10000 then raise exception 'Percentual inválido';end if;
        discount=round(total::numeric*discount/10000);
      end if;
      if discount is null or discount not between 0 and total or total-discount>1000000000000 or coalesce((cmd->>'validDays')::int,0) not between 0 and 3650 or coalesce((cmd->>'intervalDays')::int,0) not between 0 and 3650 then raise exception 'Desconto ou prazo inválido';end if;
      data=jsonb_build_object('kind','offer','type',feature,'name',trim(cmd->>'name'),'description',cmd->>'description','notes',cmd->>'notes','state',cmd->>'state','lines',lines,'individual',total,'amount',total-discount,'duration',mins,'cost',cost,'discount',discount,'together',feature='combo' and coalesce((cmd->>'together')::boolean,false),'validDays',coalesce((cmd->>'validDays')::int,0),'intervalDays',coalesce((cmd->>'intervalDays')::int,0));
    end if;
    rev=gl_private.write_record(w,'register',k,data);
  elsif a='contract' then
    perform k::uuid;
    if exists(select 1 from public.gl_record where workspace=w and collection='sales' and id=k) then raise exception 'Contrato já cadastrado';end if;
    select * into strict product from public.gl_record where workspace=w and collection='register' and id=cmd->>'offer' and body->>'kind'='offer' and body->>'state'='active';
    if product.revision is distinct from (cmd->>'expected')::bigint then raise exception 'Oferta alterada' using errcode='40001';end if;
    if (rules->>(product.body->>'type'))::boolean is not true then raise exception 'Recurso desativado';end if;
    if not exists(select 1 from public.gl_record where workspace=w and collection='names' and id=cmd->>'client' and body->>'kind'='client') then raise exception 'Cliente indisponível';end if;
    discount=coalesce((cmd->>'discount')::bigint,0);price=(product.body->>'amount')::bigint-discount;
    deposit=coalesce((cmd->>'paid')::bigint,0);parts=coalesce((cmd->>'installments')::int,1);
    if discount<0 or price<0 or deposit not between 0 and price or parts not between 1 and 36 or length(coalesce(cmd->>'notes',''))>500 then raise exception 'Revise as condições do contrato';end if;
    for i in 1..parts loop
      terms=terms||jsonb_build_array(jsonb_build_object('date',(booked+make_interval(months=>i-1))::date,'amount',price/parts+case when i<=price%parts then 1 else 0 end));
    end loop;
    if (product.body->>'validDays')::int>0 then expires=booked+(product.body->>'validDays')::int;end if;
    data=jsonb_strip_nulls(jsonb_build_object('discount',discount+(product.body->>'discount')::bigint,'name',product.body->>'name','offer',product.id,'contract',product.body,'clientName',(select body->>'name' from public.gl_record where workspace=w and collection='names' and id=cmd->>'client'),'client',cmd->>'client','amount',price,'paid',deposit,'date',booked,'due',booked,'parts',terms,'expires',expires,'notes',cmd->>'notes','status','Ativo','cost',0));
    rev=gl_private.write_record(w,'sales',k,data);
    if deposit>0 then perform gl_private.write_record(w,'entries',op::text,jsonb_build_object('source','sales','origin',k,'amount',deposit,'date',booked));end if;
  elsif a='contractCancel' then
    select * into strict product from public.gl_record where workspace=w and collection='sales' and id=k and body ? 'contract';
    if product.revision is distinct from (cmd->>'expected')::bigint then raise exception 'Conflito de revisão' using errcode='40001';end if;
    if product.body->>'status'='Encerrado' or coalesce(length(reason),0) not between 1 and 250 then raise exception 'Informe o motivo ou confira a situação';end if;
    if exists(select 1 from public.gl_record where workspace=w and collection='bookings' and body->>'contractId'=k and body->>'status' in ('Agendado','Confirmado','Em atendimento')) then raise exception 'Desmarque as sessões futuras antes de encerrar';end if;
    price=(cmd->>'retained')::bigint; total=(product.body->>'amount')::bigint;
    if price is null or price not between 0 and total then raise exception 'Revise o valor devido pelos serviços';end if;
    rev=gl_private.write_record(w,'sales',k,product.body||jsonb_build_object('status','Encerrado','amount',price,'parts','[]'::jsonb,'historicalAmount',total,'adjustments',jsonb_build_array(jsonb_build_object('date',booked,'revenue',price-total,'cost',0))));
  else raise exception 'Operação inválida';end if;
  perform gl_private.write_record(w,'audit',op::text,jsonb_strip_nulls(jsonb_build_object('action',a,'origin',k,'member',auth.uid(),'at',clock_timestamp(),'reason',reason)));
  insert into public.gl_receipt values(w,op,cmd,rev);
  return rev;
end $$;
revoke all on function public.gl_offer(uuid,uuid,jsonb) from public,anon;
grant execute on function public.gl_offer(uuid,uuid,jsonb) to authenticated;

create function gl_private.close_sale(w uuid, op uuid, target text, expected bigint, opdate date, refund boolean)
returns bigint language plpgsql set search_path='' as $$
declare
 sale public.gl_record;
 stock public.gl_record;
 b jsonb;
 line jsonb;
 completed_lines jsonb:='[]';
 sold bigint;
 returned bigint;
 restocked bigint;
 original_cost bigint;
 restored_cost bigint;
 total_cost bigint:=0;
 oldpaid bigint;
 line_number integer:=0;
 movement_id text;
begin
 select * into strict sale from public.gl_record
  where workspace=w and collection='sales' and id=target and body is not null;
 if sale.revision is distinct from expected then raise exception 'Conflito de revisão' using errcode='40001';end if;
 b=sale.body;
 if b->>'status'='Cancelado' or b->>'cancelled'='true' then raise exception 'Venda já cancelada';end if;
 if b->'lines' is null and b->>'item' is not null then
  b=b||jsonb_build_object('lines',jsonb_build_array(jsonb_build_object(
   'item',b->'item','name',b->'name','quantity',b->'quantity','cost',b->'cost')));
 end if;
 if jsonb_typeof(b->'lines') is distinct from 'array' then raise exception 'Itens da venda inválidos';end if;
 if jsonb_array_length(b->'lines')=0 then raise exception 'Venda sem itens';end if;
 for line in select value from jsonb_array_elements(b->'lines') loop
  line_number=line_number+1;
  sold=(line->>'quantity')::bigint;
  returned=coalesce((line->>'returned')::bigint,0);
  original_cost=(line->>'cost')::bigint;
  if sold is null or sold<=0 or returned not between 0 and sold or original_cost is null or original_cost<0 then
   raise exception 'Histórico da venda incompleto';
  end if;
  restocked=sold-returned;
  if restocked>0 then
   restored_cost=original_cost-round(original_cost::numeric*returned/sold);
   total_cost=total_cost+restored_cost;
   select * into strict stock from public.gl_record
    where workspace=w and collection='items' and id=line->>'item' and body is not null;
   movement_id=op::text||':'||line_number;
   if exists(select 1 from public.gl_record where workspace=w and collection='moves' and id=movement_id) then
    raise exception 'Identificador já utilizado';
   end if;
   perform gl_private.write_record(w,'items',stock.id,stock.body||jsonb_build_object(
    'quantity',(stock.body->>'quantity')::bigint+restocked,
    'value',(stock.body->>'value')::bigint+restored_cost));
   perform gl_private.write_record(w,'moves',movement_id,jsonb_build_object(
    'item',stock.id,'quantity',restocked,'cost',restored_cost,'date',opdate,'origin',target));
  end if;
  completed_lines=completed_lines||jsonb_build_array(line||jsonb_build_object('returned',sold));
 end loop;
 oldpaid=coalesce((b->>'paid')::bigint,0);
 if oldpaid>0 and refund then
  perform gl_private.write_record(w,'entries',op::text,jsonb_build_object(
   'source','sales','origin',target,'amount',-oldpaid,'date',opdate));
 end if;
 return gl_private.write_record(w,'sales',target,b||jsonb_build_object(
  'status','Cancelado','cancelled',true,'cancelledDate',opdate,'lines',completed_lines,'paid',case when refund then 0 else oldpaid end,'amount',0,
  'historicalAmount',coalesce(b->'historicalAmount',b->'amount'),
  'adjustments',coalesce(b->'adjustments','[]')||jsonb_build_array(jsonb_build_object(
   'date',opdate,'cost',-total_cost,'revenue',-(b->>'amount')::bigint))));
end $$;
revoke all on function gl_private.close_sale(uuid,uuid,text,bigint,date,boolean) from public,anon,authenticated;

create or replace function gl_private.cancel_sale(w uuid, op uuid, target text, expected bigint, opdate date) returns bigint language sql set search_path='' as $$
 select gl_private.close_sale(w,op,target,expected,opdate,true);
$$;

-- Validate session entitlements wherever ordinary financial or calendar actions enter.
alter function public.gl_finance(uuid,uuid,jsonb) rename to gl_finance_hours;
alter function public.gl_finance_hours(uuid,uuid,jsonb) set schema gl_private;
revoke all on function gl_private.gl_finance_hours(uuid,uuid,jsonb) from public,anon,authenticated;
create function public.gl_finance(w uuid,op uuid,cmd jsonb) returns bigint language plpgsql security definer set search_path='' as $$
declare b jsonb; contract jsonb; line jsonb; used int; day date; rev bigint; receipt public.gl_receipt;
  k text:=cmd->>'target'; a text:=cmd->>'action'; cid text; mat record; stock public.gl_record; qty bigint; consumed bigint; total_cost bigint:=0; service_lines jsonb;
begin
  if not exists(select 1 from public.gl_membership where workspace=w and member=auth.uid() and role in ('owner','editor')) then raise exception 'Acesso negado' using errcode='42501';end if;
  perform 1 from public.gl_workspace where id=w for update;
  select * into receipt from public.gl_receipt where workspace=w and operation=op;
  if found then
    if receipt.request is distinct from cmd then raise exception 'Operação divergente';end if;
    return receipt.revision;
  end if;
  if a in ('amend','payment','status','archive') and cmd->>'collection'='bookings' then
    select body into b from public.gl_record where workspace=w and collection='bookings' and id=k;
    if b ? 'contractId' and a in ('amend','payment') then raise exception 'Registre valores na contratação';end if;
    if b ? 'contractId' and a='status' and cmd->>'status'='Confirmado' then cid=b->>'contractId';end if;
  end if;
  if a='booking' and cmd ? 'contractId' then
    if (cmd->>'amount')::bigint is distinct from 0 then raise exception 'Sessões devem ter valor zero';end if;
    cid=cmd->>'contractId'; b=cmd;
  end if;
  if cid is not null then
    select body into strict contract from public.gl_record where workspace=w and collection='sales' and id=cid and body ? 'contract';
    day=(b->>'start')::timestamp::date;
    if day is null or contract->>'client' is distinct from b->>'client' or contract->>'status'<>'Ativo' or day<(contract->>'date')::date or day>(contract->>'expires')::date then raise exception 'Contrato indisponível para esta cliente ou data';end if;
    select value into strict line from jsonb_array_elements(contract->'contract'->'lines') where value->>'item'=b->>'service';
    select count(*) into used from public.gl_record where workspace=w and collection='bookings' and id<>k and body->>'contractId'=cid and (contract->'contract'->>'together'='true' or body->>'service'=b->>'service') and body->>'status' in ('Confirmado','Agendado','Em atendimento','Concluído');
    if used>=(case when contract->'contract'->>'together'='true' then 1 else (line->>'quantity')::int end) then raise exception 'Todas as sessões estão reservadas ou utilizadas';end if;
  end if;
  if b ? 'contractId' and b->>'status'='Concluído' and (a='archive' or (a='status' and cmd->>'status'<>'Concluído')) then
    if cmd->>'status' is distinct from 'Cancelado' or coalesce(length(trim(cmd->>'reason')),0) not between 1 and 250 then raise exception 'Corrija a baixa informando o motivo';end if;
  end if;
  if a='status' and b ? 'contractId' and b->>'status' in ('Cancelado','Arquivado') and cmd->>'status'='Concluído' then raise exception 'Reserve a sessão antes de concluir';end if;
  if a in ('saleCredit','saleCancel','return') and exists(select 1 from public.gl_record where workspace=w and collection='sales' and id=k and body ? 'contract') then raise exception 'Utilize o encerramento de contrato';end if;
  if a='saleCredit' or (a='payment' and cmd->>'collection'='sales' and exists(select 1 from public.gl_record where workspace=w and collection='sales' and id=k and body->>'status'='Cancelado' and (body->>'paid')::bigint>0)) then
    if op is null or exists(select 1 from public.gl_record where workspace=w and id=op::text and collection in ('entries','audit')) then raise exception 'Identificador já utilizado';end if;
    if a='saleCredit' then
      rev=gl_private.close_sale(w,op,k,(cmd->>'expected')::bigint,coalesce((cmd->>'date')::date,current_date),false);
    else
      select body,revision into strict b,rev from public.gl_record where workspace=w and collection='sales' and id=k;
      if rev is distinct from (cmd->>'expected')::bigint then raise exception 'Conflito de revisão' using errcode='40001';end if;
      qty=(cmd->>'amount')::bigint;
      if qty is null or qty>=0 or -qty>(b->>'paid')::bigint then raise exception 'Estorno superior ao crédito';end if;
      perform gl_private.write_record(w,'entries',op::text,jsonb_build_object('source','sales','origin',k,'amount',qty,'date',coalesce((cmd->>'date')::date,current_date)));
      rev=gl_private.write_record(w,'sales',k,b||jsonb_build_object('paid',(b->>'paid')::bigint+qty));
    end if;
    perform gl_private.write_record(w,'audit',op::text,jsonb_build_object('action',a,'origin',k,'member',auth.uid(),'date',current_date,'at',clock_timestamp()));
    insert into public.gl_receipt values(w,op,cmd,rev);return rev;
  end if;
  rev=gl_private.gl_finance_hours(w,op,cmd);
  if a='status' and b ? 'contractId' and b->>'status'='Concluído' and cmd->>'status'='Cancelado' then
    -- A session correction releases entitlement. Physical supplies already used remain consumed.
    perform gl_private.write_record(w,'register','session-correction:'||op,jsonb_build_object('kind','sessionCorrection','origin',k,'member',auth.uid(),'reason',cmd->>'reason','date',current_date));
  end if;
  if a='status' and b ? 'contractId' and cmd->>'status'='Concluído' and not b ? 'materialCost' then
    select body->'contract' into strict contract from public.gl_record where workspace=w and collection='sales' and id=b->>'contractId';
    service_lines=case when contract->>'together'='true' then contract->'lines' else jsonb_build_array(jsonb_build_object('item',b->>'service','quantity',1)) end;
    for mat in select m->>'item' item,sum((m->>'quantity')::bigint*(s->>'quantity')::bigint)::bigint units
      from jsonb_array_elements(service_lines) s join public.gl_record catalog on catalog.workspace=w and catalog.collection='names' and catalog.id=s->>'item'
      cross join lateral jsonb_array_elements(catalog.body->'pricing'->'recipe') m group by m->>'item' loop
      select * into strict stock from public.gl_record where workspace=w and collection='items' and id=mat.item and body is not null;
      qty=(stock.body->>'quantity')::bigint;
      if mat.units>qty or mat.units<=0 then raise exception 'Estoque insuficiente para concluir a sessão';end if;
      consumed=round((stock.body->>'value')::numeric*mat.units/qty);total_cost=total_cost+consumed;
      perform gl_private.write_record(w,'items',stock.id,stock.body||jsonb_build_object('quantity',qty-mat.units,'value',(stock.body->>'value')::bigint-consumed));
      perform gl_private.write_record(w,'moves',op::text||'-'||stock.id,jsonb_build_object('item',stock.id,'origin',k,'quantity',-mat.units,'cost',consumed,'date',current_date));
    end loop;
    select body into b from public.gl_record where workspace=w and collection='bookings' and id=k;
    rev=gl_private.write_record(w,'bookings',k,b||jsonb_build_object('materialCost',total_cost));
    update public.gl_receipt set revision=rev where workspace=w and operation=op;
  end if;
  if a='booking' and cid is not null then
    select body into b from public.gl_record where workspace=w and collection='bookings' and id=k;
    rev=gl_private.write_record(w,'bookings',k,b||jsonb_build_object('contractId',cid));
    update public.gl_receipt set revision=rev where workspace=w and operation=op;
  end if;
  return rev;
end $$;
alter function public.gl_reschedule(uuid,uuid,jsonb) rename to gl_reschedule_hours;
alter function public.gl_reschedule_hours(uuid,uuid,jsonb) set schema gl_private;
revoke all on function gl_private.gl_reschedule_hours(uuid,uuid,jsonb) from public,anon,authenticated;
create function public.gl_reschedule(w uuid,op uuid,cmd jsonb) returns bigint language plpgsql security definer set search_path='' as $$
declare agreement jsonb; d date; result bigint;
begin
  -- Underlying RPC authenticates, locks, validates, and records the request. Failure below rolls the transaction back.
  if exists(select 1 from public.gl_receipt where workspace=w and operation=op) then return gl_private.gl_reschedule_hours(w,op,cmd);end if;
  result=gl_private.gl_reschedule_hours(w,op,cmd);
  select c.body into agreement from public.gl_record b join public.gl_record c on c.workspace=b.workspace and c.collection='sales' and c.id=b.body->>'contractId' where b.workspace=w and b.collection='bookings' and b.id=cmd->>'target';
  d=(cmd->>'start')::timestamp::date;
  if d<(agreement->>'date')::date or d>(agreement->>'expires')::date then raise exception 'Fora da vigência do contrato';end if;
  return result;
end $$;
revoke all on function public.gl_reschedule(uuid,uuid,jsonb) from public,anon;
grant execute on function public.gl_reschedule(uuid,uuid,jsonb) to authenticated;
revoke all on function public.gl_finance(uuid,uuid,jsonb) from public,anon;
grant execute on function public.gl_finance(uuid,uuid,jsonb) to authenticated;
commit;
