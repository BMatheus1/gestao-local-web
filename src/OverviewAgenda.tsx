import ActionLink from "./components/ActionLink";
import { useState } from "react";
import {
  ArrowUpRight,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock3,
} from "lucide-react";
import { NavLink } from "react-router-dom";
import { money, today } from "./domain";
import type { Entity } from "./cloud-sync";
import { offsetDate } from "./OverviewCashChart";

const inactive = ["Cancelado", "Arquivado", "Não compareceu"];
const dayFormat = new Intl.DateTimeFormat("pt-BR", {
  weekday: "short",
  timeZone: "UTC",
});
function asDay(date: string) {
  return new Date(date + "T12:00:00Z");
}
const dateLabel = (date: string) =>
  asDay(date).toLocaleDateString("pt-BR", {
    day: "numeric",
    month: "long",
    timeZone: "UTC",
  });
export default function OverviewAgenda({ records }: { records: Entity[] }) {
  const now = today(),
    [selected, select] = useState(now);
  const start = offsetDate(selected, -((asDay(selected).getUTCDay() + 6) % 7));
  const week = Array.from({ length: 7 }, (_, i) => offsetDate(start, i));
  const appointments = records
    .filter(
      (r) =>
        r.collection === "bookings" &&
        r.body?.start &&
        !inactive.includes(r.body.status ?? ""),
    )
    .sort((a, b) => (a.body?.start ?? "").localeCompare(b.body?.start ?? ""));
  const selectedEvents = appointments.filter((r) =>
    r.body?.start?.startsWith(selected),
  );
  const names = new Map(
    records
      .filter((r) => r.collection === "names" && r.body?.name)
      .map((r) => [r.id, r.body?.name]),
  );
  return (
    <section className="overview-card overview-agenda">
      <div className="overview-card-head">
        <div>
          <h2>Agenda</h2>
          <p>{dateLabel(selected)}</p>
        </div>
        <NavLink
          to="/agenda"
          className="overview-icon-link"
          aria-label="Abrir Agenda"
        >
          <ArrowUpRight size={17} />
        </NavLink>
      </div>
      <div className="overview-week-control">
        <strong>
          {dateLabel(week[0])} a {dateLabel(week[6])}
        </strong>
        <div>
          <button
            type="button"
            className="secondary"
            aria-label="Semana anterior"
            onClick={() => select(offsetDate(selected, -7))}
          >
            <ChevronLeft size={16} />
          </button>
          <button
            type="button"
            className="secondary"
            aria-label="Próxima semana"
            onClick={() => select(offsetDate(selected, 7))}
          >
            <ChevronRight size={16} />
          </button>
        </div>
      </div>
      <div className="overview-week" role="group" aria-label="Dias da semana">
        {week.map((date) => (
          <button
            key={date}
            type="button"
            aria-label={dateLabel(date)}
            aria-pressed={date === selected}
            onClick={() => select(date)}
          >
            <small>{dayFormat.format(asDay(date)).replace(".", "")}</small>
            <strong>{Number(date.slice(-2))}</strong>
            <i
              className={
                appointments.some((a) => a.body?.start?.startsWith(date))
                  ? "has-event"
                  : ""
              }
            />
          </button>
        ))}
      </div>
      <div className="overview-agenda-count">
        <span>
          {selectedEvents.length === 1
            ? "1 atendimento"
            : selectedEvents.length + " atendimentos"}
        </span>
        {selected !== now && (
          <button
            type="button"
            className="secondary"
            onClick={() => select(now)}
          >
            Voltar para hoje
          </button>
        )}
      </div>
      {selectedEvents.length ? (
        <div className="overview-appointments">
          {selectedEvents.map((r) => {
            const b = r.body!;
            return (
              <details key={r.id}>
                <summary>
                  <span className="appointment-time">
                    {b.start?.slice(11, 16)}
                  </span>
                  <span>
                    <strong>{b.name ?? "Atendimento"}</strong>
                    <small>
                      {names.get(b.client ?? "") ?? b.status ?? "Atendimento"}
                    </small>
                  </span>
                  <ChevronRight size={15} />
                </summary>
                <p>
                  {b.status ?? "Agendado"} · {b.duration ?? 60} min ·{" "}
                  {money(b.amount ?? 0)}
                </p>
                <ActionLink to="/agenda">Abrir agenda completa</ActionLink>
              </details>
            );
          })}
        </div>
      ) : (
        <div className="overview-agenda-empty">
          <CalendarDays size={23} />
          <span>Nenhum atendimento neste dia</span>
        </div>
      )}
      <NavLink className="overview-card-footer" to="/agenda">
        <Clock3 size={16} /> Ver agenda completa <ArrowUpRight size={15} />
      </NavLink>
    </section>
  );
}
