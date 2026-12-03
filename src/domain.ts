export type RecordData = {
  id: number;
  kind: string;
  active: number;
  data: { name: string; [key: string]: string | number | null };
};
export type Visit = {
  hidden?: number;
  id: number;
  client_id: number;
  service_id: number;
  date: string;
  price: number;
  discount: number;
  cost: number;
  cost_incomplete?: number;
  service_name: string;
  notes: string;
  cancelled: number;
  appointment_id: number | null;
};
export type Payment = {
  id: number;
  visit_id: number | null;
  appointment_id: number | null;
  date: string;
  amount: number;
  fee: number;
  method: string;
  reversed: number;
};
export type Expense = {
  id: number;
  date: string;
  due: string;
  description: string;
  category: string;
  amount: number;
  paid: number;
  paid_date: string | null;
  kind: string;
  cancelled: number;
  supplier_name?: string | null;
  payment_method?: string | null;
  notes?: string | null;
};
export type Appointment = {
  id: number;
  client_id: number;
  service_id: number;
  start: string;
  duration: number;
  price: number;
  status: string;
  notes: string;
};
export type Movement = {
  id: number;
  material_id: number;
  visit_id: number | null;
  date: string;
  quantity: number;
  unit_cost: number;
  reason: string;
  purchase_id: number | null;
  reverses_id?: number | null;
  hidden?: number;
  cost_known?: number;
};
export type Snapshot = {
  agenda_days?: { day: string; reason: string | null }[];
  records: RecordData[];
  visits: Visit[];
  payments: Payment[];
  expenses: Expense[];
  appointments: Appointment[];
  movements: Movement[];
  consumptions: {
    id: number;
    visit_id: number;
    material_id: number;
    quantity: number;
    unit_cost: number;
    cost: number;
    cost_known?: number;
  }[];
  audit: { id: number; date: string; action: string; data: unknown }[];
  settings: {
    salon: string;
    goal: number;
    lock_minutes: number;
    simultaneous: number;
    retention: number;
    onboarding_complete?: number;
    onboarding_deferred?: number;
  };
};
export const money = (n: number) =>
  new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(
    n / 100,
  );
export const costMoney = (n: number | null) =>
  n === null ? "Custo não informado" : money(n);
export const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
export function cents(value: string): number {
  const normalized = value
    .trim()
    .replace(/R\$\s?/g, "")
    .replace(/\./g, "")
    .replace(",", ".");
  if (!/^\d+(\.\d{1,2})?$/.test(normalized))
    throw new Error("Informe um valor como 120,50.");
  const n = Math.round(Number(normalized) * 100);
  if (!Number.isSafeInteger(n) || n > 1e12)
    throw new Error("Valor muito alto.");
  return n;
}
export const decimal = (n: number) => (n / 100).toFixed(2).replace(".", ",");
export function phoneMask(value: string) {
  const d = value.replace(/\D/g, "").slice(0, 11);
  if (d.length <= 2) return d;
  return `(${d.slice(0, 2)}) ${d.length > 10 ? d.slice(2, 7) : d.slice(2, 6)}${d.length > 6 ? "-" + (d.length > 10 ? d.slice(7) : d.slice(6)) : ""}`;
}
export function quantity(v: string) {
  if (!/^\d+([,.]\d{1,3})?$/.test(v))
    throw new Error("Use uma quantidade positiva com até 3 casas decimais.");
  return Math.round(Number(v.replace(",", ".")) * 1000);
}
export const within = (d: string, from: string, to: string) =>
  d.slice(0, 10) >= from && d.slice(0, 10) <= to;
export const methods = [
  "Pix",
  "Dinheiro",
  "Crédito",
  "Débito",
  "Transferência",
  "Outros",
];
