begin;
-- Called while holding the workspace lock, including from status changes.
create function gl_private.validate_booking_slot(
 w uuid, booking_id text, local_start text, duration_minutes integer, staff text,
 allow_archived boolean default false
) returns void language plpgsql set search_path='' as $$
declare begins timestamp; finishes timestamp;
begin
 if local_start is null or local_start !~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$' then
  raise exception 'Data inválida';
 end if;
 if duration_minutes is null or duration_minutes not between 1 and 1440 then
  raise exception 'Duração inválida';
 end if;
 if staff is not null and not exists (
  select 1 from public.gl_record where workspace=w and collection='register'
   and id=staff and body->>'kind'='professional' and (allow_archived or body->>'state'='active')
 ) then raise exception 'Profissional indisponível';end if;
 begins=local_start::timestamp;
 finishes=begins+make_interval(mins=>duration_minutes);
 if exists (
  select 1 from public.gl_record where workspace=w and collection='register'
   and body->>'kind'='blockedDay' and body->>'state'='active'
   and (body->>'date')::date between begins::date and (finishes-interval '1 second')::date
 ) then raise exception 'Dia bloqueado';end if;
 if exists (
  select 1 from public.gl_record where workspace=w and collection='bookings' and id<>booking_id
   and body->>'status' in ('Agendado','Confirmado','Em atendimento') and body->>'start' is not null
   and nullif(body->>'professional','') is not distinct from staff
   and tsrange((body->>'start')::timestamp,
    (body->>'start')::timestamp+make_interval(mins=>coalesce((body->>'duration')::int,60)), '[)')
    && tsrange(begins,finishes,'[)')
 ) then raise exception 'Horário ocupado';end if;
end $$;
revoke all on function gl_private.validate_booking_slot(uuid,text,text,integer,text,boolean) from public,anon,authenticated;

create function gl_private.cancel_sale(w uuid, op uuid, target text, expected bigint, opdate date)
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
 if oldpaid>0 then
  perform gl_private.write_record(w,'entries',op::text,jsonb_build_object(
   'source','sales','origin',target,'amount',-oldpaid,'date',opdate));
 end if;
 return gl_private.write_record(w,'sales',target,b||jsonb_build_object(
  'status','Cancelado','cancelled',true,'cancelledDate',opdate,'lines',completed_lines,'paid',0,'amount',0,
  'historicalAmount',coalesce(b->'historicalAmount',b->'amount'),
  'adjustments',coalesce(b->'adjustments','[]')||jsonb_build_array(jsonb_build_object(
   'date',opdate,'cost',-total_cost,'revenue',-(b->>'amount')::bigint))));
end $$;
revoke all on function gl_private.cancel_sale(uuid,uuid,text,bigint,date) from public,anon,authenticated;

create or replace function public.gl_finance(w uuid,op uuid,cmd jsonb) returns bigint
language plpgsql security definer set search_path='' as $$
declare action text:=cmd->>'action'; target text:=cmd->>'target'; coll text:=cmd->>'collection';
 amount bigint:=(cmd->>'amount')::bigint; paid bigint:=coalesce((cmd->>'paid')::bigint,0);
 qty bigint:=(cmd->>'quantity')::bigint; cost bigint; total bigint; onhand bigint; valuation bigint;
 original public.gl_record; receipt public.gl_receipt; r bigint; b jsonb; itemprice bigint;
 opdate date:=coalesce((cmd->>'date')::date,current_date); newstatus text; oldpaid bigint;
