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
  create?: (date: string) => void;
  onAppointment: (id: string) => void;
}) {
  const [reference, setReference] = useState(today()),
    [view, setView] = useState(() =>
      matchMedia("(max-width: 767px)").matches ? "day" : "week",
    );
  const names = records.filter((r) => r.collection === "names");
  const indexes = new Map(names.map((r, i) => [r.id, i]));
  const bookings = records.filter(
    (r) =>
      r.collection === "bookings" &&
      r.body?.start &&
      r.body.status !== "Arquivado",
  );
  const appointments = bookings.map(({ body: b }, id) => ({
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
  return (
    <div className="interactive-calendar">
      <AgendaCalendar
        reference={reference}
        onReference={setReference}
        view={view}
        appointments={appointments}
        blockedDays={blockedDays}
        name={(index) => names[index]?.body?.name ?? "Cadastro arquivado"}
        create={create}
        edit={(a) => onAppointment(bookings[a.id].id)}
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
    </div>
  );
}
