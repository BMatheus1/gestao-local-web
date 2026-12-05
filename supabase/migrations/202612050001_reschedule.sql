begin;
create function public.gl_reschedule(w uuid, op uuid, cmd jsonb)
returns bigint language plpgsql security definer set search_path='' as $$
declare
 booking public.gl_record;
 receipt public.gl_receipt;
 booking_id text:=cmd->>'target';
 local_start text:=cmd->>'start';
 duration_minutes integer;
 begins timestamp;
 finishes timestamp;
 final_revision bigint;
begin
 if not exists(select 1 from public.gl_membership where workspace=w and member=auth.uid() and role in ('owner','editor')) then
  raise exception 'Acesso negado' using errcode='42501';
 end if;
 if op is null or booking_id is null or cmd->>'action' is distinct from 'reschedule' then raise exception 'Comando incompleto';end if;
 perform 1 from public.gl_workspace where id=w for update;
 select * into receipt from public.gl_receipt where workspace=w and operation=op;
 if found then
  if receipt.request is distinct from cmd then raise exception 'Operação divergente';end if;
  return receipt.revision;
 end if;
 if exists(select 1 from public.gl_record where workspace=w and collection='audit' and id=op::text) then raise exception 'Identificador já utilizado';end if;
 select * into strict booking from public.gl_record where workspace=w and collection='bookings' and id=booking_id and body is not null;
 if booking.revision is distinct from (cmd->>'expected')::bigint then raise exception 'Conflito de revisão' using errcode='40001';end if;
 if coalesce(booking.body->>'status','') not in ('Agendado','Confirmado') then raise exception 'Só é possível remarcar atendimentos ativos';end if;
 if local_start is null or local_start !~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$' then raise exception 'Data inválida';end if;
 begins=local_start::timestamp;
 duration_minutes=(cmd->>'duration')::integer;
 if duration_minutes is null or duration_minutes not between 1 and 1440 then raise exception 'Duração inválida';end if;
 finishes=begins+make_interval(mins=>duration_minutes);
 if exists(
  select 1 from public.gl_record where workspace=w and collection='register' and body->>'kind'='blockedDay'
   and body->>'state'='active' and (body->>'date')::date between begins::date and (finishes-interval '1 second')::date
 ) then raise exception 'Dia bloqueado';end if;
 if exists(
  select 1 from public.gl_record where workspace=w and collection='bookings' and id<>booking_id
   and body->>'status' in ('Agendado','Confirmado','Em atendimento') and body->>'start' is not null
   and tsrange((body->>'start')::timestamp,(body->>'start')::timestamp+make_interval(mins=>(body->>'duration')::int),'[)') && tsrange(begins,finishes,'[)')
 ) then raise exception 'Horário ocupado';end if;
 perform gl_private.write_record(w,'bookings',booking_id,booking.body||jsonb_build_object('start',local_start,'duration',duration_minutes));
 final_revision=gl_private.write_record(w,'audit',op::text,jsonb_build_object('action','reschedule','member',auth.uid(),'origin',booking_id,'date',current_date,'at',clock_timestamp()));
 insert into public.gl_receipt values(w,op,cmd,final_revision);
 return final_revision;
end $$;
revoke all on function public.gl_reschedule(uuid,uuid,jsonb) from public,anon;
grant execute on function public.gl_reschedule(uuid,uuid,jsonb) to authenticated;
commit;
