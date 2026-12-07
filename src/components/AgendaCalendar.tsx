import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "./ui/button";
import WeekTimeGrid from "./WeekTimeGrid";
import DayAvailability from "./DayAvailability";
import {hoursLabel,scheduleFor,type Hours} from "../opening-hours";
import { today, type Appointment } from "../domain";
export type CalendarAppointment = Appointment & { revision?:number; hoursWarning?:string; calendarId?: string; clientLabel?: string; serviceLabel?: string };
const calendarId = (a: CalendarAppointment) => a.calendarId ?? String(a.id);
const canMove = (a: CalendarAppointment) => ["Agendado", "Confirmado"].includes(a.status);
const key = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export function calendarRange(reference: string, view: string) {
  const start = new Date(reference + "T12:00:00"),
    end = new Date(reference + "T12:00:00");
  if (view === "month") {
    start.setDate(1);
    end.setMonth(end.getMonth() + 1, 0);
  } else if (view === "week") {
    start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
    end.setTime(start.getTime());
    end.setDate(end.getDate() + 6);
  }
  return { from: key(start), to: key(end) };
}
export function AgendaCalendar({
  reference,
  onReference,
  view,
  appointments,
  blockedDays,
  hours, now=today(), slots, bookSlot, dayActions, weekFilters,
  name,
  create,
  edit,
  moveAppointment, previewMove,
  professionalName,
}: {
  hours?:Hours; now?:string; slots?:(day:string)=>string[]; bookSlot?:(day:string,time:string)=>void;
  reference: string;
  onReference: (v: string) => void;
  view: string;
  appointments: CalendarAppointment[];
  blockedDays: Map<string, { reason: string | null }>;
  dayActions: ReactNode;
  weekFilters?: ReactNode;
  name: (id: number) => string;
  create?: (date: string) => void;
  edit: (appointment: Appointment) => void;
  previewMove?: (appointment: CalendarAppointment,day:string,time:string)=>string;
  moveAppointment?: (appointment: CalendarAppointment, date: string, time?: string) => void;
  professionalName?: (appointment: Appointment) => string | undefined;
}) {
  const [dragged, setDragged] = useState<CalendarAppointment>();
  const moving = dragged;
  const [dropDate, setDropDate] = useState<string>();
  const range = calendarRange(reference, view);
  const start = new Date(range.from + "T12:00:00"),
    end = new Date(range.to + "T12:00:00");
  if (view === "month") {
    start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
    end.setDate(end.getDate() + (7 - (end.getDay() || 7)));
  }
  const days: Date[] = [];
  for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1))
    days.push(new Date(d));
  const move = (direction: number) => {
    const d = new Date(reference + "T12:00:00");
    if (view === "month") {
      d.setDate(1);
      d.setMonth(d.getMonth() + direction);
    } else d.setDate(d.getDate() + direction * (view === "week" ? 7 : 1));
    onReference(key(d));
  };
  const navTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  function stopNavigation() { clearTimeout(navTimer.current); navTimer.current=undefined; }
  useEffect(()=>stopNavigation,[]);
  function dragNavigation(direction:number) {
    return {
      onDragOver:(e:React.DragEvent)=>{
        if(!moveAppointment || !e.dataTransfer.types.includes("text/plain"))return;
        e.preventDefault();
        if(navTimer.current===undefined) navTimer.current=setTimeout(()=>{move(direction);},650);
      },
      onDragLeave:stopNavigation,
      onDrop:(e:React.DragEvent)=>{e.preventDefault();stopNavigation();},
    };
  }
  const timeline = view === "week" && Boolean(slots);
  const formatRange = new Intl.DateTimeFormat("pt-BR", {day:"numeric", month:"short", year:"numeric"});
  return (
    <section className={timeline ? "card calendar week-calendar" : "card calendar"}>
      <div className={timeline ? "week-toolbar" : "section-head"}>
        <div>
          <h2>
            {timeline ? formatRange.formatRange(start, end) : new Date(reference + "T12:00:00").toLocaleDateString("pt-BR", {
              month: "long",
              year: "numeric",
            })}
          </h2>
          {!timeline && <p>
            {view === "day"
              ? "Um dia de cada vez."
              : view === "week"
                ? "Seus horários da semana."
                : "Todos os seus horários do mês."}
          </p>}
        </div>
        <div className="actions">
          <Button
            variant="outline"
            {...dragNavigation(-1)} aria-label="Período anterior"
            onClick={() => move(-1)}
          >
            <ChevronLeft size={16} />
          </Button>
          <Button variant="outline" onClick={() => onReference(now)}>
            Hoje
          </Button>
          <input
            type="date"
            aria-label="Data da agenda"
            value={reference}
            onChange={(e) => e.target.value && onReference(e.target.value)}
          />
          <Button
            variant="outline"
            {...dragNavigation(1)} aria-label="Próximo período"
            onClick={() => move(1)}
          >
            <ChevronRight size={16} />
          </Button>
        </div>
      </div>
      {timeline && slots ? <>
        <div className="week-controls">{dayActions}{weekFilters}</div>
        <WeekTimeGrid days={days.map(key)} reference={reference} now={now} hours={hours} blockedDays={blockedDays}
          appointments={appointments} slots={slots} bookSlot={bookSlot} edit={edit} name={name}
          onReference={onReference} professionalName={professionalName} move={moveAppointment} preview={previewMove}/>
      </> : <>{dayActions}
      <div className={`calendar-grid calendar-${view}`}>
        {days.map((d) => {
          const date = key(d);
          const blocked = blockedDays.get(date);
          const canDrop = Boolean(moveAppointment && moving && moving.start.slice(0, 10) !== date);
          const list = appointments
            .filter((a) => a.start.slice(0, 10) === date)
            .sort((a, b) => a.start.localeCompare(b.start));
          return (
            <div
              className={
                "calendar-cell " +
                (dropDate === date ? "calendar-drop-target " : "") +
                (date === now ? "is-today " : "") +
                (blocked || (hours && !scheduleFor(hours,date).periods.length) ? "calendar-closed " : "") +
                (date < range.from || date > range.to ? "outside" : "")
              }
              key={date} data-date={date}
              onDragOver={(e) => {
                if (!canDrop) return;
                e.preventDefault();
                e.dataTransfer.dropEffect = "move";
                if (dropDate !== date) setDropDate(date);
              }}
              onDragLeave={(e) => {
                if (!(e.relatedTarget instanceof Node) || !e.currentTarget.contains(e.relatedTarget))
                  setDropDate((current) => current === date ? undefined : current);
              }}
              onDrop={(e) => {
                if (!canDrop || !moving) return;
                e.preventDefault();
                setDragged(undefined);
                setDropDate(undefined);
                moveAppointment?.(moving, date);
              }}
            >
              {moving && dropDate===date && <small className="month-drop-note">{previewMove?.(moving,date,moving.start.slice(11,16)) || moving.start.slice(11,16)}</small>}
              <div className="calendar-day-head">
                <button
                  type="button"
                  className="calendar-select-day"
                  aria-label={`Selecionar ${date}`}
                  aria-pressed={date === reference}
                  onClick={() => onReference(date)}
                >
                  {d.toLocaleDateString("pt-BR", {
                    weekday: "short",
                    day: "numeric",
                  })}
                </button>
                {!blocked && create && (
                  <button
                    aria-label={`Novo horário em ${date}`}
                    onClick={() => create(date)}
                  >
                    <Plus size={14} />
                  </button>
                )}
              </div>
              {hours && (view!=="month" || !scheduleFor(hours,date).periods.length) && <small className="day-hours">{hoursLabel(hours,date)}</small>}
              {hours && !blocked && view!=="month" && <DayAvailability key={date} hours={hours} day={date} slots={view==="week" ? slots?.(date) : undefined} create={bookSlot}/>}
              {blocked && (
                <small
                  className="calendar-closed-label"
                  title={blocked.reason ?? undefined}
                >
                  Sem atendimento
                </small>
              )}
              <div className="calendar-event-list">
              {list
                .filter(
                  (a) =>
                    !["Cancelado", "Remarcado", "Não compareceu"].includes(
                      a.status,
                    ),
                )
                .map((a) => (
                  <button
                    className="calendar-event"
                    key={calendarId(a)}
                    data-status={a.status}
                    title={(a.clientLabel ?? name(a.client_id)) + " · " + a.status}
                    draggable={Boolean(moveAppointment && view !== "day" && canMove(a))}
                    onDragStart={(e) => {
                      e.dataTransfer.effectAllowed = "move";
                      e.dataTransfer.setData("text/plain", calendarId(a));
                      setDragged(a);
                    }}
                    onDragEnd={() => {
                      setDragged(undefined);
                      setDropDate(undefined);
                    }}
                    onClick={() => edit(a)}
                  >
                    <strong>
                      {a.start.slice(11, 16)} · {a.clientLabel ?? name(a.client_id)}
                    </strong>
                    <small>
                      {[a.serviceLabel ?? name(a.service_id), a.status].filter(Boolean).join(" · ")}
                      {a.hoursWarning && " · "+a.hoursWarning}
                      {professionalName?.(a) && <> · {professionalName(a)}</>}
                    </small>
                  </button>
                ))}
              </div>
            </div>
          );
        })}
      </div></>}
    </section>
  );
}
