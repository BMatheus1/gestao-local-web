begin;
-- Existing financial and scheduling operations retain their workspace lock, receipt and audit.
alter function public.gl_finance(uuid,uuid,jsonb) set schema gl_private;
alter function public.gl_reschedule(uuid,uuid,jsonb) set schema gl_private;
revoke all on function gl_private.gl_finance(uuid,uuid,jsonb),gl_private.gl_reschedule(uuid,uuid,jsonb) from public,anon,authenticated;

create function gl_private.check_hours(h jsonb) returns void language plpgsql set search_path='' as $$
declare group_value jsonb; part jsonb; ex jsonb; last_end text; last_date date;
begin
 if jsonb_typeof(h) is distinct from 'object' or jsonb_typeof(h->'week') is distinct from 'array'
 or jsonb_typeof(h->'exceptions') is distinct from 'array' or jsonb_array_length(h->'week')<>7
 or not exists(select 1 from pg_timezone_names where name=h->>'zone')
 or coalesce(h->>'gap','') !~ '^[0-9]{1,3}$' or (h->>'gap')::int>240 then raise exception 'Configuração de horários inválida'; end if;
 for ex in select value from jsonb_array_elements(h->'exceptions') order by value->>'from' loop
   if coalesce(length(trim(ex->>'label')),0) not between 1 and 100
    or coalesce(ex->>'from','') !~ '^\d{4}-\d{2}-\d{2}$' or coalesce(ex->>'to','') !~ '^\d{4}-\d{2}-\d{2}$'
    or (ex->>'to')::date < (ex->>'from')::date or (ex->>'from')::date<=last_date then raise exception 'Datas excepcionais inválidas'; end if;
   last_date=(ex->>'to')::date;
 end loop;
 for group_value in select value from jsonb_array_elements(h->'week') union all select value->'periods' from jsonb_array_elements(h->'exceptions') loop
   if jsonb_typeof(group_value) is distinct from 'array' then raise exception 'Faixas inválidas';end if;
   last_end=null;
   for part in select value from jsonb_array_elements(group_value) order by value->>'from' loop
     if coalesce(part->>'from','') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' or coalesce(part->>'to','') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
       or (part->>'from') >= (part->>'to') or (part->>'from') < last_end then raise exception 'Faixas sobrepostas ou inconsistentes';end if;
     last_end=part->>'to';
   end loop;
 end loop;
end $$;

create function gl_private.apply_hours(w uuid, op uuid, cmd jsonb) returns bigint language plpgsql set search_path='' as $$
declare h jsonb; periods jsonb; starts timestamp; ends timestamp; gap interval; rev bigint;
 previous public.gl_receipt; staff text;
begin
 if not exists(select 1 from public.gl_membership where workspace=w and member=auth.uid() and role in ('owner','editor')) then raise exception 'Acesso negado' using errcode='42501';end if;
 perform 1 from public.gl_workspace where id=w for update;
 select * into previous from public.gl_receipt where workspace=w and operation=op;
 if found then
   if previous.request is distinct from cmd then raise exception 'Operação divergente';end if;
   return previous.revision;
 end if;
 if cmd->>'action'='openingHours' then
   h=(cmd->>'settings')::jsonb;
   perform gl_private.check_hours(h);
   select revision into rev from public.gl_record where workspace=w and collection='register' and id='opening-hours';
   if coalesce(rev,0) is distinct from (cmd->>'expected')::bigint then raise exception 'Conflito de revisão' using errcode='40001';end if;
   rev=gl_private.write_record(w,'register','opening-hours',jsonb_build_object('kind','openingHours','hours',h));
   perform gl_private.write_record(w,'audit',op::text,jsonb_build_object('action','openingHours','member',auth.uid(),'at',clock_timestamp()));
   insert into public.gl_receipt values(w,op,cmd,rev);
   return rev;
 end if;
 if nullif(cmd->>'start','') is null then return null;end if;
 select body->'hours' into h from public.gl_record where workspace=w and collection='register' and id='opening-hours';
 if h is null then return null;end if;
 starts=(cmd->>'start')::timestamp;
 ends=starts+make_interval(mins=>(cmd->>'duration')::int);
 select value->'periods' into periods from jsonb_array_elements(h->'exceptions') where starts::date between (value->>'from')::date and (value->>'to')::date;
 periods=coalesce(periods,h->'week'->(extract(isodow from starts)::int-1));
 if cmd->>'outsideConfirmed' is distinct from 'yes' and not exists(
   select 1 from jsonb_array_elements(periods) where starts>=starts::date+(value->>'from')::time and ends<=starts::date+(value->>'to')::time
 ) then raise exception 'Fora do expediente. Confirme o atendimento excepcional.';end if;
 gap=make_interval(mins=>(h->>'gap')::int);
 staff=nullif(cmd->>'professional','');
 if cmd->>'action'='reschedule' and not (cmd ? 'professional') then
   select nullif(body->>'professional','') into staff from public.gl_record where workspace=w and collection='bookings' and id=cmd->>'target';
 end if;
 if gap>interval '0 min' and exists(select 1 from public.gl_record where workspace=w and collection='bookings' and id<>cmd->>'target'
   and body->>'status' in ('Agendado','Confirmado','Em atendimento') and body->>'start' is not null
   and nullif(body->>'professional','') is not distinct from staff
   and starts < (body->>'start')::timestamp+make_interval(mins=>coalesce((body->>'duration')::int,60))+gap
   and ends+gap > (body->>'start')::timestamp) then raise exception 'Horário ocupado ou intervalo entre atendimentos insuficiente'; end if;
 return null;
end $$;

create function public.gl_finance(w uuid,op uuid,cmd jsonb) returns bigint language plpgsql security definer set search_path='' as $$
declare result bigint;
begin
 if cmd->>'action' in ('openingHours','booking') then
   result=gl_private.apply_hours(w,op,cmd);
   if result is not null then return result;end if;
 end if;
 return gl_private.gl_finance(w,op,cmd);
end $$;
create function public.gl_reschedule(w uuid,op uuid,cmd jsonb) returns bigint language plpgsql security definer set search_path='' as $$
declare result bigint;
begin
 if cmd->>'action' is distinct from 'reschedule' then raise exception 'Comando inválido';end if;
 result=gl_private.apply_hours(w,op,cmd);
 if result is not null then return result;end if;
 return gl_private.gl_reschedule(w,op,cmd);
end $$;
revoke all on function gl_private.check_hours(jsonb),gl_private.apply_hours(uuid,uuid,jsonb) from public,anon,authenticated;
revoke all on function public.gl_finance(uuid,uuid,jsonb),public.gl_reschedule(uuid,uuid,jsonb) from public,anon;
grant execute on function public.gl_finance(uuid,uuid,jsonb),public.gl_reschedule(uuid,uuid,jsonb) to authenticated;
commit;
