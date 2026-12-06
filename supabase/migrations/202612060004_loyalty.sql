begin;
create function gl_private.loyalty_balance(w uuid, customer text) returns bigint language sql stable set search_path='' as $$
 select greatest(0,coalesce(sum(case when body->>'expires' is null or (body->>'expires')::date>=current_date then (body->>'points')::bigint-coalesce((body->>'spent')::bigint,0) else least(0,(body->>'points')::bigint-coalesce((body->>'spent')::bigint,0)) end),0))::bigint
 from public.gl_record where workspace=w and collection='register' and body->>'kind'='pointLot' and body->>'client'=customer;
$$;
create function gl_private.loyalty_event() returns trigger language plpgsql set search_path='' as $$
declare
  cmd jsonb:=new.request; a text:=cmd->>'action'; k text:=cmd->>'target'; coll text; rowbody jsonb; rules jsonb; oldlot jsonb; lot_id text; customer text;
  earned bigint:=0; before_points bigint; eligible bigint; expiry date; active boolean; svc jsonb; participating numeric; subtotal numeric;
begin
  if a in ('booking','status','archive','amend','bookingDelete') then coll='bookings';
  elsif a in ('contract','contractCancel','cart','return','saleCancel','saleCredit') then coll='sales'; if a='cart' then k=new.operation::text;end if;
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
create trigger loyalty_operation after insert on public.gl_receipt for each row execute function gl_private.loyalty_event();

