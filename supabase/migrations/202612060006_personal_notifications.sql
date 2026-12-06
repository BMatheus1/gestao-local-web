begin;
create table public.gl_notification_state(
 workspace uuid not null, member uuid not null, preferences jsonb not null default '{}', seen jsonb not null default '{}',
 primary key(workspace,member), foreign key(workspace,member) references public.gl_membership(workspace,member) on delete cascade
);
alter table public.gl_notification_state enable row level security;
create policy personal_read on public.gl_notification_state for select to authenticated using(member=auth.uid() and exists(select 1 from public.gl_membership m where m.workspace=gl_notification_state.workspace and m.member=auth.uid()));
revoke all on public.gl_notification_state from public,anon,authenticated;
grant select on public.gl_notification_state to authenticated;
create function public.gl_notification_save(w uuid, ids jsonb, prefs jsonb) returns void language plpgsql security definer set search_path='' as $$
declare stamp jsonb; recent jsonb;
begin
 if not exists(select 1 from public.gl_membership where workspace=w and member=auth.uid()) then raise exception 'Acesso negado' using errcode='42501';end if;
 if jsonb_typeof(ids) is distinct from 'array' or jsonb_array_length(ids)>500 or exists(select 1 from jsonb_array_elements(ids) v where jsonb_typeof(v)<>'string' or length(v#>>'{}') not between 1 and 240) then raise exception 'Identificadores inválidos';end if;
 if jsonb_typeof(prefs) is distinct from 'object' or prefs-array['Agenda','Clientes','Financeiro','Estoque','Sistema','lead','birthdays','birthdayDays']<>'{}'::jsonb or exists(select 1 from jsonb_each(prefs) p where case when key in ('lead','birthdayDays') then jsonb_typeof(value)<>'number' or value::text !~ '^[0-9]{1,4}$' else jsonb_typeof(value)<>'boolean' end) then raise exception 'Preferências inválidas';end if;
 select coalesce(jsonb_object_agg(value,current_date),'{}') into stamp from jsonb_array_elements_text(ids);
 insert into public.gl_notification_state(workspace,member,preferences,seen) values(w,auth.uid(),prefs,stamp)
 on conflict(workspace,member) do update set preferences=gl_notification_state.preferences||excluded.preferences,seen=gl_notification_state.seen||excluded.seen;
 select coalesce(jsonb_object_agg(key,value),'{}') into recent from jsonb_each_text((select seen from public.gl_notification_state where workspace=w and member=auth.uid())) where value::date>=current_date-365;
 update public.gl_notification_state set seen=recent where workspace=w and member=auth.uid();
end $$;
revoke all on function public.gl_notification_save(uuid,jsonb,jsonb) from public,anon;
grant execute on function public.gl_notification_save(uuid,jsonb,jsonb) to authenticated;
commit;
