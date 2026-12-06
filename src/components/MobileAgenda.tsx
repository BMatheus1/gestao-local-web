import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { CalendarDays, CalendarPlus, ChevronDown, ChevronLeft, ChevronRight, Clock3, Plus, SlidersHorizontal } from "lucide-react";
import DayAvailability from "./DayAvailability";
import { hoursLabel,scheduleFor,type Hours } from "../opening-hours";
import { offsetDate } from "../OverviewCashChart";
import { calendarRange } from "./AgendaCalendar";
import "./mobile-agenda.css";

const compactQuery = "(max-width: 768px), (max-width: 950px) and (max-height: 500px)";
const subscribe = (notify: () => void) => {
  const media = matchMedia(compactQuery);
  media.addEventListener("change", notify);
  return () => media.removeEventListener("change", notify);
};
export const useCompactAgenda = () => useSyncExternalStore(subscribe, () => matchMedia(compactQuery).matches);
const dateLabel = (day: string, options: Intl.DateTimeFormatOptions) =>
  new Date(day + "T12:00").toLocaleDateString("pt-BR", options);
const weekdays = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];

type Event = { hoursWarning?:string; calendarId: string; start: string; duration: number; clientLabel?: string; serviceLabel?: string; status: string };
type Props = { duration?:number; availableSlots?:(day:string)=>string[]; hours?:Hours;now:string;
  reference: string; select: (date: string) => void; appointments: Event[]; filters: ReactNode;
  blockedDays: Map<string, {reason: string | null}>; freeSlots: string[];
  create?: (date: string, time?: string) => void; edit: (id: string) => void;
  activeFilters: number; slotProfessional?: string;
};

