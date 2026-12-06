begin;
-- Both operations share the existing workspace lock and durable operation receipt.
create function public.gl_purchase_return(w uuid, op uuid, cmd jsonb) returns bigint
language plpgsql security definer set search_path='' as $$
declare
  bill public.gl_record; stock public.gl_record; purchase public.gl_record; receipt public.gl_receipt;
  qty bigint; returned bigint; ordered bigint; onhand bigint; valuation bigint; removed bigint;
  credit bigint; original bigint; remaining bigint; rev bigint; reason text := trim(cmd->>'reason');
  event_date date := coalesce((cmd->>'date')::date,current_date);
begin
  if not exists(select 1 from public.gl_membership where workspace=w and member=auth.uid() and role in ('owner','editor')) then raise exception 'Acesso negado' using errcode='42501'; end if;
  perform 1 from public.gl_workspace where id=w for update;
  select * into receipt from public.gl_receipt where workspace=w and operation=op;
  if found then
    if receipt.request is distinct from cmd then raise exception 'Operação divergente'; end if;
    return receipt.revision;
  end if;
  if op is null or cmd->>'action' is distinct from 'purchaseReturn' or coalesce(length(reason),0) not between 1 and 250 then raise exception 'Informe o motivo da devolução'; end if;
  if exists(select 1 from public.gl_record where workspace=w and collection in ('audit','moves') and id=op::text) then raise exception 'Identificador já utilizado'; end if;
  select * into strict bill from public.gl_record where workspace=w and collection='bills' and id=cmd->>'target' and body ? 'item';
  if bill.revision is distinct from (cmd->>'expected')::bigint then raise exception 'Conflito de revisão' using errcode='40001'; end if;
  select * into strict purchase from public.gl_record where workspace=w and collection='moves' and id=bill.id and body->>'item'=bill.body->>'item';
  select * into strict stock from public.gl_record where workspace=w and collection='items' and id=bill.body->>'item' and body is not null;
  ordered=(purchase.body->>'quantity')::bigint;
  original=(purchase.body->>'cost')::bigint;
  returned=coalesce((bill.body->>'returned')::bigint,0);
  qty=(cmd->>'quantity')::bigint;
  onhand=(stock.body->>'quantity')::bigint;
  valuation=(stock.body->>'value')::bigint;
  if qty is null or qty<=0 or qty>ordered-returned or qty>onhand or ordered<=0 or original<=0 then raise exception 'Quantidade superior ao saldo da compra ou do estoque'; end if;
  credit=round(original::numeric*(qty+returned)/ordered)-round(original::numeric*returned/ordered);
  -- The durable receipt bounds the original revision even after a restore.
  -- Later outbound movements may have consumed the weighted cost of this purchase.
  if exists(select 1 from public.gl_receipt rec where rec.workspace=w and rec.operation::text=bill.id and rec.request->>'action'='buy' and purchase.revision<=rec.revision)
     and not exists(select 1 from public.gl_record m where m.workspace=w and m.collection='moves' and m.body->>'item'=stock.id and m.revision>purchase.revision and m.body->>'origin' is distinct from bill.id) then
    removed=credit;
  else
    removed=round(valuation::numeric*qty/onhand);
  end if;
  if removed>valuation or (qty=onhand and removed<>valuation) then raise exception 'Avaliação do estoque incompatível'; end if;
  remaining=(bill.body->>'amount')::bigint-credit;
  if remaining<0 then raise exception 'Crédito superior à compra'; end if;
  perform gl_private.write_record(w,'items',stock.id,stock.body||jsonb_build_object('quantity',onhand-qty,'value',valuation-removed));
  perform gl_private.write_record(w,'moves',op::text,jsonb_build_object('item',stock.id,'origin',bill.id,'quantity',-qty,'cost',removed,'date',event_date,'supplierCredit',credit,'purchaseVariance',removed-credit));
  rev=gl_private.write_record(w,'bills',bill.id,bill.body||jsonb_build_object('returned',returned+qty,'amount',remaining,'historicalAmount',original,'status',case when returned+qty=ordered then 'Cancelado' else 'Aberto' end));
  perform gl_private.write_record(w,'audit',op::text,jsonb_build_object('action','purchaseReturn','origin',bill.id,'member',auth.uid(),'reason',reason,'date',event_date,'at',clock_timestamp()));
  insert into public.gl_receipt values(w,op,cmd,rev);
  return rev;
end $$;
revoke all on function public.gl_purchase_return(uuid,uuid,jsonb) from public,anon;
grant execute on function public.gl_purchase_return(uuid,uuid,jsonb) to authenticated;
commit;
