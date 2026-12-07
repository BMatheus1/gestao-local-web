begin;

-- Existing RPCs also receive operations from devices with older app versions.
create function gl_private.check_active_stock() returns trigger
language plpgsql set search_path='' as $$
begin
  if new.request->>'action' in ('buy','sell','cart','consume','status') and exists (
    select 1 from public.gl_record m
    join public.gl_record i on i.workspace=m.workspace and i.collection='items' and i.id=m.body->>'item'
    where m.workspace=new.workspace and m.collection='moves'
      and (m.id=new.operation::text or left(m.id,37) in (new.operation::text||'-',new.operation::text||':'))
      and (i.body->>'state'='archived' or (new.request->>'action' in ('sell','cart') and
        (i.body->>'use' in ('Consumo interno','Equipamento') or (i.body->>'stockManaged'='true' and
          coalesce(i.body->>'use','') not in ('Revenda','Uso misto')))))
  ) then raise exception 'Este produto está indisponível para a operação.'; end if;
  return new;
end $$;
-- Package sessions finish consuming materials after their initial receipt; the final revision also validates the moves.
create trigger gl_check_active_stock before insert or update of revision on public.gl_receipt
for each row execute function gl_private.check_active_stock();

create function public.gl_stock(w uuid, op uuid, cmd jsonb) returns bigint
language plpgsql security definer set search_path='' as $$
declare
  a text:=cmd->>'action'; k text:=cmd->>'target';
  stock public.gl_record; rec public.gl_receipt; bill public.gl_record; next_body jsonb;
  item_use text:=cmd->>'use'; unit_name text:=trim(cmd->>'unit'); item_name text:=trim(cmd->>'name');
  qty bigint:=coalesce((cmd->>'quantity')::bigint,0); total bigint:=coalesce((cmd->>'cost')::bigint,0);
  paid bigint:=coalesce((cmd->>'paid')::bigint,0); minimum_qty bigint:=coalesce((cmd->>'minimum')::bigint,0);
  price bigint:=coalesce((cmd->>'price')::bigint,0); purchase boolean:=coalesce((cmd->>'expense')::boolean,false);
  d date:=coalesce((cmd->>'date')::date,gl_private.business_day(w)); due_day date:=coalesce((cmd->>'due')::date,d);
  payment_day date:=(cmd->>'paymentDate')::date; supplier text:=trim(coalesce(cmd->>'supplier',''));
  reason text:=trim(coalesce(cmd->>'reason','')); child uuid; on_hand bigint; valuation bigint; rev bigint;