begin
 if not exists(select 1 from public.gl_membership where workspace=w and member=auth.uid() and role in ('owner','editor')) then raise exception 'Acesso negado' using errcode='42501';end if;
 select revision into strict r from public.gl_workspace where id=w for update;
 select * into receipt from public.gl_receipt where workspace=w and operation=op;
 if found then if receipt.request<>cmd then raise exception 'Operação divergente';end if;return receipt.revision;end if;
 if action not in ('payment','status','amend','archive','itemEdit','itemArchive','expenseCancel','saleCancel') then perform target::uuid;end if;
 if op is null or coalesce(length(target),0) not between 1 and 128 or action is null then raise exception 'Comando incompleto';end if;
 if exists(select 1 from public.gl_record where workspace=w and id=op::text and collection in ('moves','entries','audit')) then raise exception 'Identificador já utilizado';end if;
 if action in ('item','booking','expense') then
  coll=case action when 'item' then 'items' when 'booking' then 'bookings' else 'bills' end;
  if exists(select 1 from public.gl_record where workspace=w and collection=coll and id=target::text) then raise exception 'Registro já existe';end if;
  if coalesce(length(trim(cmd->>'name')),0) not between 1 and 120 or amount is null or amount not between 0 and 1000000000000 then raise exception 'Valor ou nome inválido';end if;
  if action in ('item','expense') and cmd ? 'category' and (jsonb_typeof(cmd->'category')<>'string' or length(cmd->>'category')>80) then raise exception 'Categoria inválida';end if;
  b=jsonb_build_object('name',cmd->>'name','date',opdate,'due',coalesce((cmd->>'due')::date,opdate));
  if action in ('item','expense') and cmd ? 'category' then b=b||jsonb_build_object('category',trim(cmd->>'category'));end if;
  if action='item' and cmd ? 'use' then
   if coalesce(cmd->>'use','') not in ('Revenda','Consumo interno','Uso misto','Equipamento') then raise exception 'Uso inválido';end if;
   if coalesce((cmd->>'minimum')::bigint,0) not between 0 and 1000000000 or length(coalesce(cmd->>'brand',''))>100 then raise exception 'Dados do material inválidos';end if;
   b=b||jsonb_build_object('use',cmd->>'use','minimum',coalesce((cmd->>'minimum')::bigint,0),'brand',coalesce(cmd->>'brand',''));
  end if;
  if action='item' then b=b||jsonb_build_object('price',amount,'quantity',0,'value',0,'unit',left(coalesce(nullif(cmd->>'unit',''),'un'),16));
  else b=b||jsonb_build_object('amount',amount,'paid',0,'status',case when action='booking' then 'Confirmado' else 'Aberto' end);end if;
  if action='booking' and (cmd ? 'client' or cmd ? 'service' or cmd ? 'start') then
   if not exists(select 1 from public.gl_record where workspace=w and collection='names' and id=cmd->>'client' and body->>'kind'='client')
    or not exists(select 1 from public.gl_record where workspace=w and collection='names' and id=cmd->>'service' and body->>'kind'='service')
    or nullif(cmd->>'start','') is null or coalesce((cmd->>'duration')::int,0) not between 1 and 1440 then raise exception 'Revise o agendamento';end if;
   perform gl_private.validate_booking_slot(w,target,cmd->>'start',(cmd->>'duration')::int,nullif(cmd->>'professional',''));
   b=b||jsonb_strip_nulls(jsonb_build_object('client',cmd->>'client','service',cmd->>'service',
    'start',cmd->>'start','duration',(cmd->>'duration')::int,'professional',nullif(cmd->>'professional','')));
  end if;
  r=gl_private.write_record(w,coll,target::text,b);
 elsif action='saleCancel' then
  r=gl_private.cancel_sale(w,op,target,(cmd->>'expected')::bigint,opdate);
 elsif action='return' then
  declare sale public.gl_record; line jsonb; idx integer; sold bigint; returned bigint; allowance bigint:=coalesce((cmd->>'allowance')::bigint,0);
  begin
   select * into strict sale from public.gl_record where workspace=w and collection='sales' and id=target;
   if sale.revision is distinct from (cmd->>'expected')::bigint then raise exception 'Conflito de revisão' using errcode='40001';end if;
   b=sale.body;
   if b->>'status'='Cancelado' then raise exception 'Venda cancelada';end if;
   -- Early single-item sales stored the line directly on the sale.
   if b->'lines' is null and b->>'item' is not null then b=b||jsonb_build_object('lines',jsonb_build_array(jsonb_build_object('item',b->'item','name',b->'name','quantity',b->'quantity','cost',b->'cost')));end if;
   select value,(ordinality-1)::integer into strict line,idx from jsonb_array_elements(b->'lines') with ordinality where value->>'item'=cmd->>'item';
   sold=(line->>'quantity')::bigint;returned=coalesce((line->>'returned')::bigint,0);
   if qty is null or qty<=0 or qty>sold-returned or allowance not between 0 and (b->>'amount')::bigint then raise exception 'Devolução ou abatimento inválido';end if;
   cost=round((line->>'cost')::numeric*(returned+qty)/sold)-round((line->>'cost')::numeric*returned/sold);
   select * into strict original from public.gl_record where workspace=w and collection='items' and id=cmd->>'item' and body is not null;
   perform gl_private.write_record(w,'items',original.id,original.body||jsonb_build_object('quantity',(original.body->>'quantity')::bigint+qty,'value',(original.body->>'value')::bigint+cost));
   perform gl_private.write_record(w,'moves',op::text,jsonb_build_object('item',original.id,'quantity',qty,'cost',cost,'date',opdate,'origin',target));
   b=jsonb_set(b,array['lines',idx::text,'returned'],to_jsonb(returned+qty))||jsonb_build_object('historicalAmount',coalesce(b->'historicalAmount',b->'amount'),'amount',(b->>'amount')::bigint-allowance,'adjustments',coalesce(b->'adjustments','[]')||jsonb_build_array(jsonb_build_object('date',opdate,'cost',-cost,'revenue',-allowance)));
   r=gl_private.write_record(w,'sales',target,b);
  end;
 elsif action in ('recipe','consume') then
  declare service public.gl_record; recipe jsonb; line jsonb; material public.gl_record; units bigint; line_cost bigint; total_cost bigint:=0;
  begin
   coll=case when action='recipe' then 'names' else 'bookings' end;
   select * into strict original from public.gl_record where workspace=w and collection=coll and id=target and body is not null;
   if original.revision is distinct from (cmd->>'expected')::bigint then raise exception 'Conflito de revisão' using errcode='40001';end if;
   if action='recipe' then
    if original.body->>'kind' is distinct from 'service' then raise exception 'Serviço inválido';end if;
    recipe=cmd->'lines';
   else
    if original.body->>'status' is distinct from 'Concluído' or original.body ? 'materialCost' then raise exception 'Consumo já registrado ou atendimento indisponível';end if;
    select * into strict service from public.gl_record where workspace=w and collection='names' and id=original.body->>'service' and body is not null;
    recipe=service.body->'pricing'->'recipe';
    if service.revision is distinct from (cmd->>'serviceRevision')::bigint then raise exception 'Conflito de revisão da ficha' using errcode='40001';end if;
   end if;
   if jsonb_typeof(recipe) is distinct from 'array' or jsonb_array_length(recipe)>100 or (action='consume' and jsonb_array_length(recipe)=0) then raise exception 'Ficha inválida';end if;
   if exists(select 1 from jsonb_array_elements(recipe) x group by x->>'item' having count(*)>1) then raise exception 'Material repetido';end if;
   for line in select * from jsonb_array_elements(recipe) loop
    units=(line->>'quantity')::bigint;
    select * into strict material from public.gl_record where workspace=w and collection='items' and id=line->>'item' and body is not null;
    if units is null or units not between 1 and 1000000000 or material.body->>'use' in ('Revenda','Equipamento') or material.body->>'state'='archived' then raise exception 'Material ou quantidade inválida';end if;
    if action='consume' then
     onhand=(material.body->>'quantity')::bigint;valuation=(material.body->>'value')::bigint;
     if units>onhand then raise exception 'Estoque insuficiente';end if;
     line_cost=round(valuation::numeric*units/onhand);total_cost=total_cost+line_cost;
     perform gl_private.write_record(w,'items',material.id,material.body||jsonb_build_object('quantity',onhand-units,'value',valuation-line_cost));
     perform gl_private.write_record(w,'moves',op::text||'-'||material.id,jsonb_build_object('item',material.id,'quantity',-units,'cost',line_cost,'origin',target,'date',opdate));
    end if;
   end loop;
   if action='consume' then b=original.body||jsonb_build_object('materialCost',total_cost);
   else b=original.body||jsonb_build_object('pricing',coalesce(original.body->'pricing','{}')||jsonb_build_object('recipe',recipe));end if;
   r=gl_private.write_record(w,coll,target,b);
  end;
 elsif action='cart' then r=gl_private.checkout(w,op,cmd);
 elsif action in ('buy','sell') then
  select * into strict original from public.gl_record where workspace=w and collection='items' and id=target::text;
  if qty is null or qty not between 1 and 1000000000 or paid<0 then raise exception 'Quantidade ou pagamento inválido';end if;
  if original.body->>'state'='archived' then raise exception 'Produto arquivado';end if;
  onhand=(original.body->>'quantity')::bigint;valuation=(original.body->>'value')::bigint;itemprice=(original.body->>'price')::bigint;
  if action='buy' then
   if amount is null or amount not between 1 and 1000000000000 then raise exception 'Custo inválido';end if;
   total=amount;cost=amount;onhand=onhand+qty;valuation=valuation+cost;coll='bills';
  else
   if qty>onhand or original.body->>'use'='Consumo interno' then raise exception 'Estoque insuficiente';end if;
   cost=round(valuation::numeric*qty/onhand);total=round(itemprice::numeric*qty/1000);
   onhand=onhand-qty;valuation=valuation-cost;coll='sales';
  end if;
  if paid>total or total>1000000000000 or valuation>9007199254740991 or onhand>9007199254740991 then raise exception 'Valor fora dos limites';end if;
  if exists(select 1 from public.gl_record where workspace=w and collection=coll and id=op::text) then raise exception 'Origem duplicada';end if;
  perform gl_private.write_record(w,'items',target::text,original.body||jsonb_build_object('quantity',onhand,'value',valuation));
  perform gl_private.write_record(w,'moves',op::text,jsonb_build_object('item',target,'quantity',case when action='sell' then -qty else qty end,'cost',cost,'date',opdate));
  r=gl_private.write_record(w,coll,op::text,jsonb_build_object('name',original.body->>'name','item',target,'amount',total,'paid',paid,'cost',cost,'quantity',qty,'date',opdate,'due',coalesce((cmd->>'due')::date,opdate)));
  if paid>0 then r=gl_private.write_record(w,'entries',op::text,jsonb_build_object('source',coll,'origin',op,'amount',paid,'date',opdate));end if;
 elsif action in ('itemEdit','itemArchive','expenseCancel') then
  coll=case when action='expenseCancel' then 'bills' else 'items' end;
  select * into strict original from public.gl_record where workspace=w and collection=coll and id=target and body is not null;
  if original.revision is distinct from (cmd->>'expected')::bigint then raise exception 'Conflito de revisão' using errcode='40001';end if;
  b=original.body;
  if action='expenseCancel' then
   if b->>'status'='Cancelado' or coalesce((b->>'paid')::bigint,0)<>0 or b ? 'item' or coalesce((b->>'stockPurchase')::boolean,false) then raise exception 'Somente despesas avulsas sem saldo pago podem ser canceladas';end if;
   b=b||jsonb_build_object('status','Cancelado');
  else
   if b->>'state'='archived' then raise exception 'Produto arquivado';end if;
   if action='itemArchive' then
    if coalesce((b->>'quantity')::bigint,0)<>0 or coalesce((b->>'value')::bigint,0)<>0
      or exists(select 1 from public.gl_record where workspace=w and collection='moves' and body->>'item'=target)
      or exists(select 1 from public.gl_record where workspace=w and collection='sales' and (body->>'item'=target or body->'lines' @> jsonb_build_array(jsonb_build_object('item',target))))
      or exists(select 1 from public.gl_record where workspace=w and collection='names' and body->'pricing'->'recipe' @> jsonb_build_array(jsonb_build_object('item',target))) then raise exception 'O produto tem estoque, movimentações ou vínculos';end if;
    b=b||jsonb_build_object('state','archived');
   else
    if length(trim(coalesce(cmd->>'name',''))) not between 1 and 120 or length(coalesce(cmd->>'category',''))>80 or length(coalesce(cmd->>'brand',''))>100
      or amount is null or amount not between 0 and 1000000000000 or coalesce((cmd->>'minimum')::bigint,0) not between 0 and 1000000000 then raise exception 'Revise o cadastro do produto';end if;
    b=b||jsonb_build_object('name',trim(cmd->>'name'),'price',amount,'category',trim(coalesce(cmd->>'category','')),'brand',trim(coalesce(cmd->>'brand','')),'minimum',coalesce((cmd->>'minimum')::bigint,0));
   end if;
  end if;
  r=gl_private.write_record(w,coll,target,b);
 elsif action in ('payment','status','amend','archive') then
  if coll is null or coll not in ('bookings','bills','sales') then raise exception 'Origem inválida';end if;
  select * into strict original from public.gl_record where workspace=w and collection=coll and id=target::text;
  if (cmd->>'expected')::bigint is distinct from original.revision then raise exception 'Conflito de revisão' using errcode='40001';end if;
  b=original.body;oldpaid=(b->>'paid')::bigint;
  if action in ('amend','archive') then
   if coll<>'bookings' or b->>'status'='Arquivado' then raise exception 'Atendimento indisponível';end if;
   if action='archive' then
    if oldpaid<>0 then raise exception 'Estorne o saldo antes de arquivar';end if;
    b=b||jsonb_build_object('status','Arquivado');
   else
    if amount is null or amount<oldpaid or amount not between 0 and 1000000000000 then raise exception 'Valor incompatível com o saldo';end if;
    b=b||jsonb_build_object('amount',amount,'price',amount);
   end if;
  elsif action='status' then
   if b->>'status'='Arquivado' then raise exception 'Atendimento arquivado';end if;
   newstatus=cmd->>'status';
   if coll<>'bookings' or newstatus is null or newstatus not in ('Confirmado','Concluído','Cancelado') then raise exception 'Situação inválida';end if;
   if newstatus='Confirmado' and b->>'start' is not null then
    perform gl_private.validate_booking_slot(w,target,left(b->>'start',16),coalesce((b->>'duration')::int,60),nullif(b->>'professional',''));
   end if;
   b=b||jsonb_build_object('status',newstatus);
  else
   if coll='sales' and (b->>'status'='Cancelado' or (b->>'cancelled'='true' and amount>0)) then raise exception 'Venda cancelada';end if;
   if amount is null or abs(amount)>1000000000000 or amount=0 or oldpaid+amount<0 or (amount>0 and (oldpaid+amount>(b->>'amount')::bigint or b->>'status' in ('Cancelado','Arquivado','Não compareceu'))) then raise exception 'Pagamento excede saldo';end if;
   perform gl_private.write_record(w,'entries',op::text,jsonb_build_object('source',coll,'origin',target,'amount',amount,'date',opdate));
   b=b||jsonb_build_object('paid',oldpaid+amount);
  end if;
  r=gl_private.write_record(w,coll,target::text,b);
 elsif action in ('aporte','retirada','prolabore') then
  if amount is null or amount not between 1 and 1000000000000 then raise exception 'Valor inválido';end if;
  r=gl_private.write_record(w,'entries',op::text,jsonb_build_object('source',action,'origin',target,'amount',amount,'date',opdate));
 elsif action='register' then
  coll='register';
  select * into original from public.gl_record where workspace=w and collection=coll and id=target::text;
  if (cmd->>'expected')::bigint is distinct from coalesce(original.revision,0) then raise exception 'Conflito de revisão' using errcode='40001';end if;
  if coalesce(cmd->>'kind','') not in ('supplier','plan','goal','reserve','blockedDay','professional') or amount is null or amount not between 0 and 1000000000000 or coalesce(length(trim(cmd->>'name')),0) not between 1 and 200 or coalesce(cmd->>'state','') not in ('active','archived') then raise exception 'Dados inválidos';end if;
  if original.body is not null and original.body->>'kind'<>cmd->>'kind' then raise exception 'Tipo divergente';end if;
  if cmd->>'kind'='professional' and cmd->>'state'='archived' and exists (
   select 1 from public.gl_record where workspace=w and collection='bookings'
    and body->>'professional'=target and body->>'status' in ('Agendado','Confirmado','Em atendimento')
  ) then raise exception 'Remarque os atendimentos ativos antes de arquivar';end if;
  if cmd->>'state'='active' and exists(select 1 from public.gl_record where workspace=w and collection=coll and id<>target::text and body->>'state'='active' and body->>'kind'=cmd->>'kind' and (cmd->>'kind'='reserve' or (cmd->>'kind'='blockedDay' and body->>'date'=opdate::text))) then raise exception 'Registro ativo duplicado';end if;
  if cmd->>'kind'='blockedDay' and cmd->>'state'='active' and exists (
   select 1 from public.gl_record where workspace=w and collection='bookings' and body->>'start' is not null
    and body->>'status' in ('Agendado','Confirmado','Em atendimento')
    and tsrange((body->>'start')::timestamp,
     (body->>'start')::timestamp+make_interval(mins=>coalesce((body->>'duration')::int,60)), '[)')
    && tsrange(opdate::timestamp,(opdate+1)::timestamp,'[)')
  ) then raise exception 'Dia com atendimento ativo';end if;
  r=gl_private.write_record(w,coll,target::text,coalesce(original.body,'{}')||jsonb_build_object('name',trim(cmd->>'name'),'description',trim(cmd->>'name'),'kind',cmd->>'kind','amount',amount,'date',opdate,'state',cmd->>'state'));
 else raise exception 'Ação inválida';end if;
 perform gl_private.write_record(w,'audit',op::text,jsonb_build_object('action',action,'member',auth.uid(),'origin',target,'date',opdate,'at',clock_timestamp()));
 insert into public.gl_receipt values(w,op,cmd,r);
 return r;
