begin;

alter function public.gl_booking_record(uuid,uuid,jsonb) rename to booking_record_original;
alter function public.booking_record_original(uuid,uuid,jsonb) set schema gl_private;
revoke all on function gl_private.booking_record_original(uuid,uuid,jsonb) from public,anon,authenticated;

-- Local backups use a numeric booking id inside the consumption movement key.
create function gl_private.booking_material(booking_key text, booking jsonb, move_key text, movement jsonb)
returns boolean language sql immutable set search_path='' as $$
  select movement->>'origin'=booking_key or (
    movement->>'origin'='Consumo' and move_key='consumo-'||(booking->>'id')||'-'||(movement->>'item')
  )
$$;
revoke all on function gl_private.booking_material(text,jsonb,text,jsonb) from public,anon,authenticated;

create function public.gl_booking_record(w uuid,op uuid,cmd jsonb) returns bigint
language plpgsql security definer set search_path='' as $$
declare
  a text:=cmd->>'action'; k text:=cmd->>'target'; receipt public.gl_receipt;
  booking public.gl_record; contract public.gl_record; payment public.gl_record; movement public.gl_record; stock public.gl_record;
  b jsonb; result jsonb; dependencies jsonb; paid bigint; material_cost bigint; total bigint;
  customer text; service text; starts text; price bigint; rev bigint; credit text; keep_cash boolean;
