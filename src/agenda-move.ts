import type { Entity } from "./cloud-sync";
import { outsideHours } from "./opening-hours";

export function moveIssue(records: Entity[], row: Entity, start: string) {
  const b = row.body;
  if (!b || !["Agendado","Confirmado"].includes(b.status ?? "")) return "Este atendimento já não pode ser remarcado.";
  const day = start.slice(0,10);
  const hours = records.find(r => r.collection === "register" && r.id === "opening-hours")?.body?.hours;
  const contract = b.contractId && records.find(r => r.collection === "sales" && r.id === b.contractId)?.body;
  if (contract && ((contract.date && day < contract.date) || (contract.expires && day > contract.expires))) return "Data fora da vigência do contrato.";
  const from = Date.parse(start.slice(0,16)+"Z");
  const duration = b.duration ?? 60;
  const gap = hours?.gap ?? 0;
  if (!Number.isFinite(from)) return "Selecione uma data e um horário.";
  const lastDay = new Date(from + duration*60000 - 1).toISOString().slice(0,10);
  if (records.some(r => r.collection === "register" && r.body?.kind === "blockedDay" && r.body.date && r.body.date >= day && r.body.date <= lastDay && r.body.state === "active")) return "Dia bloqueado.";
  if (records.some(r => {
    const other = r.body;
    if (r.collection !== "bookings" || r.id === row.id || !other?.start ||
        !["Agendado","Confirmado","Em atendimento"].includes(other.status ?? "") ||
        (other.professional || "") !== (b.professional || "")) return false;
    const at = Date.parse(other.start.slice(0,16)+"Z");
    return from < at + ((other.duration ?? 60)+gap)*60000 && at < from+(duration+gap)*60000;
  })) return "Horário ocupado ou intervalo insuficiente.";
  return outsideHours(hours,start,duration) ? "Fora do expediente" : "";
}
