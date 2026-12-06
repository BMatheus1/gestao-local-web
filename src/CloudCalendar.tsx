import { useState } from "react";
import { AgendaCalendar, calendarRange } from "./components/AgendaCalendar";
import { MobileAgenda } from "./components/MobileAgenda";
import { offsetDate } from "./OverviewCashChart";
import { businessToday, suggestions, hoursConflicts, scheduledRows } from "./opening-hours";
import type { Entity } from "./cloud-sync";
export default function CloudCalendar({
  records,
  create,
  onAppointment,
  compact,
  moveAppointment,
}: {
  compact: boolean;
  records: Entity[];
  create?: (date: string, time?: string, professional?: string, service?: string) => void;
  onAppointment: (id: string) => void;
  moveAppointment?: (id: string, start: string) => void;
}) {
  const hours = records.find(r=>r.collection==="register" && r.id==="opening-hours")?.body?.hours;
  const now = businessToday(hours);
  const [reference, setReference] = useState(now),
    [view, setView] = useState("week");
  const weekStart = calendarRange(reference, "week").from;
  const week = Array.from({ length: 7 }, (_, i) => offsetDate(weekStart, i));
  const [service, filterService] = useState(""),
    [status, filterStatus] = useState(""),
    [professional, filterProfessional] = useState("");
  const professionals = records.filter((r) => r.collection === "register" && r.body?.kind === "professional");
  const activeProfessionals = professionals.filter((r) => r.body?.state === "active");
  const selectedProfessional = activeProfessionals.find((r) => r.id === professional)?.id;
  const names = records.filter((r) => r.collection === "names");
  const indexes = new Map(names.map((r, i) => [r.id, i]));
  const bookings = records.filter(
    (r) =>
      r.collection === "bookings" &&
      r.body?.start &&
      r.body.status !== "Arquivado",
  );
  const warnings=hoursConflicts(hours,scheduledRows(bookings));
  const filtered = bookings.filter(
    (r) =>
      (!service || r.body?.service === service) &&
      (status ? r.body?.status === status : r.body?.status !== "Cancelado") &&
      (!professional || (r.body?.professional ?? "-") === professional),
  );
  const appointments = filtered.map(({ body: b, id: calendarId }, id) => ({
    id,
    calendarId,
    hoursWarning: warnings.get(calendarId),
    clientLabel: names[indexes.get(b!.client ?? "") ?? -1]?.body?.name ?? (compact ? undefined : b!.name),
    serviceLabel: names[indexes.get(b!.service ?? "") ?? -1]?.body?.name ?? (compact ? b!.name : ""),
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
  const duration = names.find(r => r.id === service)?.body?.duration ?? 60;
  const needsProfessional = activeProfessionals.length > 0 && !professional;
  const availableSlots = (day: string) => blockedDays.has(day) || needsProfessional || (professional && professional !== "-" && !selectedProfessional) ? [] : suggestions(hours,day,duration).filter((time) => {
    const start = new Date(day + "T" + time + "Z").getTime();
    return !bookings.some((r) => {
      const b = r.body!;
      const begins = new Date(b.start!+"Z").getTime();
      return (
        (b.professional || undefined) === selectedProfessional &&
        ["Agendado", "Confirmado", "Em atendimento"].includes(b.status ?? "") &&
        start < begins + ((b.duration ?? 60)+(hours?.gap ?? 0)) * 60000 &&
        start + (duration+(hours?.gap ?? 0))*60000 > begins
      );
    });
  });
  const freeSlots = availableSlots(reference);
  const filters = (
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
            <option value="">Agenda ativa e concluída</option>
            {Array.from(
              new Set(bookings.map((r) => r.body?.status).filter(Boolean)),
            ).map((value) => (
              <option key={value}>{value}</option>
            ))}
          </select>
        </label>
        {professionals.length > 0 && (
          <label>
            Profissional
            <select aria-label="Filtrar por profissional" value={professional} onChange={(e) => filterProfessional(e.target.value)}>
              <option value="">Todos os profissionais</option>
              <option value="-">Sem profissional</option>
              {professionals.map((r) => <option key={r.id} value={r.id}>{r.body?.name}{r.body?.state === "archived" ? " (arquivado)" : ""}</option>)}
            </select>
          </label>
        )}
        {needsProfessional && <small>Selecione um profissional ou a agenda sem profissional para consultar horários livres.</small>}
      </div>
  );
  if (compact) return <MobileAgenda duration={duration} availableSlots={availableSlots} hours={hours} now={now} reference={reference} select={setReference} appointments={appointments}
    blockedDays={blockedDays} filters={filters} activeFilters={[service, status, professional].filter(Boolean).length}
    edit={onAppointment} freeSlots={freeSlots}
    slotProfessional={activeProfessionals.length ? professionals.find(r => r.id === selectedProfessional)?.body?.name ?? "Sem profissional" : undefined}
    create={create && (!professional || professional === "-" || selectedProfessional) ? (date,time) => create(date,time ?? availableSlots(date)[0],selectedProfessional,service) : undefined}
  />;
  return (
    <div className="interactive-calendar">{filters}
      {view === "day" && <div className="agenda-week-strip" role="group" aria-label="Selecionar dia da semana">
        {week.map((day) => <button type="button" key={day} aria-pressed={day === reference} className="secondary" onClick={() => setReference(day)}>
          <span>{new Date(day + "T12:00:00").toLocaleDateString("pt-BR", { weekday: "short" })}</span>
          <strong>{day.slice(-2)}</strong>
        </button>)}
      </div>}
      <AgendaCalendar hours={hours} now={now} slots={availableSlots} bookSlot={create && ((date,time)=>create(date,time,selectedProfessional,service))}
        reference={reference}
        onReference={setReference}
        view={view}
        appointments={appointments}
        blockedDays={blockedDays}
        name={(index) => names[index]?.body?.name ?? "Cadastro arquivado"}
        create={create && ((date) => create(date, hours ? availableSlots(date)[0] : undefined, selectedProfessional,service))}
        edit={(a) => onAppointment(filtered[a.id].id)}
        moveAppointment={moveAppointment && ((a, date) => moveAppointment(filtered[a.id].id, date + a.start.slice(10, 16)))}
        professionalName={(a) => professionals.find((r) => r.id === filtered[a.id].body?.professional)?.body?.name}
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
      {create && view === "day" && !blockedDays.has(reference) && (!professional || professional === "-" || selectedProfessional) && (
        <div className="slot-strip">
          <strong>Horários livres · {duration} min{activeProfessionals.length > 0 && !selectedProfessional ? " · Sem profissional" : ""}</strong>
          <div>
            {freeSlots.length ? (
              freeSlots.map((time) => (
                <button
                  className="secondary"
                  key={time}
                  type="button"
                  onClick={() => create(reference, time, selectedProfessional,service)}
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
