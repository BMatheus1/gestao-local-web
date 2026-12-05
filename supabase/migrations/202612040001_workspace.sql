begin;
create table public.gl_workspace(
 id uuid primary key, name text not null check(length(trim(name)) between 1 and 100),
 revision bigint not null default 0 check(revision>=0)
);
create table public.gl_membership(
 workspace uuid not null references public.gl_workspace(id), member uuid not null references auth.users(id),
 role text not null check(role in ('owner','editor','reader')), primary key(workspace,member)
);
create index gl_member_workspaces on public.gl_membership(member,workspace);
create table public.gl_record(
 workspace uuid not null references public.gl_workspace(id), collection text not null check(collection in
 ('identity','names','bookings','entries','bills','audit','items','moves','sales','register')),
 id text not null check(length(id) between 1 and 128), body jsonb,
 revision bigint not null check(revision>0), primary key(workspace,collection,id)
);
create index gl_changes on public.gl_record(workspace,revision);
create table public.gl_receipt(
 workspace uuid not null references public.gl_workspace(id), operation uuid not null,
 request jsonb not null, revision bigint not null, primary key(workspace,operation)
);
alter table public.gl_workspace enable row level security;
alter table public.gl_membership enable row level security;
alter table public.gl_record enable row level security;
alter table public.gl_receipt enable row level security;
revoke all on public.gl_workspace,public.gl_membership,public.gl_record,public.gl_receipt from public,anon,authenticated;
grant select on public.gl_workspace,public.gl_membership,public.gl_record to authenticated;
create policy membership_self on public.gl_membership for select to authenticated using(member=(select auth.uid()));
create policy workspace_member on public.gl_workspace for select to authenticated using(exists(
 select 1 from public.gl_membership m where m.workspace=id and m.member=(select auth.uid())));
create policy record_member on public.gl_record for select to authenticated using(exists(
 select 1 from public.gl_membership m where m.workspace=gl_record.workspace and m.member=(select auth.uid())));
-- Atomic compare-and-swap for editable directory records. Financial writes require their own commands.
create function public.gl_edit(p_workspace uuid,p_operation uuid,p_collection text,p_key text,p_expected bigint,p_body jsonb)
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
 if p_body is not null then
  if jsonb_typeof(p_body)<>'object' or jsonb_typeof(p_body->'name') is distinct from 'string'
   or length(trim(p_body->>'name')) not between 1 and 120 or octet_length(p_body::text)>420000 then raise exception 'Dados inválidos'; end if;
  if p_collection='names' and coalesce(p_body->>'kind','') not in ('client','service') then raise exception 'Cadastro inválido'; end if;
  if p_collection='names' then
   if previous.body is not null and previous.body->>'kind'<>p_body->>'kind' then raise exception 'Tipo divergente';end if;
   p_body=jsonb_build_object('kind',p_body->'kind','name',trim(p_body->>'name'));
  else
   if (p_body - array['name','owner','segment','contact','theme','accent','palette','logo']) <> '{}'::jsonb
    or exists(select 1 from jsonb_each(p_body) f where jsonb_typeof(f.value)<>'string' and (f.key<>'logo' or jsonb_typeof(f.value)<>'null'))
    or length(p_body->>'name')>100 or length(p_body->>'contact')>160 or length(p_body->>'segment')>100 or length(p_body->>'owner')>100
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
revoke all on function public.gl_edit(uuid,uuid,text,text,bigint,jsonb) from public,anon;
grant execute on function public.gl_edit(uuid,uuid,text,text,bigint,jsonb) to authenticated;
do $$begin
 if exists(select 1 from pg_publication where pubname='supabase_realtime') then
  alter publication supabase_realtime add table public.gl_workspace;
 end if;
end$$;
commit;