begin
  if a in ('bookingEdit','bookingDelete') then return gl_private.booking_record_original(w,op,cmd);end if;
  if a is null or a not in ('completedEdit','completedReopen','completedDelete','completedReconcile') or op is null then raise exception 'Correção inválida';end if;
  if not exists(select 1 from public.gl_membership where workspace=w and member=auth.uid() and role in ('owner','editor')) then raise exception 'Acesso negado' using errcode='42501';end if;
  perform 1 from public.gl_workspace where id=w for update;
  select * into receipt from public.gl_receipt where workspace=w and operation=op;
  if found then
    if receipt.request is distinct from cmd then raise exception 'Operação divergente';end if;
    return receipt.revision;
  end if;
  if exists(select 1 from public.gl_record where workspace=w and collection='audit' and id=op::text) then raise exception 'Identificador já utilizado';end if;
  select * into strict booking from public.gl_record where workspace=w and collection='bookings' and id=k and body is not null;
  b=booking.body;
  if booking.revision is distinct from (cmd->>'expected')::bigint then raise exception 'Atendimento alterado. Confira os detalhes novamente' using errcode='40001';end if;
  if b->>'status' is distinct from 'Concluído' then raise exception 'Selecione um atendimento concluído';end if;
  if b ? 'contractId' then
    select * into strict contract from public.gl_record where workspace=w and collection='sales' and id=b->>'contractId' and body ? 'contract';
  end if;
  -- Include related rows modified independently of the booking, including date-only payment corrections.
  select coalesce(jsonb_object_agg(collection||':'||id, revision),'{}') into dependencies
    from public.gl_record where workspace=w and body is not null and (
    (collection='entries' and body->>'source'='bookings' and body->>'origin'=k)
    or (collection='moves' and gl_private.booking_material(k,b,id,body))
    or (collection='sales' and id=contract.id)
    or (collection='register' and id='points:bookings:'||k)
    or (collection='items' and cmd->>'materials'='reverse' and id in (select m.body->>'item' from public.gl_record m where m.workspace=w and m.collection='moves' and gl_private.booking_material(k,b,m.id,m.body))));
  if dependencies is distinct from (cmd->>'dependencies')::jsonb then raise exception 'Os vínculos mudaram. Abra novamente a correção' using errcode='40001';end if;

  if a='completedReconcile' then
    select coalesce(sum((body->>'amount')::bigint),0) into paid from public.gl_record
      where workspace=w and collection='entries' and body->>'source'='bookings' and body->>'origin'=k;
    if cmd->>'confirmed' is distinct from 'yes' or paid<0 or paid=coalesce((b->>'paid')::bigint,0) then
      raise exception 'Confira os recebimentos e estornos individuais antes de conciliar o total';
    end if;
    result=b||jsonb_build_object('paid',paid);
  elsif a in ('completedEdit','completedReopen') then
    starts=coalesce(nullif(cmd->>'start',''),left(b->>'start',16));
    if a='completedReopen' or starts is distinct from left(b->>'start',16) then
      perform gl_private.validate_booking_slot(w,k,starts,coalesce((b->>'duration')::int,60),nullif(b->>'professional',''),a='completedEdit');
      perform gl_private.apply_hours(w,op,jsonb_build_object('action','booking','target',k,'start',starts,'professional',b->>'professional','duration',coalesce((b->>'duration')::int,60),'outsideConfirmed',cmd->>'outsideConfirmed'));
      if contract.id is not null and (starts::date<(contract.body->>'date')::date or starts::date>(contract.body->>'expires')::date) then raise exception 'Escolha uma data dentro da validade do contrato';end if;
    end if;
    if coalesce((b->>'materialCost')::bigint,0)<>0 and not b ? 'materialDate' then
      b=b||jsonb_build_object('materialDate',coalesce(left(b->>'start',10),b->>'date'));
    end if;
    if a='completedReopen' then
      if contract.id is not null and contract.body->>'status' is distinct from 'Ativo' then raise exception 'O contrato foi encerrado. Corrija a sessão pelo histórico';end if;
      result=b||jsonb_build_object('status','Confirmado','start',starts,'date',left(starts,10));
    else
      customer=coalesce(cmd->>'client',b->>'client',''); service=coalesce(cmd->>'service',b->>'service',''); price=(cmd->>'amount')::bigint;
      if coalesce(length(trim(cmd->>'name')),0) not between 1 and 120 or length(coalesce(cmd->>'notes',''))>250 or price is null or price not between coalesce((b->>'paid')::bigint,0) and 1000000000000 then raise exception 'Revise descrição e valor. Confira os recebimentos antes de reduzir o preço';end if;
      if starts is distinct from left(b->>'start',16) and starts::timestamp>(now() at time zone coalesce((select body#>>'{hours,zone}' from public.gl_record where workspace=w and collection='register' and id='opening-hours'),'America/Sao_Paulo')) then raise exception 'Para uma data futura, reabra o atendimento';end if;
      if customer is distinct from coalesce(b->>'client','') then
        if contract.id is not null or coalesce((b->>'paid')::bigint,0)<>0 or exists(select 1 from jsonb_object_keys(dependencies) key where key like 'entries:%' or key like 'register:%') then raise exception 'O vínculo da cliente está protegido pelo histórico financeiro ou de fidelidade';end if;
        if customer<>'' and not exists(select 1 from public.gl_record where workspace=w and collection='names' and id=customer and body->>'kind'='client') then raise exception 'Escolha uma cliente cadastrada';end if;
      end if;
      if service is distinct from coalesce(b->>'service','') then
        if contract.id is not null or coalesce((b->>'materialCost')::bigint,0)<>0 or exists(select 1 from jsonb_object_keys(dependencies) key where key like 'moves:%') then raise exception 'O serviço está vinculado ao contrato ou ao consumo de materiais';end if;
        if service<>'' and not exists(select 1 from public.gl_record where workspace=w and collection='names' and id=service and body->>'kind'='service') then raise exception 'Escolha um serviço cadastrado';end if;
      end if;
      if contract.id is not null and price<>0 then raise exception 'Corrija o valor na contratação';end if;
      result=(b-'client'-'service')||jsonb_strip_nulls(jsonb_build_object('name',trim(cmd->>'name'),'notes',trim(coalesce(cmd->>'notes','')),'amount',price,'price',price,'client',nullif(customer,''),'service',nullif(service,'')));
      if starts is distinct from left(b->>'start',16) then
        result=result||jsonb_build_object('start',starts,'date',left(starts,10));
      end if;
      if service is distinct from coalesce(b->>'service','') then result=result-'materialCost';end if;
    end if;
  else
    select coalesce(sum((body->>'amount')::bigint),0) into paid from public.gl_record where workspace=w and collection='entries' and body->>'source'='bookings' and body->>'origin'=k;
    if paid<0 or paid is distinct from coalesce((b->>'paid')::bigint,0) then raise exception 'Confira os recebimentos individuais e o saldo antes de excluir';end if;
    if exists(select 1 from jsonb_object_keys(dependencies) key where key like 'entries:%') then
      if coalesce(cmd->>'payments','') not in ('credit','incorrect') then raise exception 'Informe o destino dos recebimentos';end if;
      keep_cash=cmd->>'payments'='credit';
      if keep_cash then
        credit=op::text;
        if exists(select 1 from public.gl_record where workspace=w and collection='sales' and id=credit) then raise exception 'Identificador de crédito já utilizado';end if;
        perform gl_private.write_record(w,'sales',credit,jsonb_build_object('kind','bookingCredit','name','Crédito · '||(b->>'name'),'client',b->>'client','amount',0,'cost',0,'paid',paid,'date',gl_private.business_day(w),'status','Cancelado','cancelled',true));
      end if;
      for payment in select * from public.gl_record where workspace=w and collection='entries' and body->>'source'='bookings' and body->>'origin'=k loop
        result=case when keep_cash then payment.body||jsonb_build_object('source','sales','origin',credit) else null end;
        perform gl_private.write_record(w,'entries',payment.id,result);
        perform gl_private.write_record(w,'audit',op::text||':payment:'||payment.id,jsonb_build_object('action',case when keep_cash then 'entryEdit' else 'entryDelete' end,'entry',payment.id,'source','bookings','origin',k,'name',b->>'name','reason',left(cmd->>'reason',250),'before',payment.body,'after',result,'member',auth.uid(),'at',clock_timestamp()));
      end loop;
    end if;
    select coalesce(sum((body->>'cost')::bigint),0) into total from public.gl_record where workspace=w and collection='moves' and gl_private.booking_material(k,b,id,body);
    material_cost=coalesce((b->>'materialCost')::bigint,total);
    if material_cost<>0 or exists(select 1 from jsonb_object_keys(dependencies) key where key like 'moves:%') then
      if coalesce(cmd->>'materials','') not in ('keep','reverse') then raise exception 'Informe se os materiais foram utilizados';end if;
      if cmd->>'materials'='reverse' and total<>material_cost then raise exception 'Custo sem baixas correspondentes. Preserve o consumo e confira o estoque';end if;
      perform gl_private.write_record(w,'register','materials:'||op,jsonb_build_object('kind','materialCorrection','name',b->>'name','origin',k,'cost',case when cmd->>'materials'='keep' then material_cost else 0 end,'date',coalesce(b->>'materialDate',left(b->>'start',10),b->>'date'),'reason',cmd->>'reason'));
      for movement in select * from public.gl_record where workspace=w and collection='moves' and gl_private.booking_material(k,b,id,body) loop
        if cmd->>'materials'='reverse' then
          select * into strict stock from public.gl_record where workspace=w and collection='items' and id=movement.body->>'item' and body is not null;
          if coalesce((movement.body->>'quantity')::bigint,0)>=0 or coalesce((movement.body->>'cost')::bigint,-1)<0 then raise exception 'Movimentação incompatível com uma baixa de material';end if;
          perform gl_private.write_record(w,'items',stock.id,stock.body||jsonb_build_object('quantity',(stock.body->>'quantity')::bigint-(movement.body->>'quantity')::bigint,'value',(stock.body->>'value')::bigint+(movement.body->>'cost')::bigint));
          perform gl_private.write_record(w,'moves',op::text||':reverse:'||movement.id,jsonb_build_object('item',stock.id,'origin','materials:'||op,'quantity',-(movement.body->>'quantity')::bigint,'cost',(movement.body->>'cost')::bigint,'date',gl_private.business_day(w),'reverses',movement.id));
        end if;
        perform gl_private.write_record(w,'moves',movement.id,movement.body||jsonb_build_object('origin','materials:'||op));
      end loop;
    end if;
    result=null;
  end if;
  rev=gl_private.write_record(w,'bookings',k,result);
  perform gl_private.write_record(w,'audit',op::text,jsonb_build_object('action',a,'origin',k,'before',booking.body,'after',result,'credit',credit,'payments',cmd->>'payments','materials',cmd->>'materials','reason',left(cmd->>'reason',250),'at',clock_timestamp(),'member',auth.uid()));
  insert into public.gl_receipt values(w,op,cmd,rev);
  return rev;
end $$;
revoke all on function public.gl_booking_record(uuid,uuid,jsonb) from public,anon;
grant execute on function public.gl_booking_record(uuid,uuid,jsonb) to authenticated;

create or replace function gl_private.loyalty_event() returns trigger language plpgsql set search_path='' as $$
declare
  cmd jsonb:=new.request; a text:=cmd->>'action'; k text:=cmd->>'target'; coll text; rowbody jsonb; rules jsonb; oldlot jsonb; lot_id text; customer text;
  earned bigint:=0; before_points bigint; eligible bigint; expiry date; active boolean; svc jsonb; participating numeric; subtotal numeric;
begin
  if a in ('booking','status','archive','amend','bookingDelete','completedEdit','completedReopen','completedDelete','completedReconcile') then coll='bookings';
  elsif a in ('contract','contractCancel','cart','return','saleCancel','saleCredit') then coll='sales'; if a='cart' then k=new.operation::text;end if;
  elsif a in ('entryEdit','entryDelete') then
    if a='entryEdit' and exists(select 1 from public.gl_record where workspace=new.workspace and collection='audit' and id=new.operation::text and body#>>'{before,amount}'=body#>>'{after,amount}') then return new;end if;
    select body->>'source',body->>'origin' into coll,k from public.gl_record where workspace=new.workspace and collection='audit' and id=new.operation::text;
  elsif a='payment' then coll=cmd->>'collection'; else return new;end if;
  if coll is null or coll not in ('bookings','sales') then return new;end if;
  select body into rowbody from public.gl_record where workspace=new.workspace and collection=coll and id=k;
  lot_id='points:'||coll||':'||k;
  select body into oldlot from public.gl_record where workspace=new.workspace and collection='register' and id=lot_id;
  customer=coalesce(rowbody->>'client',oldlot->>'client');
  if customer is null or customer='' then return new;end if;
  select (body->>'loyalty')::boolean into active from public.gl_record where workspace=new.workspace and collection='register' and id='features';
  if oldlot is null and active is not true then return new;end if;
  select coalesce(oldlot->'rules',body) into rules from public.gl_record where workspace=new.workspace and collection='register' and id='loyalty-rules';
  if rules is null then return new;end if;
  before_points=coalesce((oldlot->>'points')::bigint,0);
  eligible=least(coalesce((rowbody->>'paid')::bigint,0),coalesce((rowbody->>'amount')::bigint,0));
  if coll='sales' and not rowbody ? 'contract' and jsonb_typeof(rowbody->'lines')='array' then
    select coalesce(sum(round((l->>'price')::numeric*(l->>'quantity')::bigint/1000)),0),
           coalesce(sum(case when jsonb_array_length(coalesce(rules->'products','[]'))=0 or rules->'products' ? (l->>'item') then round((l->>'price')::numeric*((l->>'quantity')::bigint-coalesce((l->>'returned')::bigint,0))/1000) else 0 end),0)
      into subtotal,participating from jsonb_array_elements(rowbody->'lines') l;
    eligible=case when subtotal>0 then least(eligible,round(coalesce((rowbody->>'historicalAmount')::numeric,(rowbody->>'amount')::numeric)*participating/subtotal)) else 0 end;
  end if;
  if rowbody is not null and (coll='sales' or rowbody->>'status'='Concluído') and coalesce(rowbody->>'status','') not in ('Cancelado','Arquivado') and eligible>=(rules->>'minimum')::bigint and (not (rowbody ?| array['contract','contractId']) or (rules->>'packages')::boolean) and ((rules->>'discounts')::boolean or coalesce((rowbody->>'discount')::bigint,0)=0) then
    if coll='bookings' then
      select value into svc from jsonb_array_elements(rules->'services') where value->>'item'=rowbody->>'service';
    end if;
    if coll='bookings' and jsonb_array_length(rules->'services')>0 and svc is null then earned=0;
    elsif rules->>'model'='spend' then earned=eligible/(rules->>'unit')::bigint;
    elsif coll='bookings' and rules->>'model'='visits' then earned=1;
    elsif coll='bookings' and rules->>'model'='service' then earned=coalesce((svc->>'quantity')::bigint,0);
    end if;
  end if;
  if active is not true then earned=least(earned,before_points);end if;
  if earned=before_points then return new;end if;
  expiry=case when oldlot is not null then (oldlot->>'expires')::date when (rules->>'days')::int>0 then current_date+(rules->>'days')::int end;
  perform gl_private.write_record(new.workspace,'register',lot_id,jsonb_strip_nulls(jsonb_build_object('kind','pointLot','client',customer,'points',earned,'spent',coalesce((oldlot->>'spent')::bigint,0),'rules',rules,'expires',expiry,'origin',k)));
  perform gl_private.write_record(new.workspace,'register','ledger:'||new.operation,jsonb_build_object('kind','pointEvent','client',customer,'points',earned-before_points,'name',case when earned>before_points then 'Acúmulo' else 'Reversão' end,'origin',k,'date',current_date));
  return new;
end $$;

create or replace function public.gl_restore(w uuid,expected bigint,snap jsonb) returns bigint language plpgsql security definer set search_path='' as $$
begin
 if not exists(select 1 from public.gl_membership where workspace=w and member=auth.uid() and role='owner') then raise exception 'Acesso negado' using errcode='42501';end if;
 perform 1 from public.gl_workspace where id=w for update;
 if exists(select 1 from public.gl_record a where a.workspace=w and a.collection='audit' and a.body->>'action' in ('entryEdit','entryDelete','expenseEdit','expenseDelete','completedEdit','completedReopen','completedDelete','completedReconcile') and not exists
   (select 1 from jsonb_array_elements(snap->'records') s where s->>'collection'='audit' and s->>'id'=a.id and s->'body'=a.body))
 then raise exception 'Esta cópia é anterior a uma correção financeira. Selecione uma cópia mais recente';end if;
 return gl_private.restore_before_corrections(w,expected,snap);
end $$;
revoke all on function public.gl_restore(uuid,bigint,jsonb) from public,anon;
grant execute on function public.gl_restore(uuid,bigint,jsonb) to authenticated;
commit;
