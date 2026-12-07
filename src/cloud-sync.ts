import type { CategoryCatalog } from "./CategorySettings";
import Dexie, { type Table } from "dexie";
import type { SupabaseClient } from "@supabase/supabase-js";
export type Command = {
  action: string;
  target: string;
  [key: string]: number | string | { item: string; quantity: number }[];
};
export type Entity = {
  collection:
    | "names"
    | "identity"
    | "bookings"
    | "sales"
    | "bills"
    | "items"
    | "moves"
    | "entries"
    | "audit"
    | "register";
  id: string;
  revision: number;
  body: {
    id?: number | string;
    name?: string;
    before?: {name?:string; amount?:number; date?:string};
    after?: {name?:string; amount?:number; date?:string};
    reason?:string;
    at?:string;
    action?:string;
    method?: string;
    displayName?: string;
    secondary?: string;
    birthday?:string;
    preferences?:string;
    contactAllowed?:boolean;
    returnDate?:string;
    phone?: string;
    email?: string;
    category?: string;
    catalog?: CategoryCatalog;
    hours?: import("./opening-hours").Hours;
    use?: string;
    brand?: string;
    origin?: string;
    notes?: string;
    price?: number;
    logo?: string | null;
    owner?: string;
    segment?: string;
    contact?: string;
    theme?: "light" | "dark";
    accent?: string;
    palette?: string;
    amount?: number;
    paid?: number;
    source?: string;
    status?: string;
    date?: string;
    due?: string;
    start?: string;
    cost?: number;
    service?: string;
    professional?: string;
    cancelled?: boolean;
    clientName?: string;
    client?: string;
    duration?: number;
    pricing?: { recipe: { item: string; quantity: number }[] };
    materialCost?: number;
    materialDate?: string;
    historicalAmount?: number;
    adjustments?: { date: string; revenue: number; cost: number }[];
    returned?: number;
    purchaseVariance?: number;
    model?: "visits"|"service"|"spend";
    reward?: string;
    rewardType?: string;
    threshold?: number;
    points?: number;
    spent?: number;
    products?:string[];
    services?: {item:string;quantity:number}[];
    useLimit?: number;
    days?:number;
    discounts?:boolean;
    packages?:boolean;
    type?: "combo" | "package";
    combo?: boolean;
    package?: boolean;
    loyalty?: boolean;
    resale?: boolean;
    contractId?: string;
    expires?: string;
    individual?: number;
    validDays?: number;
    together?:boolean;
    intervalDays?: number;
    discount?: number;
    contract?: {together?:boolean;duration?:number;type:"combo"|"package";name:string;lines:{item:string;name:string;quantity:number;price:number}[]};
    stockManaged?: boolean;
    disposable?: boolean;
    supplierName?: string;
    stockPurchase?: boolean;
    item?: string;
    lines?: {
      item: string;
      name: string;
      quantity: number;
      returned?: number;
    }[];
    parts?: { date: string; amount: number }[];
    description?: string;
    quantity?: number;
    minimum?: number;
    unit?: string;
    value?: number;
    state?: string;
    kind?: "bookingCredit" | "materialCorrection" | "pointEvent" | "pointLot" | "loyaltyRules" | "offer" | "features"
      | "removedClient" | "removedService"
      | "client"
      | "service"
      | "supplier"
      | "plan"
      | "goal"
      | "reserve"
      | "blockedDay"
      | "professional"
      | "openingHours";
  } | null;
};
export type Pending = {
  op: string;
  entity: Entity;
  command?: Command;
  time: number;
  conflict?: string;
};
export class CloudCache extends Dexie {
  records!: Table<Entity, [string, string]>;
  queue!: Table<Pending, string>;
  cursor!: Table<{ id: string; revision: number }, string>;
  constructor(url: string, user: string, workspace: string) {
    super("gestao-cloud:" + url + ":" + user + ":" + workspace);
    this.version(1).stores({
      records: "[collection+id],revision",
      queue: "op,time, &[entity.collection+entity.id]",
      cursor: "id",
    });
  }
  async enqueueCommand(command: Command) {
    const op = crypto.randomUUID();
    await this.transaction("rw",this.queue,async()=>{
      if (command.action === "reschedule" && await this.queue.filter(p=>!p.conflict && p.command?.action==="reschedule" && p.command.target===command.target).first()) {
        throw new Error("Já existe uma remarcação aguardando sincronização para este atendimento.");
      }
      await this.queue.add({
        op,
        entity: {
          collection: "entries",
          id: op,
          revision: 0,
          body: { name: command.action },
        },
        command,
        time: Date.now(),
      });
    });
    return op;
  }
  async enqueue(entity: Entity) {
    await this.queue.add({ entity, op: crypto.randomUUID(), time: Date.now() });
  }
}
export async function synchronize(
  client: SupabaseClient,
  db: CloudCache,
  workspace: string,
  signal: AbortSignal,
) {
  for (const pending of await db.queue.orderBy("time").toArray()) {
    signal.throwIfAborted();
    if (pending.conflict) continue;
    const e = pending.entity;
    const result = pending.command
      ? await client
          .rpc(
            pending.command.action === "reschedule"
              ? "gl_reschedule"
              : ["entryEdit","entryDelete","expenseEdit","expenseDelete"].includes(pending.command.action) ? "gl_correct_finance"
              : ["redeem","pointsAdjust","loyaltyRules"].includes(pending.command.action) ? "gl_loyalty"
              : ["features","offer","contract","contractCancel"].includes(pending.command.action) ? "gl_offer"
              : ["stockCreate","stockEdit","stockRestock","stockWithdraw","stockDelete"].includes(pending.command.action) ? "gl_stock"
              : pending.command.action === "purchaseReturn" ? "gl_purchase_return"
              : ["bookingDelete", "bookingEdit", "completedEdit", "completedDelete", "completedReopen", "completedReconcile"].includes(pending.command.action) ? "gl_booking_record" : "gl_finance",
            {
              w: workspace,
              op: pending.op,
              cmd: pending.command,
            },
          )
          .abortSignal(signal)
      : await client
          .rpc("gl_edit", {
            p_workspace: workspace,
            p_operation: pending.op,
            p_collection: e.collection,
            p_key: e.id,
            p_expected: e.revision,
            p_body: e.body,
          })
          .abortSignal(signal);
    signal.throwIfAborted();
    if (result.error) {
      if (result.error.code.startsWith("22") || ["23505","23514","40001", "P0001", "P0002", "42501"].includes(result.error.code)) {
        await db.queue.update(pending.op, { conflict: result.error.message });
        continue;
      }
      throw new Error(result.error.message);
    }
    await db.queue.delete(pending.op);
  }
  let revision = (await db.cursor.get("remote"))?.revision ?? 0;
  while (true) {
    const response = await client
      .from("gl_record")
      .select("collection,id,revision,body")
      .eq("workspace", workspace)
      .gt("revision", revision)
      .order("revision")
      .limit(100)
      .abortSignal(signal);
    signal.throwIfAborted();
    if (response.error) throw new Error(response.error.message);
    const batch = response.data as Entity[];
    if (batch.length === 0) break;
    revision = batch[batch.length - 1].revision;
    await db.transaction("rw", db.records, db.cursor, async () => {
      for (const e of batch) {
        const current = await db.records.get([e.collection, e.id]);
        if (!current || current.revision < e.revision) await db.records.put(e);
      }
      const last = await db.cursor.get("remote");
      await db.cursor.put({
        id: "remote",
        revision: Math.max(revision, last?.revision ?? 0),
      });
    });
    if (batch.length < 100) break;
  }
}
