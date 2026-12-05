begin;
create schema if not exists gl_private;
revoke all on schema gl_private from public,anon,authenticated;
create function gl_private.write_record(w uuid,c text,k text,b jsonb) returns bigint
language plpgsql set search_path='' as $$
declare r bigint;
begin
 update public.gl_workspace set revision=revision+1 where id=w returning revision into strict r;
 insert into public.gl_record values(w,c,k,b,r)
 on conflict(workspace,collection,id) do update set body=excluded.body,revision=excluded.revision;
 return r;
end $$;
revoke all on function gl_private.write_record(uuid,text,text,jsonb) from public,anon,authenticated;

create function gl_private.checkout(w uuid,op uuid,cmd jsonb) returns bigint language plpgsql set search_path='' as $$
declare line jsonb; item public.gl_record; qty bigint; stock bigint; value bigint; cost bigint; price bigint;
 subtotal bigint:=0; costs bigint:=0; reduction bigint:=coalesce((cmd->>'discount')::bigint,0); paid bigint:=coalesce((cmd->>'paid')::bigint,0);
 lines jsonb:='[]'; parts jsonb:='[]'; n int:=coalesce((cmd->>'count')::int,1); amount bigint; r bigint; i int;
 due date:=coalesce((cmd->>'due')::date,current_date); day date:=coalesce((cmd->>'date')::date,current_date);
begin
 if jsonb_typeof(cmd->'lines') is distinct from 'array' or jsonb_array_length(cmd->'lines') not between 1 and 100 or n not between 1 and 60 then raise exception 'Revise os itens e as parcelas';end if;
 if exists(select 1 from jsonb_array_elements(cmd->'lines') x group by x->>'item' having count(*)>1) then raise exception 'Item repetido';end if;
 if exists(select 1 from public.gl_record where workspace=w and collection='sales' and id=op::text) then raise exception 'Venda já existe';end if;
 if nullif(cmd->>'client','') is not null and not exists(select 1 from public.gl_record where workspace=w and collection='names' and id=cmd->>'client' and body->>'kind'='client') then raise exception 'Cliente indisponível';end if;
 for line in select * from jsonb_array_elements(cmd->'lines') loop
  select * into strict item from public.gl_record where workspace=w and collection='items' and id=line->>'item' and body is not null;
  qty=(line->>'quantity')::bigint;stock=(item.body->>'quantity')::bigint;value=(item.body->>'value')::bigint;price=(item.body->>'price')::bigint;
  if qty is null or qty not between 1 and 1000000000 or qty>stock or item.body->>'use'='Consumo interno' then raise exception 'Estoque insuficiente ou indisponível';end if;
  cost=round(value::numeric*qty/stock);subtotal=subtotal+round(price::numeric*qty/1000);costs=costs+cost;
  perform gl_private.write_record(w,'items',item.id,item.body||jsonb_build_object('quantity',stock-qty,'value',value-cost));
  if exists(select 1 from public.gl_record where workspace=w and collection='moves' and id=(op::text||'-'||item.id)) then raise exception 'Movimento duplicado';end if;
  perform gl_private.write_record(w,'moves',op::text||'-'||item.id,jsonb_build_object('item',item.id,'quantity',-qty,'cost',cost,'date',day));
  lines=lines||jsonb_build_array(jsonb_build_object('item',item.id,'name',item.body->>'name','quantity',qty,'price',price,'cost',cost));
 end loop;
 if reduction not between 0 and subtotal or subtotal>1000000000000 or paid not between 0 and subtotal-reduction then raise exception 'Pagamento ou desconto inválido';end if;
 amount=subtotal-reduction;
 for i in 0..n-1 loop
  parts=parts||jsonb_build_array(jsonb_build_object('date',(due+make_interval(months=>i))::date,'amount',amount/n+case when i<amount%n then 1 else 0 end));
 end loop;
 r=gl_private.write_record(w,'sales',op::text,jsonb_build_object('name',lines->0->>'name','date',day,'due',due,'amount',amount,'cost',costs,'paid',paid,'discount',reduction,'client',cmd->>'client','parts',parts,'lines',lines));
 if paid>0 then r=gl_private.write_record(w,'entries',op::text,jsonb_build_object('source','sales','origin',op,'amount',paid,'date',day));end if;
 return r;
end $$;
revoke all on function gl_private.checkout(uuid,uuid,jsonb) from public,anon,authenticated;

