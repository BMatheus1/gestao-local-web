import { useRef, useState, type CSSProperties, type DragEvent, type KeyboardEvent } from "react";
import { CalendarDays, Clock3, Expand, Shrink } from "lucide-react";
import type { CalendarAppointment } from "./AgendaCalendar";
import { minutes, outsideHours, scheduleFor, type Hours } from "../opening-hours";
import { clockLabel, dayPeriods, daySegments, weekBounds } from "../week-layout";
import "./week-time-grid.css";

type Props = {
  days: string[];
  reference: string;
  now: string;
  hours?: Hours;
  blockedDays: Map<string, { reason: string | null }>;
  appointments: CalendarAppointment[];
  onReference: (date: string) => void;
  slots: (day: string) => string[];
  bookSlot?: (day: string, time: string) => void;
  edit: (appointment: CalendarAppointment) => void;
  preview?: (appointment: CalendarAppointment, day:string, time:string)=>string;
  move?: (appointment: CalendarAppointment, day: string, time?: string) => void;
  name: (id: number) => string;
  professionalName?: (appointment: CalendarAppointment) => string | undefined;
};
const signed = (event: CalendarAppointment) => event.calendarId ?? String(event.id);
const localDate = (day: string) => new Date(day + "T12:00");
const weekday = new Intl.DateTimeFormat("pt-BR", {weekday:"short"});
const longDate = new Intl.DateTimeFormat("pt-BR", {dateStyle:"full"});
const hourHeight = 66;

