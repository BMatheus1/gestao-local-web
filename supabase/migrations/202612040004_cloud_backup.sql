begin;
create table gl_private.backup_marker(workspace uuid not null references public.gl_workspace(id), digest bytea not null, primary key(workspace,digest));
alter table gl_private.backup_marker enable row level security;
create function public.gl_backup(w uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare snap jsonb; ws public.gl_workspace;
begin
 if not exists(select 1 from public.gl_membership where workspace=w and member=auth.uid() and role='owner') then raise exception 'Acesso negado' using errcode='42501';end if;
 select * into strict ws from public.gl_workspace where id=w for update;
 select jsonb_build_object('format','cloud1','workspace',w,'name',ws.name,'revision',ws.revision,'records',coalesce(jsonb_agg(jsonb_build_object('collection',collection,'id',id,'body',body) order by collection,id),'[]'::jsonb)) into snap from public.gl_record where workspace=w and body is not null;
 if octet_length(snap::text)>4194304 then raise exception 'Cópia excede 4 MB';end if;
 insert into gl_private.backup_marker values(w,sha256(convert_to(snap::text,'UTF8'))) on conflict do nothing;
 return snap;
end $$;
create function public.gl_restore(w uuid,expected bigint,snap jsonb) returns bigint language plpgsql security definer set search_path='' as $$
declare r bigint; row record;
begin
 if not exists(select 1 from public.gl_membership where workspace=w and member=auth.uid() and role='owner') then raise exception 'Acesso negado' using errcode='42501';end if;
 select revision into strict r from public.gl_workspace where id=w for update;
 if r is distinct from expected then raise exception 'Conflito de revisão' using errcode='40001';end if;
 if not exists(select 1 from gl_private.backup_marker where workspace=w and digest=sha256(convert_to(snap::text,'UTF8'))) then raise exception 'Cópia desconhecida ou alterada';end if;
 for row in
 with saved as(select * from jsonb_to_recordset(snap->'records') as x(collection text,id text,body jsonb)),
 current_rows as(select collection,id,body from public.gl_record where workspace=w)
 select coalesce(s.collection,c.collection) collection,coalesce(s.id,c.id) id,s.body
 from saved s full join current_rows c using(collection,id) where s.body is distinct from c.body
 loop
 r=gl_private.write_record(w,row.collection,row.id,row.body);
 end loop;
 update public.gl_workspace set name=snap->>'name' where id=w;
 return r;
end $$;
revoke all on function public.gl_backup(uuid),public.gl_restore(uuid,bigint,jsonb) from public,anon;
grant execute on function public.gl_backup(uuid),public.gl_restore(uuid,bigint,jsonb) to authenticated;
commit;
