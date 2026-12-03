import type { Appointment } from "./domain";
export function availableStarts(
  appointments: Appointment[],
  day: string,
  duration: number,
  opens: string,
  closes: string,
) {
  const from = new Date(`${day}T${opens}`).getTime(),
    to = new Date(`${day}T${closes}`).getTime(),
    length = duration * 60000;
  if (
    !Number.isFinite(from) ||
    !Number.isFinite(to) ||
    !Number.isFinite(length) ||
    length <= 0 ||
    to <= from
  )
    return [];
  const occupied = appointments
    .filter((a) => ["Agendado", "Confirmado"].includes(a.status))
    .map((a) => {
      const start = new Date(a.start).getTime();
      return [start, start + a.duration * 60000];
    });
  const slots: string[] = [];
  for (let start = from; start + length <= to; start += 15 * 60000) {
    if (!occupied.some(([a, b]) => a < start + length && b > start)) {
      const d = new Date(start);
      slots.push(
        `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`,
      );
    }
  }
  return slots;
}