begin
  if not exists(select 1 from public.gl_membership where workspace=w and member=auth.uid() and role in ('owner','editor'))
  then raise exception 'Acesso negado' using errcode='42501'; end if;
  perform 1 from public.gl_workspace where id=w for update;
  select * into rec from public.gl_receipt where workspace=w and operation=op;
  if found then
    if rec.request is distinct from cmd then raise exception 'Operação divergente'; end if;
    return rec.revision;
  end if;
  if op is null or coalesce(length(k),0) not between 1 and 128 or coalesce(a,'') not in
     ('stockCreate','stockRestock','stockEdit','stockWithdraw','stockDelete')
     or not isfinite(d) or d>gl_private.business_day(w) then raise exception 'Operação de estoque inválida'; end if;
  if exists(select 1 from public.gl_record where workspace=w and id=op::text and collection in ('moves','audit','entries'))
  then raise exception 'Identificador já utilizado'; end if;

  select * into stock from public.gl_record where workspace=w and collection='items' and id=k;
  if a='stockCreate' then
    perform k::uuid;
    if stock.id is not null then raise exception 'Produto já cadastrado'; end if;
    next_body=jsonb_build_object('date',d,'quantity',0,'value',0);
  else
    if stock.body is null or stock.body->>'state'='archived' then raise exception 'Produto indisponível'; end if;
    if stock.revision is distinct from (cmd->>'expected')::bigint then raise exception 'O estoque mudou. Revise os dados.' using errcode='40001'; end if;
    next_body=stock.body;
  end if;
  if a in ('stockCreate','stockEdit') then
    if coalesce(length(item_name),0) not between 1 and 120 or coalesce(length(unit_name),0) not between 1 and 16
       or length(coalesce(cmd->>'category',''))>80 or length(coalesce(cmd->>'brand',''))>100 or length(coalesce(cmd->>'notes',''))>1000
       or minimum_qty not between 0 and 1000000000 or price not between 0 and 1000000000000
       or (coalesce(item_use,'') not in ('Revenda','Consumo interno','Uso misto','Equipamento') and
           not (a='stockEdit' and nullif(stock.body->>'use','') is null and coalesce(item_use,'')=''))
       or (coalesce((cmd->>'disposable')::boolean,false) and item_use<>'Consumo interno')
    then raise exception 'Revise a identificação do produto'; end if;
    if a='stockEdit' and unit_name<>coalesce(stock.body->>'unit','un') and
      (coalesce((stock.body->>'quantity')::bigint,0)<>0 or exists(
        select 1 from public.gl_record where workspace=w and
        ((collection='moves' and body->>'item'=k) or (collection='names' and body#>'{pricing,recipe}' @> jsonb_build_array(jsonb_build_object('item',k))))))
    then raise exception 'A unidade está vinculada ao estoque ou a uma ficha técnica'; end if;
    if a='stockEdit' and item_use in ('Equipamento','Revenda') and exists (
      select 1 from public.gl_record where workspace=w and collection='names' and body->>'kind'='service' and body->>'state' is distinct from 'archived'
      and body#>'{pricing,recipe}' @> jsonb_build_array(jsonb_build_object('item',k)))
    then raise exception 'Retire o material das fichas técnicas antes de alterar sua finalidade'; end if;
    next_body=next_body||jsonb_build_object('name',item_name,'category',trim(coalesce(cmd->>'category','')),
      'unit',unit_name,'use',item_use,'brand',trim(coalesce(cmd->>'brand','')),'minimum',minimum_qty,
      'price',price,'disposable',coalesce((cmd->>'disposable')::boolean,false),'notes',trim(coalesce(cmd->>'notes','')));
    if a='stockCreate' then next_body=next_body||jsonb_build_object('stockManaged',true); end if;
    if coalesce(item_use,'')='' then next_body=next_body-'use'; end if;
    perform gl_private.write_record(w,'items',k,next_body);
  end if;
  if a in ('stockCreate','stockRestock','stockWithdraw') then
    if qty not between 0 and 1000000000 or total not between 0 and 1000000000000
       or (qty=0 and (a<>'stockCreate' or total<>0 or purchase)) then raise exception 'Revise a quantidade e o custo'; end if;
    on_hand=coalesce((next_body->>'quantity')::bigint,0);
    valuation=coalesce((next_body->>'value')::bigint,0);
    if purchase then
      if a='stockWithdraw' or total<=0 or paid not between 0 and total or not isfinite(due_day) or length(supplier)>160 or
         (paid>0 and (payment_day is null or not isfinite(payment_day) or payment_day>gl_private.business_day(w)
         or coalesce(length(trim(cmd->>'method')),0) not between 1 and 80)) then raise exception 'Revise os dados da compra e do pagamento'; end if;
      if cmd ? 'supplierId' then
        select coalesce(body->>'name',body->>'description') into supplier from public.gl_record
          where workspace=w and collection='register' and id=cmd->>'supplierId' and body->>'kind'='supplier' and body->>'state' is distinct from 'archived';
        if not found then raise exception 'Fornecedor indisponível'; end if;
      end if;
      child=gen_random_uuid();
      perform public.gl_finance(w,child,jsonb_strip_nulls(jsonb_build_object('action','buy','target',k,'quantity',qty,
        'amount',total,'paid',paid,'date',d,'due',due_day,'paymentDate',payment_day,'method',cmd->>'method')));
      select * into strict bill from public.gl_record where workspace=w and collection='bills' and id=child::text;
      perform gl_private.write_record(w,'bills',bill.id,bill.body||jsonb_strip_nulls(jsonb_build_object('supplierId',cmd->>'supplierId','supplierName',supplier,'category','Compra de estoque','stockPurchase',true)));
    elsif paid<>0 then raise exception 'Selecione o registro da despesa para informar um pagamento';
    elsif qty>0 then
      if a='stockWithdraw' then
        if qty>on_hand or length(reason) not between 1 and 250 then raise exception 'Informe o motivo e confira a quantidade disponível'; end if;
        total=round(valuation::numeric*qty/on_hand);
        qty=-qty;
      end if;
      valuation=valuation+case when qty<0 then -total else total end;
      if on_hand+qty>9007199254740991 or valuation>9007199254740991 then raise exception 'Valor fora dos limites'; end if;
      perform gl_private.write_record(w,'items',k,next_body||jsonb_build_object('quantity',on_hand+qty,'value',valuation));
      perform gl_private.write_record(w,'moves',op::text,jsonb_build_object('item',k,'quantity',qty,'cost',total,
        'date',d,'source',a,'reason',reason));
    end if;
  elsif a='stockDelete' then
    if exists(select 1 from public.gl_record where workspace=w and collection='names' and body->>'kind'='service'
      and body->>'state' is distinct from 'archived' and body#>'{pricing,recipe}' @> jsonb_build_array(jsonb_build_object('item',k)))
    then raise exception 'Substitua ou remova o material nas fichas técnicas ativas antes de excluir o cadastro'; end if;
    perform gl_private.write_record(w,'items',k,next_body||jsonb_build_object('state','archived'));
  end if;
  rev=gl_private.write_record(w,'audit',op::text,jsonb_build_object('action',a,'origin',k,'date',d,'at',clock_timestamp(),'member',auth.uid()));
  insert into public.gl_receipt values(w,op,cmd,rev);
  return rev;
end $$;
revoke all on function gl_private.check_active_stock(),public.gl_stock(uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.gl_stock(uuid,uuid,jsonb) to authenticated;
commit;
