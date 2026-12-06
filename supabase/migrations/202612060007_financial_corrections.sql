begin;
create function gl_private.business_day(w uuid) returns date language sql stable set search_path='' as $$
 select (now() at time zone coalesce((select body#>>'{hours,zone}' from public.gl_record
 where workspace=w and collection='register' and id='opening-hours'),'America/Sao_Paulo'))::date;
$$;

-- All entry-producing RPCs write their receipt in the same transaction.
create function gl_private.cash_date() returns trigger language plpgsql set search_path='' as $$
declare e public.gl_record; d date; b jsonb;
begin
 if coalesce(new.request->>'action','') not in ('payment','cart','contract','buy','sell','aporte','retirada','prolabore','saleCancel') then return new; end if;
 select * into e from public.gl_record where workspace=new.workspace and collection='entries' and id=new.operation::text and body is not null;
 if not found then return new; end if;
 d=(case when new.request->>'action' in ('cart','contract','buy','sell') then coalesce(new.request->>'paymentDate',e.body->>'date') else e.body->>'date' end)::date;
 if not (new.request ? 'date' or new.request ? 'paymentDate') then d=gl_private.business_day(new.workspace);end if;
 if d is null or not isfinite(d) or d>gl_private.business_day(new.workspace) then raise exception 'Escolha uma data financeira até hoje'; end if;
 if (e.body->>'amount')::bigint<0 and exists(
   select 1 from (select sum(sum((body->>'amount')::bigint)) over(order by case when id=e.id then d else (body->>'date')::date end) balance
     from public.gl_record where workspace=new.workspace and collection='entries' and body->>'source'=e.body->>'source' and body->>'origin'=e.body->>'origin'
     group by case when id=e.id then d else (body->>'date')::date end) totals where balance<0
 ) then raise exception 'A data do estorno deve respeitar os pagamentos recebidos';end if;
 b=e.body||jsonb_build_object('date',d);
 if new.request->>'action' in ('aporte','retirada','prolabore') then b=b||jsonb_build_object('name',left(new.request->>'name',120));end if;
 if new.request ? 'method' then b=b||jsonb_build_object('method',left(new.request->>'method',80));end if;
 if b is distinct from e.body then perform gl_private.write_record(new.workspace,'entries',e.id,b);end if;
 return new;
end $$;
create trigger financial_date before insert on public.gl_receipt for each row execute function gl_private.cash_date();

create function public.gl_correct_finance(w uuid, op uuid, cmd jsonb) returns bigint language plpgsql security definer set search_path='' as $$
declare a text:=cmd->>'action'; e public.gl_record; origin public.gl_record; receipt public.gl_receipt;
 b jsonb; d date; v bigint; delta bigint; paid bigint; total bigint; rev bigint; src text; k text; previous jsonb; linked jsonb; child public.gl_record;