create function public.gl_finance(w uuid,op uuid,cmd jsonb) returns bigint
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
 if action not in ('payment','status','amend','archive') then perform target::uuid;end if;
 if op is null or coalesce(length(target),0) not between 1 and 128 or action is null then raise exception 'Comando incompleto';end if;
 if exists(select 1 from public.gl_record where workspace=w and id=op::text and collection in ('moves','entries','audit')) then raise exception 'Identificador já utilizado';end if;
 if action in ('item','booking','expense') then
  coll=case action when 'item' then 'items' when 'booking' then 'bookings' else 'bills' end;
  if exists(select 1 from public.gl_record where workspace=w and collection=coll and id=target::text) then raise exception 'Registro já existe';end if;
  if coalesce(length(trim(cmd->>'name')),0) not between 1 and 120 or amount is null or amount not between 0 and 1000000000000 then raise exception 'Valor ou nome inválido';end if;
  b=jsonb_build_object('name',cmd->>'name','date',opdate,'due',coalesce((cmd->>'due')::date,opdate));
  if action='item' then b=b||jsonb_build_object('price',amount,'quantity',0,'value',0,'unit',left(coalesce(nullif(cmd->>'unit',''),'un'),16));
  else b=b||jsonb_build_object('amount',amount,'paid',0,'status',case when action='booking' then 'Confirmado' else 'Aberto' end);end if;
  if action='booking' and (cmd ? 'client' or cmd ? 'service' or cmd ? 'start') then
   if not exists(select 1 from public.gl_record where workspace=w and collection='names' and id=cmd->>'client' and body->>'kind'='client')
    or not exists(select 1 from public.gl_record where workspace=w and collection='names' and id=cmd->>'service' and body->>'kind'='service')
    or nullif(cmd->>'start','') is null or coalesce((cmd->>'duration')::int,0) not between 1 and 1440 then raise exception 'Revise o agendamento';end if;
   if exists(select 1 from public.gl_record where workspace=w and collection='register' and body->>'kind'='blockedDay' and body->>'state'='active' and body->>'date'=left(cmd->>'start',10)) then raise exception 'Dia bloqueado';end if;
   if exists(select 1 from public.gl_record where workspace=w and collection='bookings' and body->>'status' not in ('Cancelado','Concluído') and tsrange((body->>'start')::timestamp,(body->>'start')::timestamp+make_interval(mins=>(body->>'duration')::int),'[)') && tsrange((cmd->>'start')::timestamp,(cmd->>'start')::timestamp+make_interval(mins=>(cmd->>'duration')::int),'[)') and body->>'start' is not null) then raise exception 'Horário ocupado';end if;
   b=b||jsonb_build_object('client',cmd->>'client','service',cmd->>'service','start',cmd->>'start','duration',(cmd->>'duration')::int);
  end if;
  r=gl_private.write_record(w,coll,target::text,b);
 elsif action='return' then
  declare sale public.gl_record; line jsonb; idx integer; sold bigint; returned bigint; allowance bigint:=coalesce((cmd->>'allowance')::bigint,0);
  begin
   select * into strict sale from public.gl_record where workspace=w and collection='sales' and id=target;
   if sale.revision is distinct from (cmd->>'expected')::bigint then raise exception 'Conflito de revisão' using errcode='40001';end if;
   b=sale.body;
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
    if units is null or units not between 1 and 1000000000 or material.body->>'use'='Revenda' then raise exception 'Material ou quantidade inválida';end if;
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
   b=b||jsonb_build_object('status',newstatus);
  else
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
  if coalesce(cmd->>'kind','') not in ('supplier','plan','goal','reserve','blockedDay') or amount is null or amount not between 0 and 1000000000000 or coalesce(length(trim(cmd->>'name')),0) not between 1 and 200 or coalesce(cmd->>'state','') not in ('active','archived') then raise exception 'Dados inválidos';end if;
  if original.body is not null and original.body->>'kind'<>cmd->>'kind' then raise exception 'Tipo divergente';end if;
  if cmd->>'state'='active' and exists(select 1 from public.gl_record where workspace=w and collection=coll and id<>target::text and body->>'state'='active' and body->>'kind'=cmd->>'kind' and (cmd->>'kind'='reserve' or (cmd->>'kind'='blockedDay' and body->>'date'=opdate::text))) then raise exception 'Registro ativo duplicado';end if;
  if cmd->>'kind'='blockedDay' and cmd->>'state'='active' and exists(select 1 from public.gl_record where workspace=w and collection='bookings' and left(body->>'start',10)=opdate::text and body->>'status' not in ('Concluído','Cancelado')) then raise exception 'Dia com atendimento ativo';end if;
  r=gl_private.write_record(w,coll,target::text,coalesce(original.body,'{}')||jsonb_build_object('name',trim(cmd->>'name'),'description',trim(cmd->>'name'),'kind',cmd->>'kind','amount',amount,'date',opdate,'state',cmd->>'state'));
 else raise exception 'Ação inválida';end if;
 perform gl_private.write_record(w,'audit',op::text,jsonb_build_object('action',action,'member',auth.uid(),'origin',target,'date',opdate,'at',clock_timestamp()));
 insert into public.gl_receipt values(w,op,cmd,r);
 return r;
end $$;
revoke all on function public.gl_finance(uuid,uuid,jsonb) from public,anon;
grant execute on function public.gl_finance(uuid,uuid,jsonb) to authenticated;
commit;
