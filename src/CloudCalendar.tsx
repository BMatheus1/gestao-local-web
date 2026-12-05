import { useState } from "react";
import { AgendaCalendar } from "./components/AgendaCalendar";
import { today } from "./domain";
import type { Entity } from "./cloud-sync";
export default function CloudCalendar({
  records,
  create,
  onAppointment,
}: {
  records: Entity[];
  create?: (date: string, time?: string) => void;
  onAppointment: (id: string) => void;
}) {
  const [reference, setReference] = useState(today()),
    [view, setView] = useState(() =>
      matchMedia("(max-width: 767px)").matches ? "day" : "week",
    );
  const [service, filterService] = useState(""),
    [status, filterStatus] = useState("");
  const names = records.filter((r) => r.collection === "names");
  const indexes = new Map(names.map((r, i) => [r.id, i]));
  const bookings = records.filter(
    (r) =>
      r.collection === "bookings" &&
      r.body?.start &&
      r.body.status !== "Arquivado",
  );
  const filtered = bookings.filter(
    (r) =>
      (!service || r.body?.service === service) &&
      (!status || r.body?.status === status),
  );
  const appointments = filtered.map(({ body: b }, id) => ({
    id,
    start: b!.start!,
    duration: b!.duration ?? 60,
    price: b!.amount ?? 0,
    status: b!.status ?? "",
    notes: "",
    client_id: indexes.get(b!.client ?? "") ?? -1,
    service_id: indexes.get(b!.service ?? "") ?? -1,
  }));
  const blockedDays = new Map(
    records
      .filter(
        (r) =>
          r.collection === "register" &&
          r.body?.kind === "blockedDay" &&
          r.body.state === "active",
      )
      .map((r) => [
        String(r.body!.date),
        { reason: r.body!.description ?? null },
      ]),
  );
  const freeSlots = Array.from(
    { length: 20 },
    (_, i) =>
      `${String(8 + Math.floor(i / 2)).padStart(2, "0")}:${i % 2 ? "30" : "00"}`,
  ).filter((time) => {
    const start = new Date(reference + "T" + time).getTime();
    return !bookings.some((r) => {
      const b = r.body!;
      const begins = new Date(b.start!).getTime();
      return (
        ["Agendado", "Confirmado", "Em atendimento"].includes(b.status ?? "") &&
        start < begins + (b.duration ?? 60) * 60000 &&
        start + 3600000 > begins
      );
    });
  });
  return (
    <div className="interactive-calendar">
      <div className="calendar-filters">
        <label>
          Serviço
          <select
            value={service}
            onChange={(e) => filterService(e.target.value)}
          >
            <option value="">Todos os serviços</option>
            {names
              .filter((r) => r.body?.kind === "service")
              .map((r) => (
                <option key={r.id} value={r.id}>
                  {r.body?.name}
                </option>
              ))}
          </select>
        </label>
        <label>
          Status
          <select value={status} onChange={(e) => filterStatus(e.target.value)}>
            <option value="">Todos os status</option>
            {Array.from(
              new Set(bookings.map((r) => r.body?.status).filter(Boolean)),
            ).map((value) => (
              <option key={value}>{value}</option>
            ))}
          </select>
        </label>
      </div>
      <AgendaCalendar
        reference={reference}
        onReference={setReference}
        view={view}
        appointments={appointments}
        blockedDays={blockedDays}
        name={(index) => names[index]?.body?.name ?? "Cadastro arquivado"}
        create={create}
        edit={(a) => onAppointment(filtered[a.id].id)}
        dayActions={
          <div
            className="segmented"
            role="group"
            aria-label="Visualização da agenda"
          >
            {(
              [
                ["day", "Diária"],
                ["week", "Semanal"],
                ["month", "Mensal"],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                className="secondary"
                aria-pressed={view === value}
                onClick={() => setView(value)}
              >
                {label}
              </button>
            ))}
          </div>
        }
      />
      {create && view === "day" && !blockedDays.has(reference) && (
        <div className="slot-strip">
          <strong>Horários livres · 60 min</strong>
          <div>
            {freeSlots.length ? (
              freeSlots.map((time) => (
                <button
                  className="secondary"
                  key={time}
                  type="button"
                  onClick={() => create(reference, time)}
                >
                  {time}
                </button>
              ))
            ) : (
              <p>Sem horários livres na faixa sugerida.</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