end $$;

create or replace function public.gl_reschedule(w uuid, op uuid, cmd jsonb)
returns bigint language plpgsql security definer set search_path='' as $$
declare
 booking public.gl_record;
 receipt public.gl_receipt;
 booking_id text:=cmd->>'target';
 local_start text:=cmd->>'start';
 duration_minutes integer;
 staff text;
 final_revision bigint;
begin
 if not exists(select 1 from public.gl_membership where workspace=w and member=auth.uid() and role in ('owner','editor')) then
  raise exception 'Acesso negado' using errcode='42501';
 end if;
 if op is null or booking_id is null or cmd->>'action' is distinct from 'reschedule' then raise exception 'Comando incompleto';end if;
 perform 1 from public.gl_workspace where id=w for update;
 select * into receipt from public.gl_receipt where workspace=w and operation=op;
 if found then
  if receipt.request is distinct from cmd then raise exception 'Operação divergente';end if;
  return receipt.revision;
 end if;
 if exists(select 1 from public.gl_record where workspace=w and collection='audit' and id=op::text) then raise exception 'Identificador já utilizado';end if;
 select * into strict booking from public.gl_record where workspace=w and collection='bookings' and id=booking_id and body is not null;
 if booking.revision is distinct from (cmd->>'expected')::bigint then raise exception 'Conflito de revisão' using errcode='40001';end if;
 if coalesce(booking.body->>'status','') not in ('Agendado','Confirmado') then raise exception 'Só é possível remarcar atendimentos ativos';end if;
 duration_minutes=(cmd->>'duration')::integer;
 staff=case when cmd ? 'professional' then nullif(cmd->>'professional','') else nullif(booking.body->>'professional','') end;
 perform gl_private.validate_booking_slot(w,booking_id,local_start,duration_minutes,staff,staff is not distinct from nullif(booking.body->>'professional',''));
 perform gl_private.write_record(w,'bookings',booking_id,(booking.body-'professional')||jsonb_strip_nulls(
  jsonb_build_object('start',local_start,'duration',duration_minutes,'professional',staff)));
 final_revision=gl_private.write_record(w,'audit',op::text,jsonb_build_object('action','reschedule','member',auth.uid(),'origin',booking_id,'date',current_date,'at',clock_timestamp()));
 insert into public.gl_receipt values(w,op,cmd,final_revision);
 return final_revision;
end $$;
commit;
