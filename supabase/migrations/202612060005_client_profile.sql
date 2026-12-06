begin;
create or replace function public.gl_edit(p_workspace uuid,p_operation uuid,p_collection text,p_key text,p_expected bigint,p_body jsonb)
returns bigint language plpgsql security definer set search_path='' as $$
declare current_rev bigint; previous public.gl_record; receipt public.gl_receipt; cmd jsonb;
begin
 if not exists(select 1 from public.gl_membership where workspace=p_workspace and member=auth.uid() and role in ('owner','editor')) then
  raise exception 'Acesso negado' using errcode='42501'; end if;
 select revision into strict current_rev from public.gl_workspace where id=p_workspace for update;
 cmd=jsonb_build_array(p_collection,p_key,p_expected,p_body);
 select * into receipt from public.gl_receipt where workspace=p_workspace and operation=p_operation;
 if found then
  if receipt.request<>cmd then raise exception 'Operação divergente'; end if;
  return receipt.revision;
 end if;
 if p_collection not in ('identity','names') or p_collection is null or p_expected is null or p_key is null then raise exception 'Coleção inválida'; end if;
 if p_collection='identity' and (p_key<>p_workspace::text or p_body is null) then raise exception 'Identidade inválida'; end if;
 if p_collection='names' and p_key::uuid is null then raise exception 'UUID inválido'; end if;
 select * into previous from public.gl_record where workspace=p_workspace and collection=p_collection and id=p_key;
 if coalesce(previous.revision,0)<>p_expected or (previous.revision is not null and previous.body is null) then raise exception 'Conflito de revisão' using errcode='40001'; end if;
 if p_collection='names' and p_body is null and exists(select 1 from public.gl_record where workspace=p_workspace and collection='sales' and body ? 'contract' and body->>'status'='Ativo' and (body->>'client'=p_key or body->'contract'->'lines' @> jsonb_build_array(jsonb_build_object('item',p_key)))) then raise exception 'Encerre os contratos ativos antes de arquivar o cadastro';end if;
 if p_body is not null then
  if jsonb_typeof(p_body)<>'object' or jsonb_typeof(p_body->'name') is distinct from 'string'
   or length(trim(p_body->>'name')) not between 1 and 120 or octet_length(p_body::text)>420000 then raise exception 'Dados inválidos'; end if;
  if p_collection='names' and coalesce(p_body->>'kind','') not in ('client','service') then raise exception 'Cadastro inválido'; end if;
  if p_collection='names' then
   if p_body ?| array['birthday','preferences','contactAllowed','returnDate'] then
    if p_body->>'kind'<>'client' or length(coalesce(p_body->>'preferences',''))>250 or (p_body ? 'contactAllowed' and jsonb_typeof(p_body->'contactAllowed') is distinct from 'boolean') then raise exception 'Preferências inválidas';end if;
    if nullif(p_body->>'birthday','') is not null then
     if p_body->>'birthday' !~ '^([0-9]{4}-)?[0-9]{2}-[0-9]{2}$' then raise exception 'Aniversário inválido';end if;
     perform (case when length(p_body->>'birthday')=5 then '2000-' else '' end || (p_body->>'birthday'))::date;
    end if;
    perform nullif(p_body->>'returnDate','')::date;
   end if;
   if previous.body is not null and previous.body->>'kind'<>p_body->>'kind' then raise exception 'Tipo divergente';end if;
   if exists(select 1 from jsonb_each(p_body) p where
      (p.key in ('phone','email','category','origin','notes') and (jsonb_typeof(p.value)<>'string' or length(p.value#>>'{}')>250))
      or (p.key in ('price','cost','duration') and (jsonb_typeof(p.value)<>'number' or (p.value#>>'{}') !~ '^[0-9]{1,12}$'))
   ) then raise exception 'Dados complementares inválidos';end if;
   if coalesce((p_body->>'duration')::int,1) not between 1 and 1440 then raise exception 'Duração inválida';end if;
   p_body=(select jsonb_object_agg(key,value) from jsonb_each(p_body) where key in ('kind','name','phone','email','category','origin','notes','price','cost','duration','birthday','preferences','contactAllowed','returnDate'))||jsonb_build_object('name',trim(p_body->>'name'));
  else
   if p_body ? 'catalog' then
    if jsonb_typeof(p_body->'catalog') is distinct from 'object' or (p_body->'catalog')-array['services','items','expenses'] <> '{}'::jsonb then raise exception 'Catálogo inválido';end if;
    if exists(select 1 from jsonb_each(p_body->'catalog') c where jsonb_typeof(c.value) is distinct from 'array') then raise exception 'Categorias inválidas';end if;
    if exists(select 1 from jsonb_each(p_body->'catalog') c where jsonb_array_length(c.value)>100 or exists(select 1 from jsonb_array_elements(c.value) v where jsonb_typeof(v)<>'string' or length(trim(v#>>'{}')) not between 1 and 80)) then raise exception 'Categorias inválidas';end if;
   end if;
   if (p_body - array['name','owner','segment','contact','theme','accent','palette','logo','displayName','secondary','catalog']) <> '{}'::jsonb
    or exists(select 1 from jsonb_each(p_body) f where jsonb_typeof(f.value)<>'string' and (f.key<>'logo' or jsonb_typeof(f.value)<>'null') and f.key<>'catalog')
    or length(p_body->>'name')>100 or length(p_body->>'contact')>160 or length(p_body->>'segment')>100 or length(p_body->>'owner')>100
    or length(p_body->>'displayName')>100 or p_body->>'secondary' !~ '^#[0-9A-Fa-f]{6}$'
    or length(p_body->>'palette')>80 or p_body->>'theme' not in ('light','dark')
    or p_body->>'accent' !~ '^#[0-9A-Fa-f]{6}$' or (length(p_body->>'logo')>400000 or p_body->>'logo' !~ '^data:image/(png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$')
    then raise exception 'Identidade inválida';end if;
  end if;
  p_body=jsonb_strip_nulls(coalesce(previous.body,'{}') || p_body);
 end if;
 current_rev=current_rev+1;
 insert into public.gl_record values(p_workspace,p_collection,p_key,p_body,current_rev)
 on conflict(workspace,collection,id) do update set body=excluded.body,revision=excluded.revision;
 update public.gl_workspace set revision=current_rev,name=case when p_collection='identity' then trim(p_body->>'name') else name end where id=p_workspace;
 insert into public.gl_receipt values(p_workspace,p_operation,cmd,current_rev);
 return current_rev;
end $$;

commit;
