export type Period = { from: string; to: string };
export type SpecialDay = {
  from: string;
  to: string;
  label: string;
  periods: Period[];
};
export type Hours = {
  zone: string;
  gap: number;
  week: Period[][];
  exceptions: SpecialDay[];
};
export const weekdays = [
  "Segunda-feira",
  "Terça-feira",
  "Quarta-feira",
  "Quinta-feira",
  "Sexta-feira",
  "Sábado",
  "Domingo",
];
export const initialHours = (): Hours => ({
  zone: "America/Sao_Paulo",
  gap: 0,
  week: weekdays.map(() => [{ from: "09:00", to: "18:00" }]),
  exceptions: [],
});
export function minutes(time: string) {
  return Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
}
function validDate(value: string) {
  if (!/^\d{4}-\d\d-\d\d$/.test(value)) return false;
  const date = new Date(value + "T12:00:00Z");
  return Number.isFinite(+date) && date.toISOString().slice(0, 10) === value;
}
export function validateHours(hours: Hours) {
  try {
    new Intl.DateTimeFormat("pt-BR", { timeZone: hours.zone });
  } catch {
    return "Selecione um fuso horário válido.";
  }
  if (
    !hours.zone ||
    hours.week.length !== 7 ||
    !Number.isInteger(hours.gap) ||
    hours.gap < 0 ||
    hours.gap > 240
  )
    return "Revise o intervalo entre atendimentos (0 a 240 minutos).";
  const ordered = [...hours.exceptions].sort((a, b) =>
    a.from.localeCompare(b.from),
  );
  for (const [i, special] of ordered.entries()) {
    if (
      !special.label.trim() ||
      !validDate(special.from) ||
      !validDate(special.to) ||
      special.to < special.from ||
      (i && ordered[i - 1].to >= special.from)
    )
      return "Revise o nome e as datas das exceções. Os períodos não podem coincidir.";
  }
  for (const group of [...hours.week, ...ordered.map((e) => e.periods)]) {
    const sorted = [...group].sort((a, b) => a.from.localeCompare(b.from));
    for (const [i, p] of sorted.entries()) {
      if (
        ![p.from, p.to].every((v) => /^([01]\d|2[0-3]):[0-5]\d$/.test(v)) ||
        p.from >= p.to ||
        (i && sorted[i - 1].to > p.from)
      )
        return "Revise as faixas de funcionamento. Use horários crescentes e sem sobreposição.";
    }
  }
  return "";
}
export function scheduleFor(hours: Hours, date: string) {
  const special = hours.exceptions.find((e) => e.from <= date && date <= e.to);
  const periods =
    special?.periods ??
    hours.week[(new Date(date + "T12:00Z").getUTCDay() + 6) % 7] ??
    [];
  return {
    label: special?.label,
    periods: [...periods].sort((a, b) => a.from.localeCompare(b.from)),
  };
}
export function outsideHours(
  hours: Hours | undefined,
  start: string,
  duration: number,
) {
  if (!hours) return false;
  const begin = minutes(start.slice(11, 16));
  return !scheduleFor(hours, start.slice(0, 10)).periods.some(
    (p) => minutes(p.from) <= begin && begin + duration <= minutes(p.to),
  );
}
export function businessToday(hours?: Hours, now = new Date()) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: hours?.zone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}
export function suggestions(hours: Hours | undefined, date: string, duration = 60) {
  const spans = hours
    ? scheduleFor(hours, date).periods
    : [{ from: "08:00", to: "18:30" }];
  const result: string[] = [];
  for (const span of spans)
    for (let n = minutes(span.from); n + duration <= minutes(span.to); n += 30)
      result.push(
        String(Math.floor(n / 60)).padStart(2, "0") +
          ":" +
          String(n % 60).padStart(2, "0"),
      );
  return result;
}
export function hoursLabel(hours: Hours, date: string) {
  const { periods, label } = scheduleFor(hours, date);
  const times = periods.map((p) => p.from + "–" + p.to).join(" · ");
  return [label, times || "Fechado"].filter(Boolean).join(" · ");
}

type Scheduled = {
  id: string;
  start: string;
  duration: number;
  professional?: string;
  status?: string;
};
export function hoursConflicts(
  hours: Hours | undefined,
  bookings: Scheduled[],
) {
  const warnings = new Map<string, string>();
  if (!hours) return warnings;
  const latest = new Map<string, { end: number; id: string }>();
  for (const b of bookings
    .filter((b) =>
      ["Agendado", "Confirmado", "Em atendimento"].includes(b.status ?? ""),
    )
    .sort((a, b) => a.start.localeCompare(b.start))) {
    if (outsideHours(hours, b.start, b.duration))
      warnings.set(b.id, "Fora do expediente");
    const start = Date.parse(b.start + "Z"),
      end = start + (b.duration + hours.gap) * 60000;
    const staff = b.professional || "",
      previous = latest.get(staff);
    if (previous && previous.end > start) {
      for (const id of [previous.id, b.id])
        if (!warnings.has(id)) warnings.set(id, "Intervalo insuficiente");
    }
    if (!previous || end >= previous.end) latest.set(staff, { id: b.id, end });
  }
  return warnings;
}
export function scheduledRows(rows: import("./cloud-sync").Entity[]) {
  return rows.flatMap((r) =>
    r.collection === "bookings" && r.body?.start
      ? [
          {
            id: r.id,
            start: r.body.start,
            duration: r.body.duration ?? 60,
            professional: r.body.professional,
            status: r.body.status,
          },
        ]
      : [],
  );
}