export default function WeekTimeGrid({days, reference, now, hours, blockedDays, appointments, onReference, slots, bookSlot, edit, move, preview, name, professionalName}: Props) {
  const [expanded, expand] = useState(false);
  const [dragged, drag] = useState<CalendarAppointment>();
  const pickup = useRef(0);
  const [target, setTarget] = useState<{day:string; minute:number; issue:string}>();
  function destination(e: DragEvent<HTMLDivElement>) {
    const offset = e.clientY-e.currentTarget.getBoundingClientRect().top-pickup.current;
    const raw=start+offset*60/hourHeight;
    if (dragged && e.currentTarget.dataset.day===dragged.start.slice(0,10) && Math.abs(raw-minutes(dragged.start.slice(11,16)))<2) return minutes(dragged.start.slice(11,16));
    return Math.max(0, Math.min(1425, Math.round(raw/15)*15));
  }
  const layout = days.map(day => {
    const block = blockedDays.get(day);
    const periods = dayPeriods(hours, day, Boolean(block));
    const note = block ? block.reason || "Dia bloqueado" : hours && scheduleFor(hours, day).label;
    return { day, periods, note, events: daySegments(appointments, day), free: slots(day) };
  });
  const {start, end} = expanded ? {start:0,end:1440} : weekBounds(layout);
  const ticks = Array.from({length:(end-start)/60}, (_,i) => start+i*60);
  const pos = (from: number, to: number): CSSProperties => ({ top:(from-start)*hourHeight/60, height:(to-from)*hourHeight/60 });
  function stepSlot(event: KeyboardEvent<HTMLButtonElement>) {
    const delta = event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : 0;
    if (!delta) return;
    event.preventDefault();
    const siblings = Array.from(event.currentTarget.parentElement!.querySelectorAll<HTMLButtonElement>(".week-free"));
    siblings[siblings.indexOf(event.currentTarget) + delta]?.focus();
  }
  return <div className="week-timeline">
    <div className="week-caption">
      <span><Clock3 aria-hidden size={14}/>{expanded ? "24 horas" : clockLabel(start) + " – " + clockLabel(end)}</span>
      {!layout.some(d => d.events.length > 0) && <span className="week-empty">Nenhum atendimento nesta semana</span>}
      <button type="button" aria-pressed={expanded} onClick={()=>expand(!expanded)}>
        {expanded ? <Shrink size={14}/> : <Expand size={14}/>}
        {expanded ? "Voltar ao expediente" : "Mostrar horários adicionais"}
      </button>
    </div>
    <div className="week-scroll" role="region" aria-label="Grade de horários da semana" tabIndex={0}>
      <div className="week-sheet">
        <div className="week-band week-days">
          <div className="week-corner"><CalendarDays size={16} aria-hidden/></div>
          {layout.map(({day, periods, note}) => <button key={day} type="button" className="week-date"
            data-today={day===now} aria-current={day===now ? "date" : undefined} aria-label={"Selecionar "+day}
            aria-pressed={day===reference} onClick={()=>onReference(day)}
            title={[longDate.format(localDate(day)),note,periods.map(p=>p.from+"–"+p.to).join(" · ") || "Fechado"].filter(Boolean).join(" · ")}>
            <span>{weekday.format(localDate(day)).replace(".","")}</span>
            <strong>{day.slice(-2)}</strong>
          </button>)}
        </div>
        <div className="week-band week-body" style={{height:(end-start)*hourHeight/60,"--week-hour":hourHeight+"px"} as CSSProperties}>
          <div className="week-axis" aria-hidden>{ticks.map(t=><span key={t} style={{top:(t-start)*hourHeight/60}}>{clockLabel(t)}</span>)}</div>
          {layout.map(({day,events,free,periods,note}) => <div key={day} className="week-day" data-day={day} data-drop={target?.day===day}
            onDragOver={e=>{
              if (!dragged || !move) return;
              e.preventDefault();
              const minute=destination(e);
              const issue=preview?.(dragged,day,clockLabel(minute)) ?? "";
              e.dataTransfer.dropEffect="move";
              if(target?.day!==day || target.minute!==minute) setTarget({day,minute,issue});
            }}
            onDragLeave={e=>{if(!(e.relatedTarget instanceof Node) || !e.currentTarget.contains(e.relatedTarget))setTarget(undefined);}}
            onDrop={e=>{
              e.preventDefault();
              if(dragged && move) move(dragged,day,clockLabel(destination(e)));
              drag(undefined);setTarget(undefined);
            }}>
            {target?.day===day && dragged && <div className="week-drop-preview" data-invalid={Boolean(target.issue)} style={pos(target.minute,Math.min(1440,target.minute+dragged.duration))}>
              <strong>{clockLabel(target.minute)} – {clockLabel(Math.min(1440,target.minute+dragged.duration))}</strong>
              {target.issue && <small>{target.issue}</small>}</div>}
            {periods.map(p=><div key={p.from} className="week-open" style={pos(minutes(p.from),minutes(p.to))}/>)}
            {(note || !periods.length) && <span className="week-closure" title={note || "Fechado"}>{note || "Fechado"}</span>}
            {bookSlot && free.map((time,i)=>{
              const t=minutes(time);
              const until=Math.min(t+30,end,minutes(periods.find(p=>p.from<=time && p.to>time)?.to ?? time));
              return <button key={time} type="button" className="week-free" data-time={time} style={pos(t,until)} tabIndex={i===0?0:-1}
                aria-label={"Agendar em "+day+" às "+time} title={"Agendar às "+time}
                onKeyDown={stepSlot} onClick={()=>{onReference(day);bookSlot(day,time);}}><span>+ {time}</span></button>;
            })}
            {events.map(({item,start:from,end:to,lane,count})=>{
              const client=item.clientLabel || name(item.client_id) || "Cliente";
              const service=item.serviceLabel || name(item.service_id);
              const warning=item.hoursWarning || (outsideHours(hours,item.start,item.duration) || blockedDays.has(day) ? "Fora do expediente" : "");
              const professional=professionalName?.(item);
              const time=item.start.slice(11,16);
              const label=[time,client,service,item.status,professional,warning].filter(Boolean).join(" · ");
              const compact=to-from<35;
              const gutter = free.some(time=>minutes(time)>=from && minutes(time)<to) ? 12 : 4;
              return <button type="button" key={signed(item)} data-status={item.status} data-short={compact} className="week-event"
                style={{...pos(from,to),left:"calc("+lane/count*100+"% + 2px)",width:"calc("+100/count+"% - "+gutter+"px)"}}
                title={label} aria-label={label}
                draggable={Boolean(move && ["Agendado","Confirmado"].includes(item.status))}
                onDragStart={e=>{pickup.current=e.clientY-e.currentTarget.getBoundingClientRect().top+(Date.parse(day+"T"+clockLabel(from)+"Z")-Date.parse(item.start.slice(0,16)+"Z"))/3600000*hourHeight;e.dataTransfer.effectAllowed="move";e.dataTransfer.setData("text/plain",signed(item));drag(item);}}
                onDragEnd={()=>{drag(undefined);setTarget(undefined);}} onClick={()=>edit(item)}>
                <span className="week-event-time">{time}{warning && <span aria-hidden> ⚠</span>}</span>
                <strong>{client}</strong>{!compact && <small>{service}</small>}{to-from>=62 && <small>{warning || item.status}</small>}
              </button>;
            })}
          </div>)}
        </div>
      </div>
    </div>
  </div>;
}
