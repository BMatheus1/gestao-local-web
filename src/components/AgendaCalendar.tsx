import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "./ui/button";
import { today, type Appointment } from "../domain";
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
  dayActions,
  name,
  create,
  edit,
}: {
  reference: string;
  onReference: (v: string) => void;
  view: string;
  appointments: Appointment[];
  blockedDays: Map<string, { reason: string | null }>;
  dayActions: ReactNode;
  name: (id: number) => string;
  create?: (date: string) => void;
  edit: (appointment: Appointment) => void;
}) {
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
  return (
    <section className="card calendar">
      <div className="section-head">
        <div>
          <h2>
            {new Date(reference + "T12:00:00").toLocaleDateString("pt-BR", {
              month: "long",
              year: "numeric",
            })}
          </h2>
          <p>
            {view === "day"
              ? "Um dia de cada vez."
              : view === "week"
                ? "Seus horários da semana."
                : "Todos os seus horários do mês."}
          </p>
        </div>
        <div className="actions">
          <Button
            variant="outline"
            aria-label="Período anterior"
            onClick={() => move(-1)}
          >
            <ChevronLeft size={16} />
          </Button>
          <Button variant="outline" onClick={() => onReference(today())}>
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
            aria-label="Próximo período"
            onClick={() => move(1)}
          >
            <ChevronRight size={16} />
          </Button>
        </div>
      </div>
      {dayActions}
      <div className={`calendar-grid ${view === "day" ? "calendar-day" : ""}`}>
        {days.map((d) => {
          const date = key(d);
          const blocked = blockedDays.get(date);
          const list = appointments
            .filter((a) => a.start.slice(0, 10) === date)
            .sort((a, b) => a.start.localeCompare(b.start));
          return (
            <div
              className={
                "calendar-cell " +
                (date === today() ? "is-today " : "") +
                (blocked ? "calendar-closed " : "") +
                (date < range.from || date > range.to ? "outside" : "")
              }
              key={date}
            >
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
              {blocked && (
                <small
                  className="calendar-closed-label"
                  title={blocked.reason ?? undefined}
                >
                  Sem atendimento
                </small>
              )}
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
                    key={a.id}
                    onClick={() => edit(a)}
                  >
                    <strong>
                      {a.start.slice(11)} · {name(a.client_id)}
                    </strong>
                    <small>
                      {name(a.service_id)} · {a.status}
                    </small>
                  </button>
                ))}
            </div>
          );
        })}
      </div>
    </section>
  );
}