begin
 if not exists(select 1 from public.gl_membership where workspace=w and member=auth.uid() and role in ('owner','editor')) then raise exception 'Acesso negado' using errcode='42501';end if;
 perform 1 from public.gl_workspace where id=w for update;
 select * into receipt from public.gl_receipt where workspace=w and operation=op;
 if found then
   if receipt.request is distinct from cmd then raise exception 'Operação divergente';end if;
   return receipt.revision;
 end if;
 if op is null or exists(select 1 from public.gl_record where workspace=w and collection='audit' and id=op::text) then raise exception 'Operação inválida';end if;
 if a is null or a not in ('entryEdit','entryDelete','expenseEdit','expenseDelete') then raise exception 'Correção inválida';end if;
 select * into strict e from public.gl_record where workspace=w and collection=case when a like 'expense%' then 'bills' else 'entries' end and id=cmd->>'target' and body is not null;
 if e.revision is distinct from (cmd->>'expected')::bigint then raise exception 'Movimentação alterada' using errcode='40001';end if;
 previous=e.body;
 if a in ('expenseEdit','entryEdit') then
   d=(cmd->>'date')::date; v=(cmd->>'amount')::bigint;
   if d is null or not isfinite(d) or v is null or v not between 1 and 1000000000000 or (a='entryEdit' and d>gl_private.business_day(w)) then raise exception 'Revise o valor e a data';end if;
   b=e.body||jsonb_build_object('date',d,'amount',v,'name',left(trim(cmd->>'name'),120),'category',left(cmd->>'category',120),'notes',left(cmd->>'notes',250));
 end if;
 if a like 'expense%' then
   if e.body ? 'item' or e.body->>'stockPurchase'='true' then raise exception 'Use a devolução na compra de estoque';end if;
   if a='expenseDelete' then
     select coalesce(jsonb_object_agg(id,revision),'{}'),coalesce(sum((body->>'amount')::bigint),0)
       into linked,total from public.gl_record where workspace=w and collection='entries' and body->>'source'='bills' and body->>'origin'=e.id;
     if total is distinct from coalesce((e.body->>'paid')::bigint,0) then raise exception 'Confira a divergência no histórico da despesa';end if;
     if linked<>'{}'::jsonb then
       if linked is distinct from (cmd->>'incorrectPayments')::jsonb then raise exception 'Confira e confirme os pagamentos incorretos vinculados';end if;
       for child in select * from public.gl_record where workspace=w and collection='entries' and linked ? id loop
         perform gl_private.write_record(w,'entries',child.id,null);
         perform gl_private.write_record(w,'audit',op::text||':'||child.id,jsonb_build_object('action','entryDelete','entry',child.id,'origin',e.id,'source','bills','before',child.body,'after',null,'reason',left(cmd->>'reason',250),'member',auth.uid(),'at',clock_timestamp()));
       end loop;
     end if;
   end if;
   if a='expenseEdit' then
     if nullif(cmd->>'due','') is null or not isfinite((cmd->>'due')::date) then raise exception 'Informe o vencimento';end if;
     if coalesce(length(trim(cmd->>'name')),0)=0 or v<(e.body->>'paid')::bigint then raise exception 'Revise a descrição e os pagamentos da despesa';end if;
     b=b||jsonb_build_object('due',(cmd->>'due')::date);
   end if;
 else
   src=e.body->>'source'; k=e.body->>'origin';
   if a='entryEdit' then b=b||jsonb_build_object('amount',v*sign((e.body->>'amount')::bigint),'method',left(cmd->>'method',80));end if;
   if src in ('sales','bookings','bills') then
     select * into strict origin from public.gl_record where workspace=w and collection=src and id=k and body is not null;
     if origin.revision is distinct from (cmd->>'originRevision')::bigint or src is distinct from cmd->>'collection' or k is distinct from cmd->>'origin' then raise exception 'Origem alterada' using errcode='40001';end if;
     delta=coalesce((b->>'amount')::bigint,0)-(e.body->>'amount')::bigint;
     paid=(origin.body->>'paid')::bigint;
     select sum((body->>'amount')::bigint) into total from public.gl_record where workspace=w and collection='entries' and body->>'source'=src and body->>'origin'=k;
     if paid is distinct from total then raise exception 'O histórico diverge do saldo. Confira os recebimentos da origem';end if;
     if paid+delta<0 or (delta>0 and paid+delta>greatest((origin.body->>'amount')::bigint,paid) and not ((e.body->>'amount')::bigint<0 and paid+delta<=coalesce((origin.body->>'historicalAmount')::bigint,(origin.body->>'amount')::bigint))) then raise exception 'Valor incompatível com o saldo da origem';end if;
     if exists(select 1 from (
       select sum(sum(amt)) over(order by effective_day) balance from (
         select (body->>'date')::date as effective_day,(body->>'amount')::bigint amt from public.gl_record where workspace=w and collection='entries' and body->>'source'=src and body->>'origin'=k and id<>e.id
         union all select d,(b->>'amount')::bigint where b is not null
       ) cash group by effective_day
     ) history where balance<0) then raise exception 'Corrija primeiro o estorno que depende deste recebimento';end if;
     if delta<>0 then perform gl_private.write_record(w,src,k,origin.body||jsonb_build_object('paid',paid+delta));end if;
   elsif src is null or src not in ('aporte','retirada','prolabore') then raise exception 'Corrija pela origem da movimentação';end if;
 end if;
 rev=gl_private.write_record(w,e.collection,e.id,b);
 perform gl_private.write_record(w,'audit',op::text,jsonb_build_object('action',a,'entry',e.id,'origin',coalesce(k,e.id),'source',coalesce(src,e.collection),'before',previous,'after',b,'reason',left(cmd->>'reason',250),'member',auth.uid(),'at',clock_timestamp()));
 insert into public.gl_receipt values(w,op,cmd,rev);
 return rev;
end $$;
revoke all on function public.gl_correct_finance(uuid,uuid,jsonb),gl_private.cash_date(),gl_private.business_day(uuid) from public,anon,authenticated;
grant execute on function public.gl_correct_finance(uuid,uuid,jsonb) to authenticated;


create or replace function gl_private.loyalty_event() returns trigger language plpgsql set search_path='' as $$
declare
  cmd jsonb:=new.request; a text:=cmd->>'action'; k text:=cmd->>'target'; coll text; rowbody jsonb; rules jsonb; oldlot jsonb; lot_id text; customer text;
  earned bigint:=0; before_points bigint; eligible bigint; expiry date; active boolean; svc jsonb; participating numeric; subtotal numeric;
begin
  if a in ('booking','status','archive','amend','bookingDelete') then coll='bookings';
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

