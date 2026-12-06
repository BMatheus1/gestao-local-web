begin;
-- A deleted booking still has a revision so offline devices can remove their copy.
-- Reject old financial commands, even if they reference the tombstone revision.
create function gl_private.keep_deleted_booking() returns trigger
language plpgsql set search_path='' as $$
begin
 raise exception 'Atendimento excluído';
end $$;
create trigger keep_deleted_booking before update on public.gl_record
-- Restoring a verified backup supplies a non-null body and remains available to the owner.
for each row when (old.collection='bookings' and old.body is null and new.body is null)
execute function gl_private.keep_deleted_booking();
revoke all on function gl_private.keep_deleted_booking() from public, anon, authenticated;

create function public.gl_booking_record(w uuid, op uuid, cmd jsonb) returns bigint
language plpgsql security definer set search_path='' as $$
declare
 booking public.gl_record;
 receipt public.gl_receipt;
 target text := cmd->>'target';
 action text := cmd->>'action';
 updated jsonb;
 result bigint;
begin
 if not exists(select 1 from public.gl_membership where workspace=w and member=auth.uid() and role in ('owner','editor')) then
  raise exception 'Acesso negado' using errcode='42501';
 end if;
 if op is null or action is null or action not in ('bookingEdit','bookingDelete') then raise exception 'Comando inválido'; end if;
 perform 1 from public.gl_workspace where id=w for update;
 select * into receipt from public.gl_receipt where workspace=w and operation=op;
 if found then
  if receipt.request is distinct from cmd then raise exception 'Operação divergente'; end if;
  return receipt.revision;
 end if;
 if exists(select 1 from public.gl_record where workspace=w and collection='audit' and id=op::text) then raise exception 'Operação já registrada'; end if;
 select * into strict booking from public.gl_record where workspace=w and collection='bookings' and id=target and body is not null;
 if booking.revision is distinct from (cmd->>'expected')::bigint then raise exception 'Conflito de revisão' using errcode='40001'; end if;
 if action='bookingDelete' then
  if coalesce(booking.body->>'status','') not in ('Agendado','Confirmado','Cancelado')
    or coalesce((booking.body->>'paid')::bigint,0)<>0 or booking.body ? 'materialCost'
    or exists(select 1 from public.gl_record where workspace=w and body->>'origin'=target and
      (collection='moves' or (collection='entries' and body->>'source'='bookings')))
  then raise exception 'Atendimento com histórico protegido'; end if;
 else
  if coalesce(booking.body->>'status','') not in ('Agendado','Confirmado','Em atendimento')
    or coalesce(length(trim(cmd->>'name')),0) not between 1 and 120 or length(coalesce(cmd->>'notes',''))>250 then
    raise exception 'Dados ou situação inválidos';
  end if;
  updated=booking.body||jsonb_build_object('name',trim(cmd->>'name'),'notes',trim(coalesce(cmd->>'notes','')));
 end if;
 result=gl_private.write_record(w,'bookings',target,updated);
 perform gl_private.write_record(w,'audit',op::text,jsonb_build_object('action',action,'member',auth.uid(),'origin',target,'date',current_date,'at',clock_timestamp()));
 insert into public.gl_receipt values(w,op,cmd,result);
 return result;
end $$;
revoke all on function public.gl_booking_record(uuid,uuid,jsonb) from public,anon;
grant execute on function public.gl_booking_record(uuid,uuid,jsonb) to authenticated;
commit;