create function public.gl_loyalty(w uuid,op uuid,cmd jsonb) returns bigint language plpgsql security definer set search_path='' as $$
declare a text:=cmd->>'action'; customer text:=cmd->>'target'; receipt public.gl_receipt; rules public.gl_record; data jsonb; rev bigint; n bigint; remaining bigint; take bigint; lot public.gl_record; used bigint; line jsonb;
begin
  if not exists(select 1 from public.gl_membership where workspace=w and member=auth.uid() and role in ('owner','editor') and (a='redeem' or role='owner')) then raise exception 'Acesso negado' using errcode='42501';end if;
  perform 1 from public.gl_workspace where id=w for update;
  select * into receipt from public.gl_receipt where workspace=w and operation=op;
  if found then
    if receipt.request is distinct from cmd then raise exception 'Operação divergente';end if;
    return receipt.revision;
  end if;
  if op is null or exists(select 1 from public.gl_record where workspace=w and collection='audit' and id=op::text) then raise exception 'Operação inválida';end if;
  if not exists(select 1 from public.gl_record where workspace=w and id='features' and collection='register' and body->>'loyalty'='true') then raise exception 'Programa desativado';end if;
  select * into rules from public.gl_record where workspace=w and collection='register' and id='loyalty-rules';
  if a='loyaltyRules' then
    if coalesce(rules.revision,0) is distinct from (cmd->>'expected')::bigint then raise exception 'Conflito de revisão' using errcode='40001';end if;
    if coalesce(length(trim(cmd->>'name')),0) not between 1 and 120 or coalesce(length(trim(cmd->>'reward')),0) not between 1 and 200 or coalesce(cmd->>'model','') not in ('visits','service','spend')
       or coalesce((cmd->>'threshold')::bigint,0) not between 1 and 1000000 or coalesce((cmd->>'unit')::bigint,0) not between 1 and 100000000 or coalesce((cmd->>'minimum')::bigint,-1) not between 0 and 100000000 or coalesce((cmd->>'days')::int,-1) not between 0 and 3650
       or coalesce((cmd->>'useLimit')::int,-1) not between 0 and 10000 or coalesce(cmd->>'rewardType','') not in ('percent','fixed','service','custom') or jsonb_typeof(cmd->'services') is distinct from 'array' then raise exception 'Revise as regras do programa';end if;
    if jsonb_array_length(cmd->'services')>250 then raise exception 'Muitos serviços';end if;
    if exists(select 1 from jsonb_array_elements(cmd->'services') l group by l->>'item' having count(*)>1) then raise exception 'Serviço repetido';end if;
    for line in select value from jsonb_array_elements(cmd->'services') loop
      if coalesce((line->>'quantity')::int,0) not between 1 and 10000 or not exists(select 1 from public.gl_record where workspace=w and collection='names' and id=line->>'item' and body->>'kind'='service') then raise exception 'Serviço inválido';end if;
    end loop;
    if jsonb_typeof(coalesce((cmd->>'products')::jsonb,'[]'))<>'array' or jsonb_array_length(coalesce((cmd->>'products')::jsonb,'[]'))>250 then raise exception 'Lista de produtos inválida';end if;
    if exists(select 1 from jsonb_array_elements_text(coalesce((cmd->>'products')::jsonb,'[]')) p where not exists(select 1 from public.gl_record where workspace=w and collection='items' and id=p and body is not null)) then raise exception 'Produto indisponível';end if;
    data=jsonb_build_object('products',coalesce((cmd->>'products')::jsonb,'[]'),'kind','loyaltyRules','name',cmd->>'name','reward',cmd->>'reward','rewardType',cmd->>'rewardType','threshold',(cmd->>'threshold')::int,'unit',(cmd->>'unit')::bigint,'minimum',(cmd->>'minimum')::bigint,'days',(cmd->>'days')::int,'model',cmd->>'model','packages',coalesce((cmd->>'packages')::boolean,false),'discounts',coalesce((cmd->>'discounts')::boolean,false),'services',cmd->'services','useLimit',(cmd->>'useLimit')::int);
    rev=gl_private.write_record(w,'register','loyalty-rules',data);
  elsif a in ('redeem','pointsAdjust') then
    if not exists(select 1 from public.gl_record where workspace=w and collection='names' and id=customer and body->>'kind'='client') or rules.body is null then raise exception 'Programa ou cliente indisponível';end if;
    if a='redeem' then
      if rules.revision is distinct from (cmd->>'expected')::bigint then raise exception 'Recompensa alterada' using errcode='40001';end if;
      n=-(rules.body->>'threshold')::bigint;
      select count(*) into used from public.gl_record where workspace=w and collection='register' and body->>'kind'='pointEvent' and body->>'client'=customer and body->>'action'='redeem';
      if (rules.body->>'useLimit')::int>0 and used>=(rules.body->>'useLimit')::int then raise exception 'Limite de resgates atingido';end if;
    else
      n=(cmd->>'points')::bigint;
      if n is null or n=0 or abs(n)>100000 or coalesce(length(trim(cmd->>'reason')),0) not between 1 and 250 then raise exception 'Informe pontos e motivo';end if;
    end if;
    if n<0 then
      if gl_private.loyalty_balance(w,customer)<-n then raise exception 'Pontos insuficientes';end if;
      remaining=-n;
      for lot in select * from public.gl_record where workspace=w and collection='register' and body->>'kind'='pointLot' and body->>'client'=customer and (body->>'expires' is null or (body->>'expires')::date>=current_date) order by body->>'expires' nulls last,id loop
        take=least(remaining,(lot.body->>'points')::bigint-coalesce((lot.body->>'spent')::bigint,0));
        if take>0 then
          perform gl_private.write_record(w,'register',lot.id,lot.body||jsonb_build_object('spent',coalesce((lot.body->>'spent')::bigint,0)+take));
          remaining=remaining-take;
        end if;
        exit when remaining=0;
      end loop;
    else
      perform gl_private.write_record(w,'register','points:adjust:'||op,jsonb_build_object('kind','pointLot','client',customer,'points',n,'spent',0));
    end if;
    rev=gl_private.write_record(w,'register','ledger:'||op,jsonb_build_object('kind','pointEvent','action',a,'client',customer,'points',n,'name',case when a='redeem' then rules.body->>'reward' else cmd->>'reason' end,'date',current_date));
  else raise exception 'Ação inválida';end if;
  perform gl_private.write_record(w,'audit',op::text,jsonb_build_object('action',a,'origin',customer,'member',auth.uid(),'date',current_date,'at',clock_timestamp()));
  insert into public.gl_receipt values(w,op,cmd,rev);
  return rev;
end $$;
revoke all on function gl_private.loyalty_balance(uuid,text),gl_private.loyalty_event(),public.gl_loyalty(uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.gl_loyalty(uuid,uuid,jsonb) to authenticated;
commit;
