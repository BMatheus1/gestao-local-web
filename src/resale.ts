import type { Entity } from "./cloud-sync";

export function isMerchandiseSale(row: Entity) {
  return row.collection === "sales" && !!row.body && !row.body.contract && row.body.kind !== "bookingCredit";
}

export function resaleEnabled(records: readonly Entity[]) {
  const preference = records.find(row => row.collection === "register" && row.id === "features")?.body?.resale;
  if (typeof preference === "boolean") return preference;
  return records.some(row => {
    if (isMerchandiseSale(row)) return true;
    if (row.collection !== "items" || !row.body || row.body.state === "archived" || row.body.stockManaged) return false;
    return ["Uso misto", "Revenda"].includes(row.body.use ?? "") || (!row.body.use?.trim() && (row.body.price ?? 0) > 0);
  });
}