export function MobileAgenda({duration=60,availableSlots,hours,now,reference, select, appointments, filters, activeFilters, blockedDays, freeSlots, create, edit, slotProfessional}: Props) {
  const [view, setView] = useState<"day" | "week" | "month">("day");
  const [moreSlots, setMoreSlots] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  useEffect(() => {
    const viewport = window.visualViewport;
    const workspace = document.querySelector<HTMLElement>(".mobile-agenda")?.closest<HTMLElement>(".module-workspace");
    if (!viewport || !workspace) return;
    const resize = () => {
      workspace.style.setProperty("--agenda-viewport", viewport.height + "px");
      workspace.style.setProperty("--agenda-keyboard", Math.max(0, innerHeight - viewport.offsetTop - viewport.height) + "px");
      const field = document.activeElement;
      if (field instanceof HTMLElement && field.matches("dialog[open] :is(input,textarea,select)")) field.scrollIntoView({block:"nearest"});
    };
    resize();
    viewport.addEventListener("resize",resize);
    return () => {
      viewport.removeEventListener("resize",resize);
      workspace.style.removeProperty("--agenda-viewport");
      workspace.style.removeProperty("--agenda-keyboard");
    };
  }, []);

  const weekStart = calendarRange(reference, "week").from;
  const week = Array.from({length: 7}, (_, i) => offsetDate(weekStart, i));
  const month = calendarRange(reference, "month");
  const monthStart = calendarRange(month.from, "week").from;
  const monthEnd = calendarRange(month.to, "week").to;
  const monthDays: string[] = [];
  for (let day = monthStart; day <= monthEnd; day = offsetDate(day, 1)) monthDays.push(day);
  const byDay = new Map<string, Event[]>();
  for (const event of [...appointments].sort((a,b) => a.start.localeCompare(b.start))) {
    const day = event.start.slice(0,10);
    if (!byDay.has(day)) byDay.set(day, []);
    byDay.get(day)!.push(event);
  }
  function pick(day: string) { select(day); setMoreSlots(false); }
  function move(direction: number) {
    if (view !== "month") return pick(offsetDate(reference, direction * (view === "week" ? 7 : 1)));
    const adjacent = offsetDate(direction < 0 ? month.from : month.to, direction);
    const last = calendarRange(adjacent, "month").to.slice(-2);
    pick(adjacent.slice(0,8) + (reference.slice(-2) > last ? last : reference.slice(-2)));
  }
  function selectMonth(value: string) {
    if (!/^\d{4}-\d\d$/.test(value)) return;
    const last = calendarRange(value + "-01","month").to.slice(-2);
    pick(value + "-" + (reference.slice(-2) > last ? last : reference.slice(-2)));
  }
  function dateButton(day: string, i: number, monthly: boolean) {
    const count = byDay.get(day)?.length ?? 0;
    return <button key={day} type="button" className="ma-date" data-closed={hours ? !scheduleFor(hours,day).periods.length : false} data-date={day} aria-pressed={day === reference}
      aria-current={day === now ? "date" : undefined} data-outside={monthly && day.slice(0,7) !== reference.slice(0,7)}
      aria-label={dateLabel(day,{dateStyle:"full"}) + " · " + count + " atendimento(s)" + (hours ? " · "+hoursLabel(hours,day) : "")}
      onClick={() => {
        if (day === reference && view !== "week" && create && !blockedDays.has(day)) {
          create(day, freeSlots[0]);
          return;
        }
        pick(day);
        if (view === "week") document.getElementById("ma-group-"+day)?.scrollIntoView({block:"start"});
      }}>
      {!monthly && <small>{weekdays[i]}</small>}<span>{Number(day.slice(-2))}</span>
      <i aria-hidden="true" data-event={count > 0}/>
    </button>;
  }
  function dayList(day: string) {
    const events = byDay.get(day) ?? [];
    const blocked = blockedDays.get(day);
    return <div key={day} className="ma-group" id={"ma-group-"+day}>
      <div className="ma-group-title"><h2>{dateLabel(day,{weekday:"long",day:"numeric",month:"short"}).replace(" de "," ").replace(" de "," ")}</h2>
        {events.length > 0 && <span>{events.length} {events.length === 1 ? "atendimento" : "atendimentos"}</span>}
        {create && view === "week" && !blocked && <button className="ma-icon" aria-label={"Novo atendimento em "+day} onClick={() => {pick(day); create(day);}}><Plus size={17}/></button>}
      </div>
      {hours && <small className="day-hours">{hoursLabel(hours,day)}</small>}
      {blocked && <p className="ma-notice">Agenda bloqueada{blocked.reason ? " · "+blocked.reason : ""}</p>}
      {events.length ? events.map(event => <button className="ma-event" key={event.calendarId} onClick={() => edit(event.calendarId)}>
        <span className="ma-time">{event.start.slice(11,16)}<small>{event.duration} min</small></span>
        <span className="ma-event-body" data-status={event.status}>
          <strong>{event.clientLabel || "Cliente sem cadastro"}</strong><span>{event.serviceLabel || "Serviço sem identificação"}</span>
          <small>{event.status}{event.hoursWarning && " · "+event.hoursWarning}</small>
        </span><ChevronRight size={16} aria-hidden="true"/>
      </button>) : !blocked && <p className="ma-empty"><CalendarDays size={17}/>Nenhum atendimento{activeFilters ? " com estes filtros" : ""}.</p>}
      {hours && !blocked && <DayAvailability key={day} hours={hours} day={day} slots={view==="week" ? availableSlots?.(day) : undefined} create={create}/>}
    </div>;
  }
  return <div className="mobile-agenda" data-view={view}>
    <div className="ma-heading"><h1>Agenda</h1>{create && <button className="ma-primary" disabled={blockedDays.has(reference)} onClick={() => create(reference, freeSlots[0])}><Plus size={17}/>Novo atendimento</button>}</div>
    <div className="ma-planner">
    <div className="ma-period">
      <label className="ma-month"><CalendarDays size={17}/><span>{dateLabel(reference,{month:"long",year:"numeric"})}</span><ChevronDown size={14}/>
        <input type="month" aria-label="Selecionar mês e ano" value={reference.slice(0,7)} onChange={e=>selectMonth(e.target.value)}
          onClick={e=>{try {e.currentTarget.showPicker?.();} catch { /* Native field remains available. */ }}}/>
      </label>
      <div className="ma-nav"><button aria-label="Período anterior" onClick={()=>move(-1)}><ChevronLeft size={17}/></button><button onClick={()=>pick(now)}>Hoje</button><button aria-label="Próximo período" onClick={()=>move(1)}><ChevronRight size={17}/></button></div>
    </div>
    <div className="ma-controls"><div className="ma-segments" role="group" aria-label="Visualização da agenda">{([["day","Dia"],["week","Semana"],["month","Mês"]] as const).map(([id,label])=><button key={id} aria-pressed={view===id} onClick={()=>setView(id)}>{label}</button>)}</div>
      <button className="ma-filter" aria-label="Filtros da agenda" aria-expanded={filtersOpen} onClick={()=>setFiltersOpen(!filtersOpen)}><SlidersHorizontal size={18}/>{activeFilters > 0 && <b>{activeFilters}</b>}</button>
    </div>
    {filtersOpen && filters}
    {view === "month" ? <div className="ma-month-grid" role="group" aria-label="Calendário mensal">{weekdays.map(label=><small key={label}>{label}</small>)}{monthDays.map((d,i)=>dateButton(d,i,true))}</div> :
      <div className="ma-week" role="group" aria-label="Dias da semana">{week.map((d,i)=>dateButton(d,i,false))}</div>}
    </div>
    <div className="ma-agenda-list">
    {view === "week" ? week.map(dayList) : dayList(reference)}
    {view !== "week" && create && !blockedDays.has(reference) && <div className="ma-slots">
      <h2><Clock3 size={16}/>Horários disponíveis</h2><small>{duration} min{slotProfessional && " · "+slotProfessional}</small>
      {freeSlots.length ? <div>{(moreSlots ? freeSlots : freeSlots.slice(0,4)).map(time=><button key={time} onClick={()=>create(reference,time)}>{time}</button>)}
        {freeSlots.length > 4 && <button aria-expanded={moreSlots} onClick={()=>setMoreSlots(!moreSlots)}>{moreSlots ? "Ver menos" : "Ver mais"}</button>}</div> :
        <p className="ma-empty"><CalendarPlus size={17}/>Sem horários livres na faixa sugerida.</p>}
    </div>}
    </div>
  </div>;
}