alter function public.gl_finance(uuid,uuid,jsonb) rename to finance_before_corrections;
alter function public.finance_before_corrections(uuid,uuid,jsonb) set schema gl_private;
revoke all on function gl_private.finance_before_corrections(uuid,uuid,jsonb) from public,anon,authenticated;
create function public.gl_finance(w uuid,op uuid,cmd jsonb) returns bigint language plpgsql security definer set search_path='' as $$
declare rev bigint; rc public.gl_receipt; k text:=cmd->>'target'; child uuid; material public.gl_record; pm bigint; localtime_now timestamp;
begin
 if not exists(select 1 from public.gl_membership where workspace=w and member=auth.uid() and role in ('owner','editor')) then raise exception 'Acesso negado' using errcode='42501';end if;
 perform 1 from public.gl_workspace where id=w for update;
 select * into rc from public.gl_receipt where workspace=w and operation=op;
 if found then
   if rc.request is distinct from cmd then raise exception 'Operação divergente';end if;
   return rc.revision;
 end if;
 if cmd->>'action' in ('payment','status','archive','amend') and not exists(select 1 from public.gl_record where workspace=w and collection=cmd->>'collection' and id=k and body is not null) then raise exception 'Registro excluído ou origem indisponível';end if;
 rev=gl_private.finance_before_corrections(w,op,cmd);
 if cmd->>'action'='booking' then
   if cmd->>'completed'='yes' then
     select now() at time zone coalesce((select body#>>'{hours,zone}' from public.gl_record where workspace=w and collection='register' and id='opening-hours'),'America/Sao_Paulo') into localtime_now;
     if nullif(cmd->>'start','') is null or (cmd->>'start')::timestamp>localtime_now then raise exception 'Escolha um atendimento já realizado';end if;
     select revision into strict rev from public.gl_record where workspace=w and collection='bookings' and id=k;
     child=gen_random_uuid();
     rev=gl_private.finance_before_corrections(w,child,jsonb_build_object('action','status','target',k,'collection','bookings','expected',rev,'status','Concluído','date',left(cmd->>'start',10)));
     if cmd ? 'contractId' then
       for material in select * from public.gl_record where workspace=w and collection='moves' and id like child::text||'-%' and body->>'origin'=k loop
         perform gl_private.write_record(w,'moves',material.id,material.body||jsonb_build_object('date',left(cmd->>'start',10)));
       end loop;
     end if;
     if not cmd ? 'contractId' and exists(select 1 from public.gl_record where workspace=w and collection='names' and id=cmd->>'service' and jsonb_array_length(body#>'{pricing,recipe}')>0) then
       rev=gl_private.finance_before_corrections(w,gen_random_uuid(),jsonb_build_object('action','consume','target',k,'expected',rev,'serviceRevision',(select revision from public.gl_record where workspace=w and collection='names' and id=cmd->>'service'),'date',left(cmd->>'start',10)));
     end if;
   end if;
   pm=coalesce((cmd->>'initialPaid')::bigint,0);
   if pm<0 then raise exception 'Valor recebido inválido';end if;
   if pm>0 then
     select revision into strict rev from public.gl_record where workspace=w and collection='bookings' and id=k;
     rev=gl_private.finance_before_corrections(w,gen_random_uuid(),jsonb_build_object('action','payment','target',k,'collection','bookings','amount',pm,'expected',rev,'date',coalesce((cmd->>'paymentDate')::date,gl_private.business_day(w))));
   end if;
   update public.gl_receipt set revision=rev where workspace=w and operation=op;
 end if;
 return rev;
end $$;
revoke all on function public.gl_finance(uuid,uuid,jsonb) from public,anon;
grant execute on function public.gl_finance(uuid,uuid,jsonb) to authenticated;
alter function public.gl_restore(uuid,bigint,jsonb) rename to restore_before_corrections;
alter function public.restore_before_corrections(uuid,bigint,jsonb) set schema gl_private;
revoke all on function gl_private.restore_before_corrections(uuid,bigint,jsonb) from public,anon,authenticated;
create function public.gl_restore(w uuid,expected bigint,snap jsonb) returns bigint language plpgsql security definer set search_path='' as $$
begin
 if not exists(select 1 from public.gl_membership where workspace=w and member=auth.uid() and role='owner') then raise exception 'Acesso negado' using errcode='42501';end if;
 perform 1 from public.gl_workspace where id=w for update;
 if exists(select 1 from public.gl_record a where a.workspace=w and a.collection='audit' and a.body->>'action' in ('entryEdit','entryDelete','expenseEdit','expenseDelete') and not exists
   (select 1 from jsonb_array_elements(snap->'records') s where s->>'collection'='audit' and s->>'id'=a.id and s->'body'=a.body))
 then raise exception 'Esta cópia é anterior a uma correção financeira. Selecione uma cópia mais recente';end if;
 return gl_private.restore_before_corrections(w,expected,snap);
end $$;
revoke all on function public.gl_restore(uuid,bigint,jsonb) from public,anon;
grant execute on function public.gl_restore(uuid,bigint,jsonb) to authenticated;
commit;
