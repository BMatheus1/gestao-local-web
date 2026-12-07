import { useMemo, useState } from "react";
import { AgendaCalendar, calendarRange } from "./components/AgendaCalendar";
import { MobileAgenda } from "./components/MobileAgenda";
import { offsetDate } from "./OverviewCashChart";
import { businessToday, suggestions, hoursConflicts, scheduledRows } from "./opening-hours";
import { sortedBy, sortedNames } from "./sorting";
import type { Entity } from "./cloud-sync";
export default function CloudCalendar({
  records,
  create,
  onAppointment,
  compact,
  moveAppointment, previewMove,
}: {
  compact: boolean;
  records: Entity[];
  create?: (date: string, time?: string, professional?: string, service?: string) => void;
  onAppointment: (id: string) => void;
  moveAppointment?: (id: string, start: string, choose: boolean, revision: number) => void;
  previewMove?: (id:string, start:string)=>string;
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
  const professionals = sortedBy(records.filter((r) => r.collection === "register" && r.body?.kind === "professional"), r => r.body?.name ?? "");
  const activeProfessionals = professionals.filter((r) => r.body?.state === "active");
  const selectedProfessional = activeProfessionals.find((r) => r.id === professional)?.id;
  const names = records.filter((r) => r.collection === "names");
  const indexes = new Map(names.map((r, i) => [r.id, i]));
  const bookings = useMemo(() => records.filter(
    (r) =>
      r.collection === "bookings" &&
      r.body?.start &&
      r.body.status !== "Arquivado",
  ), [records]);
  const scheduled = useMemo(() => scheduledRows(bookings), [bookings]);
  const warnings = useMemo(() => hoursConflicts(hours, scheduled), [hours, scheduled]);
  const busy = useMemo(() => {
    const byStaff = new Map<string, {start:number; end:number}[]>();
    for (const row of scheduled) {
      if (!["Agendado", "Confirmado", "Em atendimento"].includes(row.status ?? "")) continue;
      const start = Date.parse(row.start.slice(0,16)+"Z");
      const list = byStaff.get(row.professional || "") ?? [];
      list.push({start, end:start+row.duration*60000});
      byStaff.set(row.professional || "", list);
    }
    return byStaff;
  }, [scheduled]);
  const filtered = bookings.filter(
    (r) =>
      (!service || r.body?.service === service) &&
      (status ? r.body?.status === status : !["Cancelado","Remarcado","Não compareceu"].includes(r.body?.status ?? "")) &&
      (!professional || (r.body?.professional ?? "-") === professional),
  );
  const appointments = filtered.map(({ body: b, id: calendarId }, id) => ({
    id,
    calendarId, revision:filtered[id].revision,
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
  const isFree = (day: string, time: string, staff?: string) => {
    const start = new Date(day + "T" + time + "Z").getTime();
    const gap = (hours?.gap ?? 0)*60000;
    const end = start + duration*60000;
    return !(busy.get(staff || "") ?? []).some(slot => start < slot.end+gap && end+gap > slot.start);
  };
  const bookableFilter = !professional || professional === "-" || Boolean(selectedProfessional);
  const availableSlots = (day: string) => blockedDays.has(day) || needsProfessional || !bookableFilter
    ? [] : suggestions(hours,day,duration).filter(time => isFree(day,time,selectedProfessional));
  const weekSlots = (day: string) => needsProfessional && !blockedDays.has(day)
    ? suggestions(hours,day,duration).filter(time => activeProfessionals.some(r=>isFree(day,time,r.id)))
    : availableSlots(day);
  const bookWeekSlot = create && bookableFilter ? (day: string, time: string) => {
    const staff = needsProfessional ? activeProfessionals.find(r=>isFree(day,time,r.id))?.id : selectedProfessional;
    create(day,time,staff,service);
  } : undefined;
  const freeSlots = availableSlots(reference);
  const filters = (
      <div className="calendar-filters">
        <label>
          Serviço
          <select
            aria-label="Serviço"
            value={service}
            onChange={(e) => filterService(e.target.value)}
          >
            <option value="">Todos os serviços</option>
            {sortedBy(names.filter((r) => r.body?.kind === "service"), r => r.body?.name ?? "").map((r) => (
                <option key={r.id} value={r.id}>
                  {r.body?.name}
                </option>
              ))}
          </select>
        </label>
        <label>
          Status
          <select aria-label="Status" value={status} onChange={(e) => filterStatus(e.target.value)}>
            <option value="">Agenda ativa e concluída</option>
            {sortedNames([...new Set(bookings.flatMap(r => r.body?.status ? [r.body.status] : []))]).map((value) => (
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
              {professionals.map((r) => <option key={r.id} value={r.id}>{r.body?.name}</option>)}
            </select>
          </label>
        )}
        {needsProfessional && (compact || view !== "week") && <small>Selecione um profissional ou a agenda sem profissional para consultar horários livres.</small>}
      </div>
  );
  if (compact) return <MobileAgenda move={moveAppointment} moveSlots={(id,day,duration)=>suggestions(hours,day,duration).filter(t=>!previewMove?.(id,day+"T"+t))} duration={duration} availableSlots={availableSlots} hours={hours} now={now} reference={reference} select={setReference} appointments={appointments}
    blockedDays={blockedDays} filters={filters} activeFilters={[service, status, professional].filter(Boolean).length}
    edit={onAppointment} freeSlots={freeSlots}
    slotProfessional={activeProfessionals.length ? professionals.find(r => r.id === selectedProfessional)?.body?.name ?? "Sem profissional" : undefined}
    create={create && (!professional || professional === "-" || selectedProfessional) ? (date,time) => create(date,time ?? availableSlots(date)[0],selectedProfessional,service) : undefined}
  />;
  return (
    <div className="interactive-calendar">{view !== "week" && filters}
      {view === "day" && <div className="agenda-week-strip" role="group" aria-label="Selecionar dia da semana">
        {week.map((day) => <button type="button" key={day} aria-pressed={day === reference} className="secondary" onClick={() => setReference(day)}>
          <span>{new Date(day + "T12:00:00").toLocaleDateString("pt-BR", { weekday: "short" })}</span>
          <strong>{day.slice(-2)}</strong>
        </button>)}
      </div>}
      <AgendaCalendar hours={hours} now={now} weekFilters={filters} slots={view === "week" ? weekSlots : availableSlots} bookSlot={view === "week" ? bookWeekSlot : create && ((date,time)=>create(date,time,selectedProfessional,service))}
        reference={reference}
        onReference={setReference}
        view={view}
        appointments={appointments}
        blockedDays={blockedDays}
        name={(index) => names[index]?.body?.name ?? "Cadastro indisponível"}
        create={create && ((date) => create(date, hours ? availableSlots(date)[0] : undefined, selectedProfessional,service))}
        edit={(a) => onAppointment(filtered[a.id].id)}
        previewMove={(a,date,time)=>previewMove?.(a.calendarId!,date+"T"+time) ?? ""}
        moveAppointment={moveAppointment && ((a, date, time) => moveAppointment(a.calendarId!, date + "T" + (time ?? a.start.slice(11, 16)),false,a.revision!))}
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
