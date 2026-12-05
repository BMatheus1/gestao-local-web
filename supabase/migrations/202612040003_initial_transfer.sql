begin;
-- Bootstrap is owner-only, once, into an empty matching workspace. UUIDs remain authoritative.
create function public.gl_bootstrap(w uuid,op uuid,s jsonb) returns bigint
language plpgsql security definer set search_path='' as $$
declare r bigint; receipt public.gl_receipt; c text; row jsonb; k text; origin text; source text;
 collections text[]:=array['names','items','bookings','bills','sales','entries','moves','audit','register'];
begin
 if not exists(select 1 from public.gl_membership where workspace=w and member=auth.uid() and role='owner') then raise exception 'Somente o proprietário pode transferir' using errcode='42501';end if;
 select revision into strict r from public.gl_workspace where id=w for update;
 select * into receipt from public.gl_receipt where workspace=w and operation=op;
 if found then
  if receipt.request<>jsonb_build_object('bootstrap',encode(sha256(convert_to(s::text,'UTF8')),'hex')) then raise exception 'Operação divergente';end if;
  return receipt.revision;
 end if;
 if r<>0 then raise exception 'Destino já possui dados' using errcode='40001';end if;
 if (s->>'version') is distinct from '2' or (s->'identity'->>'id')::uuid is distinct from w
  or coalesce(length(trim(s->'identity'->>'name')),0) not between 1 and 100 or octet_length(s::text)>4194304 then raise exception 'Backup incompatível';end if;
 r=gl_private.write_record(w,'identity',w::text,s->'identity');
 foreach c in array collections loop
  if jsonb_typeof(s->'data'->c) is distinct from 'array' then raise exception 'Coleção ausente';end if;
  if exists(select 1 from jsonb_array_elements(s->'data'->c) t group by t->'id' having count(*)>1) then raise exception 'Identificador local duplicado';end if;
  for row in select value from jsonb_array_elements(s->'data'->c) loop
   if (row->>'workspace')::uuid is distinct from w then raise exception 'Estabelecimento divergente';end if;
   if row->>'id' is null then raise exception 'Identificador local ausente';end if;
   if c='names' and (coalesce(row->>'kind','') not in ('client','service') or coalesce(length(trim(row->>'name')),0) not between 1 and 120) then raise exception 'Cadastro inválido';end if;
   k=case when c in ('names','bookings','audit') then ((row->>'globalId')::uuid)::text else row->>'id' end;
   if k is null or exists(select 1 from public.gl_record where workspace=w and collection=c and id=k) then raise exception 'Chave ausente ou duplicada';end if;
   if c in ('sales','bills','entries','bookings') and jsonb_typeof(row->(case when c='bookings' then 'price' else 'amount' end)) is distinct from 'number' then raise exception 'Valor ausente';end if;
   if c='moves' and not exists(select 1 from public.gl_record where workspace=w and collection='items' and id=row->>'item') then raise exception 'Material ausente';end if;
   if c='sales' and (jsonb_typeof(row->'lines') is distinct from 'array' or exists(select 1 from jsonb_array_elements(row->'lines') l where not exists(select 1 from public.gl_record where workspace=w and collection='items' and id=l->>'item'))) then raise exception 'Itens da venda inválidos';end if;
   if c='bookings' then
    if not exists(select 1 from public.gl_record where workspace=w and collection='names' and body->>'kind'='client' and body->'id'=row->'client_id')
    or not exists(select 1 from public.gl_record where workspace=w and collection='names' and body->>'kind'='service' and body->'id'=row->'service_id') then raise exception 'Vínculo de atendimento inválido';end if;
    row=row||jsonb_build_object('client',(select id from public.gl_record where workspace=w and collection='names' and body->'id'=row->'client_id'),'service',(select id from public.gl_record where workspace=w and collection='names' and body->'id'=row->'service_id'));
    row=row||jsonb_build_object('amount',(row->>'price')::bigint,'paid',0,'name','Atendimento '||(row->>'id'));
   elsif c in ('sales','bills') then
    row=row||jsonb_build_object('paid',0,'name',coalesce(row->>'description','Venda'));
    if c='sales' then row=row||jsonb_build_object('historicalAmount',row->'amount','amount',case when coalesce((row->>'cancelled')::boolean,false) then 0 else (row->>'amount')::bigint-coalesce((row->>'allowance')::bigint,0) end);end if;
   elsif c='items' then
    if not (row ?& array['quantity','price','value']) or exists(select 1 from unnest(array['quantity','price','value']) f where jsonb_typeof(row->f) is distinct from 'number' or (row->>f)::numeric not between 0 and 9007199254740991) or least((row->>'quantity')::bigint,(row->>'price')::bigint,(row->>'value')::bigint)<0 then raise exception 'Estoque inválido';end if;
   elsif c='entries' then
    source=case row->>'source' when 'booking' then 'bookings' when 'sale' then 'sales' when 'expense' then 'bills' else row->>'source' end;
    if source in ('sales','bills','bookings') then
     select id into strict origin from public.gl_record where workspace=w and collection=source and body->'id'=row->'origin';
     update public.gl_record set body=jsonb_set(body,'{paid}',to_jsonb((body->>'paid')::bigint+(row->>'amount')::bigint)) where workspace=w and collection=source and id=origin;
     row=row||jsonb_build_object('localOrigin',row->'origin','origin',origin,'source',source);
    elsif source is null or source not in ('aporte','retirada','prolabore') then raise exception 'Origem inválida';end if;
   end if;
   r=gl_private.write_record(w,c,k,row);
  end loop;
 end loop;
 if exists(select 1 from public.gl_record where workspace=w and collection in ('bookings','sales','bills') and ((body->>'amount')::bigint<0 or (body->>'paid')::bigint<0)) then raise exception 'Saldo incompatível';end if;
 if exists(select 1 from public.gl_record b where b.workspace=w and b.collection='bills' and b.body->>'supplierId' is not null and not exists(select 1 from public.gl_record f where f.workspace=w and f.collection='register' and f.id=b.body->>'supplierId' and f.body->>'kind'='supplier')) then raise exception 'Fornecedor ausente';end if;
 if exists(select 1 from public.gl_record s where s.workspace=w and s.collection='sales' and s.body->'clientId' is not null and not exists(select 1 from public.gl_record n where n.workspace=w and n.collection='names' and n.body->>'kind'='client' and n.body->'id'=s.body->'clientId')) then raise exception 'Cliente da venda ausente';end if;
 update public.gl_workspace set name=s->'identity'->>'name' where id=w;
 insert into public.gl_receipt values(w,op,jsonb_build_object('bootstrap',encode(sha256(convert_to(s::text,'UTF8')),'hex')),r);
 return r;
end $$;
revoke all on function public.gl_bootstrap(uuid,uuid,jsonb) from public,anon;
grant execute on function public.gl_bootstrap(uuid,uuid,jsonb) to authenticated;
commit;
