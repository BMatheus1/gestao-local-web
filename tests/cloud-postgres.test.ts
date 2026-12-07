import "fake-indexeddb/auto";
import { CloudCache, synchronize } from "../src/cloud-sync";
import type { SupabaseClient } from "@supabase/supabase-js";
import { beforeAll, afterAll, it, expect } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readdir, readFile } from "node:fs/promises";
const db = new PGlite();
const user = crypto.randomUUID(),
  other = crypto.randomUUID(),
  w = crypto.randomUUID(),
  foreign = crypto.randomUUID();
async function login(role: string, id: string) {
  await db.exec("reset role");
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [id]);
  await db.exec("set role " + role);
}
async function finance(
  command: Record<string, unknown>,
  op = crypto.randomUUID(),
) {
  const { rows } = await db.query<{ revision: number }>(
    "select public.gl_finance($1,$2,$3) revision",
    [w, op, JSON.stringify(command)],
  );
  return rows[0].revision;
}
beforeAll(async () => {
  await db.exec(
    "create role anon;create role authenticated;create schema auth;create table auth.users(id uuid primary key);create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;grant usage on schema auth to authenticated;",
  );
  for (const file of (await readdir("supabase/migrations")).filter(name => name.endsWith(".sql")).sort())
    await db.exec(await readFile("supabase/migrations/" + file, "utf8"));
  await db.query("insert into auth.users values($1),($2)", [user, other]);
  await db.query(
    "insert into gl_workspace(id,name) values($1,'Loja A'),($2,'Loja B')",
    [w, foreign],
  );
  await db.query(
    "insert into gl_membership values($1,$2,'owner'),($3,$4,'reader')",
    [w, user, foreign, other],
  );
}, 90000);
afterAll(() => db.close());
it("isola dois estabelecimentos, bloqueia escrita direta e reautorização pelo leitor", async () => {
  await login("anon", "");
  await expect(db.query("select * from gl_record")).rejects.toThrow();
  await login("authenticated", other);
  expect((await db.query("select id from gl_workspace")).rows).toEqual([
    { id: foreign },
  ]);
  await expect(
    db.query("update gl_membership set role='owner'"),
  ).rejects.toThrow();
  await expect(
    finance({
      action: "item",
      name: "Item",
      amount: 100,
      target: crypto.randomUUID(),
    }),
  ).rejects.toThrow("Acesso");
  await login("authenticated", user);
  await expect(db.query("delete from gl_record")).rejects.toThrow();
});
it("valida sinal, conclusão, reenvio e concorrência lógica no servidor", async () => {
  await login("authenticated", user);
  const target = crypto.randomUUID(),
    base = await finance({
      action: "booking",
      target,
      name: "Consulta",
      amount: 15000,
    });
  const signal = {
      action: "payment",
      target,
      collection: "bookings",
      amount: 5000,
      expected: base,
    },
    id = crypto.randomUUID();
  const revision = await finance(signal, id);
  expect(await finance(signal, id)).toBe(revision);
  await expect(finance(signal)).rejects.toThrow("Conflito");
  const done = await finance({
    action: "status",
    collection: "bookings",
    target,
    expected: revision,
    status: "Concluído",
  });
  await finance({ ...signal, amount: 10000, expected: done });
  const { rows } = await db.query(
    "select body from gl_record where collection='bookings' and id=$1",
    [target],
  );
  expect(rows[0].body).toMatchObject({
    amount: 15000,
    paid: 15000,
    status: "Concluído",
  });
});
it("preserva custo histórico, impede sobrevenda e contabiliza o caixa uma vez", async () => {
  const item = crypto.randomUUID();
  await finance({
    action: "item",
    target: item,
    name: "Produto",
    amount: 1000,
  });
  const buy = crypto.randomUUID(),
    sale = crypto.randomUUID();
  await finance(
    { action: "buy", target: item, amount: 6000, quantity: 20000, paid: 6000 },
    buy,
  );
  const cmd = { action: "sell", target: item, quantity: 5000, paid: 5000 };
  await finance(cmd, sale);
  await finance(cmd, sale);
  await expect(finance({ ...cmd, quantity: 16000 })).rejects.toThrow("Estoque");
  const { rows } = await db.query(
    "select collection,body from gl_record where id in ($1,$2,$3)",
    [item, buy, sale],
  );
  expect(rows.find((r) => r.collection === "items")?.body).toMatchObject({
    quantity: 15000,
    value: 4500,
  });
  expect(rows.find((r) => r.collection === "sales")?.body).toMatchObject({
    amount: 5000,
    cost: 1500,
  });
  const cash = rows
    .filter((r) => r.collection === "entries")
    .reduce(
      (v, r) => v + (r.body.source === "bills" ? -1 : 1) * r.body.amount,
      0,
    );
  expect(cash).toBe(-1000);
});
it("mantém exclusão sob reenvio antigo e rejeita alteração no outro estabelecimento", async () => {
  const id = crypto.randomUUID();
  const edit = (workspace: string, rev: number, body: unknown) =>
    db.query("select gl_edit($1,$2,$3,$4,$5,$6) as revision", [
      workspace,
      crypto.randomUUID(),
      "names",
      id,
      rev,
      body === null ? null : JSON.stringify(body),
    ]);
  const body = { kind: "client", name: "Cliente" };
  const first = await edit(w, 0, body);
  await edit(w, Number(first.rows[0].revision), null);
  await expect(edit(w, 0, body)).rejects.toThrow("Conflito");
  await expect(edit(foreign, 0, body)).rejects.toThrow("Acesso");
  await login("authenticated", other);
  expect(
    (await db.query("select * from gl_record where workspace=$1", [w])).rows,
  ).toHaveLength(0);
});
it("rejeita transferência parcial e restaura apenas cópia autêntica sobre revisão confirmada", async () => {
  const ws = crypto.randomUUID(),
    op = crypto.randomUUID();
  await login("authenticated", user);
  await db.exec("reset role");
  await db.query("insert into gl_workspace(id,name) values($1,'Teste')", [ws]);
  await db.query("insert into gl_membership values($1,$2,'owner')", [ws, user]);
  await login("authenticated", user);
  const snap = {
    version: 2,
    identity: { id: ws, name: "Teste" },
    data: Object.fromEntries(
      [
        "names",
        "bookings",
        "sales",
        "entries",
        "moves",
        "items",
        "register",
        "audit",
        "bills",
      ].map((k) => [k, []]),
    ),
  };
  async function transfer(input: unknown) {
    return (
      await db.query("select gl_bootstrap($1,$2,$3) r", [
        ws,
        op,
        JSON.stringify(input),
      ])
    ).rows[0].r;
  }
  await expect(
    transfer({
      ...snap,
      data: { ...snap.data, items: [{ workspace: ws, id: "bad" }] },
    }),
  ).rejects.toThrow();
  expect(await transfer(snap)).toBe(await transfer(snap));
  const backup = (await db.query("select gl_backup($1) b", [ws])).rows[0].b;
  const current = (
    await db.query("select gl_edit($1,$2,'identity',$3,$4,$5) r", [
      ws,
      crypto.randomUUID(),
      ws,
      backup.revision,
      JSON.stringify({ name: "Novo" }),
    ])
  ).rows[0].r;
  const apply = (b: unknown, r: number) =>
    db.query("select gl_restore($1,$2,$3)", [ws, r, JSON.stringify(b)]);
  await expect(apply(backup, backup.revision)).rejects.toThrow("revisão");
  await expect(apply({ ...backup, name: "Outro" }, current)).rejects.toThrow(
    "Cópia",
  );
  await apply(backup, current);
  expect(
    (await db.query("select name from gl_workspace where id=$1", [ws])).rows[0]
      .name,
  ).toBe("Teste");
});
it("impede alteração abaixo do sinal, arquivamento com saldo e cobrança offline após cancelamento", async () => {
  await login("authenticated", user);
  const target = crypto.randomUUID(),
    created = await finance({
      action: "booking",
      target,
      name: "Horário",
      amount: 15000,
    });
  const base = { collection: "bookings", target };
  const paid = await finance({
    ...base,
    action: "payment",
    amount: 5000,
    expected: created,
  });
  await expect(
    finance({ ...base, action: "amend", amount: 2500, expected: paid }),
  ).rejects.toThrow("saldo");
  await expect(
    finance({ ...base, action: "archive", expected: paid }),
  ).rejects.toThrow("Estorne");
  const cancelled = await finance({
    ...base,
    action: "status",
    status: "Cancelado",
    expected: paid,
  });
  await expect(
    finance({ ...base, action: "payment", amount: 10000, expected: paid }),
  ).rejects.toThrow("Conflito");
  const refund = await finance({
    ...base,
    action: "payment",
    amount: -5000,
    expected: cancelled,
  });
  const archived = await finance({
    ...base,
    action: "archive",
    expected: refund,
  });
  await expect(
    finance({
      ...base,
      action: "status",
      status: "Confirmado",
      expected: archived,
    }),
  ).rejects.toThrow("arquivado");
});
it("concilia duas filas de dispositivos com o banco após reconectar", async () => {
  await login("authenticated", user);
  const web = new CloudCache("teste-desktop", user, w),
    mobile = new CloudCache("teste-telefone", user, w);
  const signal = new AbortController().signal;
  function transport(connected: boolean) {
    return {
      rpc: (fn: string, a: { w: string; op: string; cmd: object }) => ({
        abortSignal: async () => {
          if (!connected) throw Error("Offline");
          try {
            const sql = fn === "gl_booking_record" ? "select gl_booking_record($1,$2,$3)" : "select gl_finance($1,$2,$3)";
            await db.query(sql, [
              a.w,
              a.op,
              JSON.stringify(a.cmd),
            ]);
            return { error: null };
          } catch (error) {
            return { error };
          }
        },
      }),
      from: () => {
        let after = 0;
        const query = {
          select: () => query,
          eq: () => query,
          gt: (_k: string, n: number) => {
            after = n;
            return query;
          },
          order: () => query,
          limit: () => query,
          abortSignal: async () => ({
            data: (
              await db.query(
                "select collection,id,revision,body from gl_record where workspace=$1 and revision>$2 order by revision limit 100",
                [w, after],
              )
            ).rows,
            error: null,
          }),
        };
        return query;
      },
    } as unknown as SupabaseClient;
  }
  const sync = (cache: CloudCache, connected = true) =>
    synchronize(transport(connected), cache, w, signal);
  const priorSettings=(await db.query<{s:object}>("select gl_backup($1) s",[w])).rows[0].s;
  const timetable={zone:"America/Sao_Paulo",gap:0,week:Array(7).fill([{from:"08:00",to:"18:00"}]),exceptions:[]};
  await web.enqueueCommand({action:"openingHours",target:"opening-hours",expected:0,settings:JSON.stringify(timetable)});
  await sync(web);await sync(mobile);
  expect((await mobile.records.get(["register","opening-hours"]))?.body?.hours).toEqual(timetable);
  await db.query("select gl_restore($1,(select revision from gl_workspace where id=$1),$2)",[w,JSON.stringify(priorSettings)]);
  const target = crypto.randomUUID();
  await web.enqueueCommand({
    action: "booking",
    target,
    name: "Agenda compartilhada",
    amount: 15000,
  });
  await sync(web);
  await sync(mobile);
  const first = await web.records.get(["bookings", target]);
  const deposit = {
    action: "payment",
    target,
    collection: "bookings",
    amount: 5000,
    expected: first!.revision,
  };
  await mobile.enqueueCommand(deposit);
  await expect(sync(mobile, false)).rejects.toThrow("Offline");
  await web.enqueueCommand(deposit);
  await sync(web);
  await sync(mobile);
  expect((await mobile.queue.toArray())[0]?.conflict).toMatch(/revisão/);
  const posted = await mobile.records.get(["bookings", target]);
  expect(posted?.body?.paid).toBe(5000);
  await mobile.enqueueCommand({
    action: "status",
    target,
    collection: "bookings",
    status: "Concluído",
    expected: posted!.revision,
  });
  await sync(mobile);
  await sync(web);
  const complete = await web.records.get(["bookings", target]);
  await web.enqueueCommand({
    ...deposit,
    expected: complete!.revision,
    amount: 10000,
  });
  await sync(web);
  await sync(mobile);
  expect((await mobile.records.get(["bookings", target]))?.body).toMatchObject({
    amount: 15000,
    paid: 15000,
  });
  // A separate mistaken appointment starts on one device and is removed on the other.
  const mistaken = crypto.randomUUID();
  await web.enqueueCommand({action: "booking", target: mistaken, name: "Duplicado", amount: 100});
  await sync(web);
  await sync(mobile);
  const wrong = await mobile.records.get(["bookings", mistaken]);
  await mobile.enqueueCommand({action: "bookingDelete", target: mistaken, expected: wrong!.revision});
  await expect(sync(mobile, false)).rejects.toThrow("Offline");
  await sync(mobile);
  await sync(web);
  expect((await web.records.get(["bookings", mistaken]))?.body).toBeNull();
  const product = crypto.randomUUID();
  await web.enqueueCommand({
    action: "item",
    target: product,
    name: "Estoque compartilhado",
    amount: 1000,
  });
  await sync(web);
  await web.enqueueCommand({
    action: "buy",
    target: product,
    amount: 6000,
    quantity: 20000,
    paid: 6000,
  });
  await sync(web);
  await sync(mobile);
  await mobile.enqueueCommand({
    action: "sell",
    target: product,
    quantity: 5000,
    paid: 5000,
  });
  await sync(mobile);
  await sync(web);
  expect((await web.records.get(["items", product]))?.body).toMatchObject({
    quantity: 15000,
    value: 4500,
  });
  await Promise.all([web.delete(), mobile.delete()]);
});
it("reconcilia carrinho, parcelas, devolução pelo custo histórico e repetição", async () => {
  await login("authenticated", user);
  const targets = [crypto.randomUUID(), crypto.randomUUID()];
  for (const target of targets) {
    await finance({ action: "item", target, name: "Produto", amount: 1000 });
    await finance({
      action: "buy",
      target,
      amount: 6000,
      quantity: 20000,
      paid: 0,
    });
  }
  const sale = crypto.randomUUID();
  await finance(
    {
      action: "cart",
      target: sale,
      count: 3,
      discount: 100,
      paid: 0,
      lines: targets.map((item) => ({ item, quantity: 5000 })),
    },
    sale,
  );
  async function record(collection: string, id: string) {
    return (
      await db.query(
        "select revision,body from gl_record where workspace=$1 and collection=$2 and id=$3",
        [w, collection, id],
      )
    ).rows[0];
  }
  const invoice = await record("sales", sale);
  expect(invoice.body.amount).toBe(9900);
  expect(invoice.body.parts.map((p: { amount: number }) => p.amount)).toEqual([
    3300, 3300, 3300,
  ]);
  const op = crypto.randomUUID(),
    cmd = {
      action: "return",
      target: sale,
      item: targets[0],
      quantity: 2000,
      allowance: 2000,
      expected: invoice.revision,
    };
  await finance(cmd, op);
  await finance(cmd, op);
  expect((await record("items", targets[0])).body).toMatchObject({
    value: 5100,
    quantity: 17000,
  });
  const adjusted = await record("sales", sale);
  expect(adjusted.body).toMatchObject({ amount: 7900, historicalAmount: 9900 });
  expect(adjusted.body.adjustments[0]).toMatchObject({
    cost: -600,
    revenue: -2000,
  });
  await expect(
    finance({ ...cmd, quantity: 4000, expected: adjusted.revision }),
  ).rejects.toThrow("Devolução");
});
it("consome a ficha confirmada exatamente uma vez e preserva o custo histórico", async () => {
  await login("authenticated", user);
  const client = crypto.randomUUID(),
    service = crypto.randomUUID(),
    item = crypto.randomUUID(),
    booking = crypto.randomUUID();
  async function name(id: string, kind: string) {
    return (
      await db.query("select gl_edit($1,$2,'names',$3,0,$4) as r", [
        w,
        crypto.randomUUID(),
        id,
        JSON.stringify({ kind, name: "Exemplo" }),
      ])
    ).rows[0].r;
  }
  await name(client, "client");
  const base = await name(service, "service");
  await finance({
    action: "item",
    target: item,
    name: "Material",
    amount: 1000,
  });
  await finance({ action: "buy", target: item, amount: 6000, quantity: 20000 });
  await finance({
    action: "recipe",
    target: service,
    expected: base,
    lines: [{ item, quantity: 5000 }],
  });
  const created = await finance({
    action: "booking",
    target: booking,
    client,
    service,
    duration: 30,
    start: "2026-12-10T10:00",
    name: "Atendimento",
    amount: 15000,
  });
  const completed = await finance({
    action: "status",
    collection: "bookings",
    target: booking,
    status: "Concluído",
    expected: created,
  });
  const revision = (
    await db.query(
      "select revision from gl_record where workspace=$1 and collection='names' and id=$2",
      [w, service],
    )
  ).rows[0].revision;
  const command = {
      action: "consume",
      target: booking,
      expected: completed,
      serviceRevision: revision,
    },
    id = crypto.randomUUID();
  const result = await finance(command, id);
  expect(await finance(command, id)).toBe(result);
  await expect(finance({ ...command, expected: result })).rejects.toThrow(
    "Consumo",
  );
  expect(
    (
      await db.query(
        "select body from gl_record where workspace=$1 and collection='bookings' and id=$2",
        [w, booking],
      )
    ).rows[0].body.materialCost,
  ).toBe(1500);
});
it("remarca uma consulta com sinal, mantém uma única entrada e rejeita interseção e revisão antiga", async () => {
  await login("authenticated", user);
  const target = crypto.randomUUID(),
    otherBooking = crypto.randomUUID();
  const first = await finance({
    action: "booking",
    target,
    name: "Procedimento",
    amount: 15000,
  });
  const paid = await finance({
    action: "payment",
    target,
    collection: "bookings",
    amount: 5000,
    expected: first,
  });
  const second = await finance({
    action: "booking",
    target: otherBooking,
    name: "Outro horário",
    amount: 20000,
  });
  const command = {
    action: "reschedule",
    target,
    expected: paid,
    start: "2032-02-14T13:30",
    duration: 60,
  };
  async function reschedule(cmd: object, op = crypto.randomUUID()) {
    return (
      await db.query("select public.gl_reschedule($1,$2,$3) revision", [
        w,
        op,
        JSON.stringify(cmd),
      ])
    ).rows[0].revision;
  }
  const op = crypto.randomUUID(),
    revision = await reschedule(command, op);
  expect(await reschedule(command, op)).toBe(revision);
  await expect(reschedule(command)).rejects.toThrow("Conflito");
  await expect(
    reschedule({
      ...command,
      target: otherBooking,
      expected: second,
      start: "2032-02-14T14:00",
    }),
  ).rejects.toThrow("Horário ocupado");
  const current = (
    await db.query(
      "select body from gl_record where workspace=$1 and collection='bookings' and id=$2",
      [w, target],
    )
  ).rows[0].body;
  expect(current).toMatchObject({
    start: command.start,
    duration: 60,
    paid: 5000,
    amount: 15000,
  });
  const entries = await db.query(
    "select body from gl_record where workspace=$1 and collection='entries' and body->>'origin'=$2",
    [w, target],
  );
  expect(entries.rows).toHaveLength(1);
  await login("authenticated", other);
  await expect(reschedule(command)).rejects.toThrow("Acesso");
});
it("salva metadados do catálogo sem permitir sobrescrever campos internos", async () => {
  await login("authenticated", user);
  const id = crypto.randomUUID(),
    body = {
      kind: "service",
      name: "Hidratação",
      category: "Cabelo",
      duration: 45,
      price: 12000,
      cost: 2000,
      pricing: { recipe: ["inválida"] },
    };
  await db.query("select gl_edit($1,$2,'names',$3,0,$4)", [
    w,
    crypto.randomUUID(),
    id,
    JSON.stringify(body),
  ]);
  const stored = (
    await db.query(
      "select body from gl_record where workspace=$1 and collection='names' and id=$2",
      [w, id],
    )
  ).rows[0].body;
  expect(stored).toMatchObject({
    category: "Cabelo",
    duration: 45,
    price: 12000,
    cost: 2000,
  });
  expect(stored).not.toHaveProperty("pricing");
});

it("arquiva produto sem movimento e cancela despesa avulsa preservando o histórico", async () => {
  await login("authenticated", user);
  const item = crypto.randomUUID(),
    expense = crypto.randomUUID();
  const product = await finance({
    action: "item",
    target: item,
    name: "Sérum",
    category: "Facial",
    use: "Revenda",
    amount: 1000,
  });
  const edited = await finance({
    action: "itemEdit",
    target: item,
    expected: product,
    name: "Sérum suave",
    amount: 1300,
  });
  await finance({ action: "itemArchive", target: item, expected: edited });
  await expect(
    finance({ action: "buy", target: item, amount: 6000, quantity: 2000 }),
  ).rejects.toThrow("arquivado");
  const bill = await finance({
    action: "expense",
    target: expense,
    name: "Decoração",
    category: "Melhorias",
    amount: 5000,
  });
  await finance({ action: "expenseCancel", target: expense, expected: bill });
  const stored = (
    await db.query(
      "select body from gl_record where workspace=$1 and collection='bills' and id=$2",
      [w, expense],
    )
  ).rows[0].body;
  expect(stored).toMatchObject({
    status: "Cancelado",
    category: "Melhorias",
    amount: 5000,
    paid: 0,
  });
});

it("separa agendas por profissional e protege vínculos ativos", async () => {
  await login("authenticated", user);
  const client = crypto.randomUUID(), service = crypto.randomUUID();
  for (const [id, kind] of [[client, "client"], [service, "service"]])
    await db.query("select gl_edit($1,$2,'names',$3,0,$4)", [
      w, crypto.randomUUID(), id, JSON.stringify({ kind, name: id }),
    ]);
  const first = crypto.randomUUID(), second = crypto.randomUUID();
  const staff = { action: "register", kind: "professional", amount: 0, state: "active", expected: 0 };
  const firstRevision = await finance({ ...staff, target: first, name: "Alice" });
  await finance({ ...staff, target: second, name: "Bia" });
  const booking = {
    action: "booking", client, service, amount: 15000, duration: 60,
    start: "2036-01-02T14:00", name: "Consulta",
  };
  await finance({ ...booking, target: crypto.randomUUID(), professional: first });
  const target = crypto.randomUUID();
  const expected = await finance({ ...booking, target, professional: second });
  await expect(finance({ ...booking, target: crypto.randomUUID(), professional: first })).rejects.toThrow("Horário ocupado");
  await expect(finance({ ...booking, target: crypto.randomUUID(), professional: crypto.randomUUID() })).rejects.toThrow("Profissional indisponível");
  await expect(finance({ ...staff, target: first, expected: firstRevision, name: "Alice", state: "archived" })).rejects.toThrow("atendimentos ativos");
  await finance({ ...staff, kind: "blockedDay", target: crypto.randomUUID(), name: "Fechado", date: "2036-01-03" });
  await expect(finance({ ...booking, target: crypto.randomUUID(), professional: second, start: "2036-01-02T23:30" })).rejects.toThrow("Dia bloqueado");
  const move = { action: "reschedule", target, expected, start: booking.start, duration: 60 };
  const reschedule = (professional: string) => db.query("select gl_reschedule($1,$2,$3)", [
    w, crypto.randomUUID(), JSON.stringify({ ...move, professional }),
  ]);
  await expect(reschedule(first)).rejects.toThrow("Horário ocupado");
  await reschedule("");
  const { rows } = await db.query("select body from gl_record where workspace=$1 and collection='bookings' and id=$2", [w, target]);
  expect(rows[0].body).not.toHaveProperty("professional");
});

it("cancela venda com devolução anterior e estorna apenas o saldo pago", async () => {
  await login("authenticated", user);
  const a = crypto.randomUUID(), b = crypto.randomUUID();
  for (const item of [a, b]) {
    await finance({ action: "item", target: item, amount: 1000, name: item, unit: "un" });
    await finance({ action: "buy", target: item, quantity: 10000, amount: 5000, paid: 0 });
  }
  const sale = crypto.randomUUID();
  await finance({
    action: "cart", target: sale, lines: [{ item: a, quantity: 3000 }, { item: b, quantity: 2000 }],
    discount: 0, paid: 2300, due: "2020-01-05", date: "2020-01-04",
  }, sale);
  const [saleRecord] = (await db.query<{revision: number}>(
    "select revision from gl_record where workspace=$1 and collection='sales' and id=$2", [w, sale],
  )).rows;
  const order = saleRecord.revision;
  const part = await finance({
    action: "return", target: sale, item: a, quantity: 1000, allowance: 1000, expected: order, date: "2020-01-05",
  });
  const afterRefund = await finance({
    action: "payment", collection: "sales", target: sale, amount: -700, expected: part, date: "2020-01-05",
  });
  const cancel = { action: "saleCancel", target: sale, expected: afterRefund, date: "2020-01-06" };
  await expect(finance({ ...cancel, expected: order })).rejects.toThrow("Conflito");
  const operation = crypto.randomUUID();
  const revision = await finance(cancel, operation);
  expect(await finance(cancel, operation)).toBe(revision);
  await expect(finance({ ...cancel, expected: revision })).rejects.toThrow("já cancelada");
  const products = await db.query("select body from gl_record where workspace=$1 and collection='items' and id in ($2,$3)", [w, a, b]);
  for (const product of products.rows)
    expect(product.body).toMatchObject({ quantity: 10000, value: 5000 });
  const result = await db.query("select body from gl_record where workspace=$1 and collection='sales' and id=$2", [w, sale]);
  expect(result.rows[0].body).toMatchObject({
    amount: 0, paid: 0, status: "Cancelado", historicalAmount: 5000,
    adjustments: [{ cost: -500, revenue: -1000 }, { cost: -2000, revenue: -4000 }],
  });
  const entries = await db.query("select (body->>'amount')::int amount from gl_record where workspace=$1 and collection='entries' and body->>'origin'=$2 order by revision", [w, sale]);
  expect(entries.rows).toEqual([{ amount: 2300 }, { amount: -700 }, { amount: -1600 }]);
  const restocks = await db.query("select body from gl_record where workspace=$1 and collection='moves' and id like $2", [w, operation + ":%"]);
  expect(restocks.rows).toHaveLength(2);
});

it("desmarca com sinal, libera a vaga e protege o histórico mesmo após estorno", async () => {
  await login("authenticated", user);
  const book = async () => {
    const target = crypto.randomUUID();
    const expected = await finance({ action: "booking", target, name: "Teste de agenda", amount: 15000 });
    const { rows } = await db.query<{revision:number}>("select gl_reschedule($1,$2,$3)", [w, crypto.randomUUID(), JSON.stringify({
      action:"reschedule", target, expected, start:"2038-03-09T09:00", duration:60
    })]);
    expect(rows).toHaveLength(1);
    const row = await db.query<{revision:number}>("select revision from gl_record where workspace=$1 and collection='bookings' and id=$2",[w,target]);
    return {target, expected:row.rows[0].revision, collection:"bookings"};
  };
  const first = await book();
  const paid = await finance({...first, action:"payment", amount:5000});
  const cancelled = await finance({...first, expected:paid, action:"status", status:"Cancelado"});
  const next = await book();
  const change = async (cmd: object, op = crypto.randomUUID()) =>
    (await db.query<{rev:number}>("select gl_booking_record($1,$2,$3) rev",[w,op,JSON.stringify(cmd)])).rows[0].rev;
  await expect(change({...first, expected:cancelled, action:"bookingDelete"})).rejects.toThrow("protegido");
  const refunded = await finance({...first, expected:cancelled, action:"payment", amount:-5000});
  await expect(change({...first, expected:refunded, action:"bookingDelete"})).rejects.toThrow("protegido");
  const revision = await change({...next, action:"bookingEdit", name:"Nome corrigido", notes:"Observação"});
  const snapshot = (await db.query<{snap:object}>("select gl_backup($1) snap",[w])).rows[0].snap;
  const remove = {...next, expected:revision, action:"bookingDelete"};
  await login("authenticated", other);
  await expect(change(remove)).rejects.toThrow("Acesso");
  await login("authenticated", user);
  await expect(change({...remove,expected:next.expected})).rejects.toThrow("Conflito");
  const op = crypto.randomUUID();
  const deleted = await change(remove, op);
  expect(await change(remove, op)).toBe(deleted);
  await expect(finance({...next, action:"payment", expected:deleted, amount:100})).rejects.toThrow("excluído");
  const entries = await db.query("select body->>'amount' amount from gl_record where workspace=$1 and collection='entries' and body->>'origin'=$2 order by revision",[w,first.target]);
  expect(entries.rows).toEqual([{amount:"5000"},{amount:"-5000"}]);
  await db.query("select gl_restore($1,(select revision from gl_workspace where id=$1),$2)",[w, JSON.stringify(snapshot)]);
  expect((await db.query("select body->>\'name\' as name from gl_record where workspace=$1 and collection=\'bookings\' and id=$2",[w,next.target])).rows[0]).toEqual({name:"Nome corrigido"});
});

it("sincroniza expediente, protege encaixes por estabelecimento e restaura o backup com seus atendimentos",async()=>{
  await login("authenticated",user);
  const client=crypto.randomUUID(),service=crypto.randomUUID(),target=crypto.randomUUID();
  for(const [id,kind] of [[client,"client"],[service,"service"]]) await db.query("select gl_edit($1,$2,'names',$3,0,$4)",[w,crypto.randomUUID(),id,JSON.stringify({kind,name:kind})]);
  const booking={action:"booking",target,client,service,name:"Consulta",amount:10000,start:"2041-02-04T08:00",duration:30};
  const expected=await finance(booking);
  const spans=[{from:"09:00",to:"12:00"},{from:"13:00",to:"18:00"}];
  const h={zone:"America/Sao_Paulo",gap:15,week:Array(7).fill(spans),exceptions:[{from:"2041-02-06",to:"2041-02-07",label:"Folga",periods:[]}]};
  const previous=(await db.query<{revision:number}>("select revision from gl_record where workspace=$1 and id='opening-hours'",[w])).rows[0];
  const command={action:"openingHours",target:"opening-hours",expected:previous?.revision ?? 0,settings:JSON.stringify(h)};
  const op=crypto.randomUUID(), r=await finance(command,op);
  expect(await finance(command,op)).toBe(r);
  const records=async()=> (await db.query<{body:Record<string,unknown>}>("select body from gl_record where workspace=$1 and collection='bookings' and id=$2",[w,target])).rows[0].body;
  expect(await records()).toMatchObject({status:"Confirmado",start:booking.start,amount:10000});
  const reschedule=(start:string,extra={})=>db.query("select gl_reschedule($1,$2,$3)",[w,crypto.randomUUID(),JSON.stringify({action:"reschedule",target,expected,start,duration:60,...extra})]);
  await expect(reschedule("2041-02-04T11:30")).rejects.toThrow("Fora do expediente");
  await expect(reschedule("2041-02-06T10:00")).rejects.toThrow("Fora do expediente");
  await reschedule("2041-02-06T10:00",{outsideConfirmed:"yes"});
  const another={...booking,target:crypto.randomUUID(),start:"2041-02-06T11:05",outsideConfirmed:"yes"};
  await expect(finance(another)).rejects.toThrow("intervalo");
  await finance({...another,start:"2041-02-06T11:15"});
  const snap=(await db.query<{s:object}>("select gl_backup($1) s",[w])).rows[0].s;
  await finance({...command,expected:r,settings:JSON.stringify({...h,gap:0})});
  await db.query("select gl_restore($1,(select revision from gl_workspace where id=$1),$2)",[w,JSON.stringify(snap)]);
  expect((await db.query("select body->'hours' as hours from gl_record where workspace=$1 and id='opening-hours'",[w])).rows).toEqual([{hours:h}]);
  await login("authenticated",other);
  expect((await db.query("select * from gl_record where workspace=$1 and id='opening-hours'",[w])).rows).toEqual([]);
  await expect(db.query("select gl_finance($1,$2,$3)",[foreign,op,JSON.stringify(command)])).rejects.toThrow("Acesso");
});

it("devolve o saldo físico da compra após venda sem inventar restituição em caixa", async () => {
  await login("authenticated", user);
  const item=crypto.randomUUID(), purchase=crypto.randomUUID(), sale=crypto.randomUUID();
  await finance({action:"item",target:item,name:"Material de teste",amount:1000});
  await finance({action:"buy",target:item,quantity:20000,amount:6000,paid:6000},purchase);
  await finance({action:"sell",target:item,quantity:5000,paid:5000},sale);
  const record=async (collection:string,id:string)=>(await db.query<{body:Record<string,number>,revision:number}>("select body,revision from gl_record where workspace=$1 and collection=$2 and id=$3",[w,collection,id])).rows[0];
  expect((await record("items",item)).body).toMatchObject({quantity:15000,value:4500});
  expect((await record("sales",sale)).body).toMatchObject({amount:5000,cost:1500,paid:5000});
  const cmd={action:"purchaseReturn",target:purchase,expected:(await record("bills",purchase)).revision,quantity:15000,reason:"Devolução confirmada"};
  const op=crypto.randomUUID();
  const run=(q:typeof cmd)=>db.query("select gl_purchase_return($1,$2,$3)",[w,op,JSON.stringify(q)]);
  await expect(run({...cmd,quantity:20000})).rejects.toThrow("Quantidade");
  await run(cmd); await run(cmd);
  expect((await record("items",item)).body).toMatchObject({quantity:0,value:0});
  expect((await record("bills",purchase)).body).toMatchObject({amount:1500,paid:6000,historicalAmount:6000});
  expect(await record("entries",op)).toBeUndefined();
  expect((await record("sales",sale)).body.cost).toBe(1500);
  await login("authenticated",other);
  await expect(run(cmd)).rejects.toThrow("Acesso");
});

it("contrata quatro sessões por 220, reserva e consome duas sem novo faturamento e resgata visitas apenas uma vez",async()=>{
 await login("authenticated",user);
 const cid=crypto.randomUUID(),svc=crypto.randomUUID(),offer=crypto.randomUUID(),sale=crypto.randomUUID();
 const edit=async(id:string,body:object)=>db.query("select gl_edit($1,$2,'names',$3,0,$4)",[w,crypto.randomUUID(),id,body]);
 await edit(cid,{name:"Cliente fictícia",kind:"client"});await edit(svc,{name:"Serviço de teste",kind:"service",price:6000,duration:30,cost:2000});
 const rpc=async(name:string,cmd:object,op=crypto.randomUUID())=>Number((await db.query<{r:number}>("select "+name+"($1,$2,$3) r",[w,op,cmd])).rows[0].r);
 const record=async(collection:string,id:string)=>(await db.query<{revision:number,body:Record<string,unknown>}>("select revision,body from gl_record where workspace=$1 and collection=$2 and id=$3",[w,collection,id])).rows[0];
 await rpc("gl_offer",{action:"features",target:"features",expected:0,package:true,combo:true,loyalty:true});
 const rules=await rpc("gl_loyalty",{action:"loyaltyRules",target:"loyalty-rules",expected:0,name:"Visitas",model:"visits",reward:"Cortesia",rewardType:"service",threshold:2,unit:1000,minimum:0,days:0,useLimit:0,packages:true,services:[]});
 const catalog=await rpc("gl_offer",{action:"offer",type:"package",target:offer,expected:0,name:"Quatro sessões",state:"active",discountKind:"fixed",discount:2000,lines:[{item:svc,quantity:4}]});
 await rpc("gl_offer",{action:"contract",target:sale,expected:catalog,offer,client:cid,date:"2032-03-01",paymentDate:"2020-01-01",paid:11000,installments:2});
 expect((await record("sales",sale)).body).toMatchObject({amount:22000,paid:11000});
 const removeName=async(id:string)=>db.query("select gl_edit($1,$2,'names',$3,$4,null)",[w,crypto.randomUUID(),id,(await record("names",id)).revision]);
 await expect(removeName(cid)).rejects.toThrow("sessões de pacote ou combo por utilizar");
 await expect(removeName(svc)).rejects.toThrow("sessões de pacote ou combo por utilizar");
 expect((await record("names",cid)).body.kind).toBe("client");
 expect((await record("names",svc)).body.kind).toBe("service");
 for(let i=0;i<4;i++){
   const target=crypto.randomUUID(),cmd={action:"booking",target,contractId:sale,name:"Sessão",amount:0,client:cid,service:svc,start:"2032-03-0"+(i+2)+"T09:00",duration:30,outsideConfirmed:"yes"};
   const booked=await finance(cmd);
   if(i<2){const op=crypto.randomUUID(),complete={action:"status",collection:"bookings",target,expected:booked,status:"Concluído"};await finance(complete,op);await finance(complete,op);}
 }
 await expect(finance({action:"booking",target:crypto.randomUUID(),contractId:sale,name:"Excedente",amount:0,client:cid,service:svc,start:"2032-03-07T09:00",duration:30,outsideConfirmed:"yes"})).rejects.toThrow("reservadas");
 const redeem={action:"redeem",target:cid,expected:rules},op=crypto.randomUUID();
 await rpc("gl_loyalty",redeem,op);await rpc("gl_loyalty",redeem,op);await expect(rpc("gl_loyalty",redeem)).rejects.toThrow("insuficientes");
 expect((await record("sales",sale)).body).toMatchObject({amount:22000,paid:11000});
 expect((await db.query("select count(*)::int n from gl_record where workspace=$1 and collection='entries' and body->>'origin'=$2",[w,sale])).rows).toEqual([{n:1}]);
 const entry=(await db.query<{id:string,revision:number}>("select id,revision from gl_record where workspace=$1 and collection='entries' and body->>'origin'=$2",[w,sale])).rows[0];
 await correct({action:"entryEdit",target:entry.id,expected:entry.revision,collection:"sales",origin:sale,originRevision:(await record("sales",sale)).revision,date:"2020-01-01",amount:10000});
 expect((await record("sales",sale)).body).toMatchObject({amount:22000,paid:10000});
 expect((await db.query("select count(*)::int n from gl_record where workspace=$1 and collection='bookings' and body->>'contractId'=$2 and body->>'status'='Concluído'",[w,sale])).rows).toEqual([{n:2}]);
 const sessions=(await db.query<{id:string}>("select id from gl_record where workspace=$1 and collection='bookings' and body->>'contractId'=$2 and body->>'status'='Concluído' order by id",[w,sale])).rows;
 const session=sessions[0].id, stable=(await record("bookings",sessions[1].id)).body;
 const kept=(await record("sales",sale)).body;
 expect((await record("bookings",session)).body.materialCost).toBe(0);
 await applyBooking(await bookingCorrection(session,"completedReopen",{start:"2032-03-11T09:00",outsideConfirmed:"yes"}));
 await finance({action:"status",target:session,expected:(await record("bookings",session)).revision,collection:"bookings",status:"Concluído"});
 await applyBooking(await bookingCorrection(session,"completedDelete"));
 expect((await record("sales",sale)).body).toEqual(kept);
 expect((await record("bookings",sessions[1].id)).body).toEqual(stable);
 expect((await record("register","points:bookings:"+session)).body.points).toBe(0);
 await finance({action:"booking",target:crypto.randomUUID(),contractId:sale,name:"Reposição",amount:0,client:cid,service:svc,start:"2032-03-12T09:00",duration:30,outsideConfirmed:"yes"});
 expect((await record("sales",sale)).body).toEqual(kept);


});

it("isola estado de leitura, inclusive entre duas pessoas do mesmo espaço",async()=>{
 await login("authenticated",user);
 const mark=(ws:string,ids:string[],prefs:object)=>db.query("select gl_notification_save($1,$2,$3)",[ws,JSON.stringify(ids),prefs]);
 await mark(w,["conta/1"],{Financeiro:false});await mark(w,["conta/1"],{lead:15});
 const mine=await db.query<{preferences:object,seen:object}>("select preferences,seen from gl_notification_state");
 expect(mine.rows[0].preferences).toMatchObject({Financeiro:false,lead:15});
 expect(Object.keys(mine.rows[0].seen)).toEqual(["conta/1"]);await expect(mark(foreign,["x"],{})).rejects.toThrow("Acesso");
 await db.exec("reset role");await db.query("insert into gl_membership values($1,$2,'reader') on conflict do nothing",[w,other]);
 await login("authenticated",other);
 expect((await db.query("select seen from gl_notification_state where workspace=$1",[w])).rows).toEqual([]);
 await mark(w,["outra"],{});await expect(db.query("update gl_notification_state set seen='{}'")).rejects.toThrow();
 await expect(db.query("select gl_offer($1,$2,$3)",[w,crypto.randomUUID(),{action:"features",target:"features",expected:0,package:false}])).rejects.toThrow("Acesso");
 await login("authenticated",user);
});
it("preserva cadastro com aniversário sem ano, backup de contrato e livros de pontos",async()=>{
 await login("authenticated",user);
 const id=crypto.randomUUID();const edit=(birthday:string)=>db.query("select gl_edit($1,$2,'names',$3,0,$4)",[w,crypto.randomUUID(),id,{kind:"client",name:"Teste aniversário",birthday,preferences:"Manhã",contactAllowed:true}]);
 await expect(edit("02-31")).rejects.toThrow();await edit("02-29");
 const snap=(await db.query<{snap:{records:{collection:string,id:string,body:Record<string,unknown>}[]}}>("select gl_backup($1) snap",[w])).rows[0].snap;
 expect(snap.records.find(r=>r.id===id)?.body.birthday).toBe("02-29");
 expect(snap.records.some(r=>r.body.kind==="pointEvent")).toBe(true);
 const sale=snap.records.find(r=>r.body.contract);expect(sale).toBeTruthy();
 const rev=(await db.query<{revision:number}>("select revision from gl_workspace where id=$1",[w])).rows[0].revision;
 await db.query("select gl_restore($1,$2,$3)",[w,rev,snap]);
 expect((await db.query("select body from gl_record where workspace=$1 and id=$2 and collection='sales'",[w,sale!.id])).rows[0]).toMatchObject({body:sale!.body});
});

it("cancela venda mantendo crédito e só registra devolução confirmada, inclusive parcial",async()=>{
 await login("authenticated",user);
 const item=crypto.randomUUID(),sale=crypto.randomUUID(),cancel=crypto.randomUUID();
 await finance({action:"item",target:item,name:"Teste de crédito",amount:5000});await finance({action:"buy",target:item,quantity:1000,amount:2000});
 await finance({action:"sell",target:item,quantity:1000,paid:3000},sale);
 const charge=async()=>(await db.query<{revision:number;body:{amount:number;paid:number}}>("select revision,body from gl_record where workspace=$1 and collection='sales' and id=$2",[w,sale])).rows[0];
 const cmd={action:"saleCredit",target:sale,expected:(await charge()).revision};await finance(cmd,cancel);await finance(cmd,cancel);
 expect((await charge()).body).toMatchObject({paid:3000,amount:0,status:"Cancelado"});expect((await db.query("select id from gl_record where workspace=$1 and collection='entries' and id=$2",[w,cancel])).rows).toHaveLength(0);
 await finance({action:"payment",collection:"sales",target:sale,expected:(await charge()).revision,amount:-1000});expect((await charge()).body.paid).toBe(2000);
 await expect(finance({action:"payment",collection:"sales",target:sale,expected:(await charge()).revision,amount:-2001})).rejects.toThrow("crédito");
});
it("concilia devolução integral de compra com pagamento zero, parcial ou total",async()=>{
 await login("authenticated",user);
 for(const paid of [0,2500,5000]){
  const item=crypto.randomUUID(),bill=crypto.randomUUID(),op=crypto.randomUUID();await finance({action:"item",target:item,name:"Produto",amount:9000});
  await finance({action:"buy",target:item,quantity:2000,amount:5000,paid},bill);
  const row=async()=>(await db.query<{revision:number;body:{paid:number}}>("select revision,body from gl_record where workspace=$1 and collection='bills' and id=$2",[w,bill])).rows[0];
  await db.query("select gl_purchase_return($1,$2,$3)",[w,op,{action:"purchaseReturn",target:bill,expected:(await row()).revision,quantity:2000,reason:"Lançamento incorreto"}]);
  expect((await row()).body).toMatchObject({amount:0,paid,status:"Cancelado"});
  if(paid){await finance({action:"payment",collection:"bills",target:bill,expected:(await row()).revision,amount:-paid});expect((await row()).body.paid).toBe(0);}
 }
});
it("protege preços contratados, liberação de reserva e encerramento proporcional",async()=>{
 await login("authenticated",user);
 const rpc=async(a:string,c:object)=>Number((await db.query<{v:number}>("select "+a+"($1,$2,$3) v",[w,crypto.randomUUID(),c])).rows[0].v);
 const revision=async(c:string,id:string)=>(await db.query<{v:number}>("select revision v from gl_record where workspace=$1 and collection=$2 and id=$3",[w,c,id])).rows[0]?.v??0;
 const catalog=crypto.randomUUID(),cli=crypto.randomUUID(),svc=crypto.randomUUID(),sale=crypto.randomUUID(),booking=crypto.randomUUID();
 for(const [id,kind] of [[cli,"client"],[svc,"service"]])await db.query("select gl_edit($1,$2,'names',$3,0,$4)",[w,crypto.randomUUID(),id,{kind,name:kind,price:10000}]);
 const config={action:"offer",target:catalog,type:"combo",expected:0,name:"Combo",state:"active",discountKind:"percent",discount:1000,together:"true",lines:[{item:svc,quantity:2}]};
 await rpc("gl_offer",config);
 await rpc("gl_offer",{action:"contract",target:sale,offer:catalog,client:cli,expected:await revision("register",catalog),paid:9000,paymentDate:"2020-01-01",date:"2031-08-01"});
 await rpc("gl_offer",{...config,discount:5000,expected:await revision("register",catalog)});
 const book={action:"booking",target:booking,name:"Combo contratado",amount:0,contractId:sale,client:cli,service:svc,start:"2031-08-02T09:00",duration:120,outsideConfirmed:"yes"};
 await finance(book);
 const cancel={action:"contractCancel",target:sale,expected:await revision("sales",sale),retained:4500,reason:"Acordo com a cliente"};
 await expect(rpc("gl_offer",cancel)).rejects.toThrow("Desmarque");
 await finance({action:"status",collection:"bookings",target:booking,status:"Cancelado",expected:await revision("bookings",booking)});
 await rpc("gl_offer",cancel);
 const result=await db.query("select body from gl_record where workspace=$1 and collection='sales' and id=$2",[w,sale]);
 expect(result.rows[0]).toMatchObject({body:{amount:4500,historicalAmount:18000,paid:9000,status:"Encerrado",contract:{amount:18000}}});
 await expect(finance({...book,target:crypto.randomUUID()})).rejects.toThrow("Contrato indisponível");
});

it("recalcula pontos de compra elegível após devolução e restringe ajustes ao proprietário",async()=>{
 await login("authenticated",user);
 const sku=crypto.randomUUID(),cli=crypto.randomUUID(),cart=crypto.randomUUID();
 await db.query("select gl_edit($1,$2,'names',$3,0,$4)",[w,crypto.randomUUID(),cli,{kind:"client",name:"Teste de pontos"}]);
 await finance({action:"item",target:sku,name:"Participante",amount:1000});
 await finance({action:"buy",target:sku,quantity:5000,amount:2000,paid:2000});
 const row=async(col:string,id:string)=>(await db.query<{body:Record<string,number>;revision:number}>("select body,revision from gl_record where workspace=$1 and collection=$2 and id=$3",[w,col,id])).rows[0];
 const rpc=(cmd:object)=>db.query("select gl_loyalty($1,$2,$3)",[w,crypto.randomUUID(),cmd]);
 await rpc({action:"loyaltyRules",target:"loyalty-rules",expected:(await row("register","loyalty-rules")).revision,name:"Pontos por consumo",reward:"Benefício",rewardType:"custom",threshold:3,unit:1000,minimum:0,days:30,useLimit:0,model:"spend",services:[],products:JSON.stringify([sku]),discounts:true});
 await finance({action:"cart",target:cart,client:cli,paid:5000,lines:[{item:sku,quantity:5000}]},cart);
 const lot="points:sales:"+cart;expect((await row("register",lot)).body.points).toBe(5);
 await finance({action:"return",target:cart,expected:(await row("sales",cart)).revision,item:sku,quantity:1000,allowance:1000});
 expect((await row("register",lot)).body.points).toBe(4);
 await rpc({action:"redeem",target:cli,expected:(await row("register","loyalty-rules")).revision});
 expect((await row("register",lot)).body.spent).toBe(3);
 const expires=(await row("register",lot)).body.expires;
 await correct({action:"entryEdit",collection:"sales",origin:cart,target:cart,expected:(await row("entries",cart)).revision,originRevision:(await row("sales",cart)).revision,date:"2020-05-01",amount:2000});
 expect((await row("register",lot)).body).toMatchObject({points:2,spent:3,expires});
 await correct({action:"entryDelete",collection:"sales",origin:cart,target:cart,expected:(await row("entries",cart)).revision,originRevision:(await row("sales",cart)).revision});
 expect((await row("register",lot)).body).toMatchObject({points:0,spent:3,expires});
 await finance({action:"saleCredit",target:cart,expected:(await row("sales",cart)).revision});expect((await row("register",lot)).body.points).toBe(0);
 await expect(rpc({action:"redeem",target:cli,expected:(await row("register","loyalty-rules")).revision})).rejects.toThrow("insuficientes");
 await login("authenticated",other);await expect(rpc({action:"pointsAdjust",target:cli,points:500,reason:"teste"})).rejects.toThrow("Acesso");
 await login("authenticated",user);await rpc({action:"pointsAdjust",target:cli,points:5,reason:"Correção autorizada"});
});

async function financialRow(collection:string,id:string) {
  return (await db.query<{revision:number;body:import("../src/cloud-sync").Entity["body"]}>(
    "select revision,body from gl_record where workspace=$1 and collection=$2 and id=$3",[w,collection,id])).rows[0];
}
const correct = (cmd:object,id=crypto.randomUUID(),space=w)=>db.query("select gl_correct_finance($1,$2,$3)",[space,id,cmd]);

it("corrige o caixa entre meses, valor, exclusão, estorno e reenvio sem alterar o atendimento",async()=>{
  await login("authenticated",user);
  const booking=crypto.randomUUID(), creation=crypto.randomUUID();
  const client=crypto.randomUUID(),service=crypto.randomUUID();
  for(const [id,kind] of [[client,"client"],[service,"service"]])await db.query("select gl_edit($1,$2,'names',$3,0,$4)",[w,crypto.randomUUID(),id,{kind,name:kind}]);
  const historical={action:"booking",client,service,target:booking,name:"Atendimento anterior",start:"2020-12-01T10:00",duration:30,
    date:"2020-12-01",outsideConfirmed:"yes",completed:"yes",amount:15000,initialPaid:15000,paymentDate:"2020-12-02"};
  await finance(historical,creation);await finance(historical,creation);
  const found=await db.query<{id:string}>("select id from gl_record where workspace=$1 and collection='entries' and body->>'origin'=$2",[w,booking]);
  expect(found.rows).toHaveLength(1);
  const id=found.rows[0].id, row=()=>financialRow("entries",id), charge=()=>financialRow("bookings",booking);
  expect((await row()).body?.date).toBe("2020-12-02");
  const edit=async()=>({action:"entryEdit",target:id,expected:(await row()).revision,origin:booking,collection:"bookings",originRevision:(await charge()).revision,date:"2020-11-30",amount:15000});
  const change=await edit(), op=crypto.randomUUID();
  await expect(correct(change,op,foreign)).rejects.toThrow("Acesso");
  await correct(change,op);await correct(change,op);
  await expect(correct(change)).rejects.toThrow("alterada");
  expect((await row()).body?.date).toBe("2020-11-30");
  expect((await charge()).body).toMatchObject({status:"Concluído",paid:15000,amount:15000});
  await expect(correct({...await edit(),amount:15001})).rejects.toThrow("saldo");
  await correct({...await edit(),amount:12000});
  expect((await charge()).body?.paid).toBe(12000);
  await correct({...await edit(),amount:15000});
  const refund=crypto.randomUUID();
  await finance({action:"payment",collection:"bookings",target:booking,expected:(await charge()).revision,date:"2020-12-04",amount:-5000},refund);
  expect((await charge()).body?.paid).toBe(10000);
  await expect(correct({...await edit(),date:"2020-12-05"})).rejects.toThrow("estorno");
  await correct({action:"entryDelete",target:refund,expected:(await financialRow("entries",refund)).revision,collection:"bookings",origin:booking,originRevision:(await charge()).revision});
  await correct({...await edit(),amount:5000});
  const second=crypto.randomUUID();
  await finance({action:"payment",collection:"bookings",target:booking,expected:(await charge()).revision,date:"2020-12-04",amount:10000},second);
  const before=(await db.query<{snap:object}>("select gl_backup($1) snap",[w])).rows[0].snap;
  const del={...await edit(),action:"entryDelete",target:second,expected:(await financialRow("entries",second)).revision};
  await login("authenticated",other);await expect(correct(del)).rejects.toThrow("Acesso");
  await login("authenticated",user);const key=crypto.randomUUID();await correct(del,key);await correct(del,key);
  expect((await charge()).body).toMatchObject({amount:15000,paid:5000,status:"Concluído"});
  expect((await financialRow("entries",second)).body).toBeNull();
  const wsRev=async()=>(await db.query<{revision:number}>("select revision from gl_workspace where id=$1",[w])).rows[0].revision;
  await expect(db.query("select gl_restore($1,$2,$3)",[w,await wsRev(),before])).rejects.toThrow("anterior");
  const current=(await db.query<{snap:object}>("select gl_backup($1) snap",[w])).rows[0].snap;
  await db.query("select gl_restore($1,$2,$3)",[w,await wsRev(),current]);expect((await financialRow("entries",second)).body).toBeNull();
  const invalid=crypto.randomUUID();
  await expect(finance({...historical,target:invalid,start:"2020-12-01T15:00",paymentDate:"2999-10-01"})).rejects.toThrow("até hoje");
  expect(await financialRow("bookings",invalid)).toBeUndefined();
});

it("altera e exclui despesa avulsa e preserva o custo físico nas correções de venda",async()=>{
  await login("authenticated",user);
  const bill=crypto.randomUUID(),sku=crypto.randomUUID(),sale=crypto.randomUUID();
  await finance({action:"expense",target:bill,name:"Luz",date:"2020-11-01",amount:7000});
  await correct({action:"expenseEdit",target:bill,expected:(await financialRow("bills",bill)).revision,amount:6000,date:"2020-11-02",due:"2020-12-10",name:"Energia",category:"Consumo"});
  expect((await financialRow("bills",bill)).body).toMatchObject({date:"2020-11-02",category:"Consumo",due:"2020-12-10",amount:6000});
  const payment=crypto.randomUUID();
  await finance({action:"payment",collection:"bills",target:bill,expected:(await financialRow("bills",bill)).revision,date:"2020-11-03",amount:6000},payment);
  const remove={action:"expenseDelete",target:bill,expected:(await financialRow("bills",bill)).revision};
  await expect(correct(remove)).rejects.toThrow("confirme");
  await correct({...remove,incorrectPayments:JSON.stringify({[payment]:(await financialRow("entries",payment)).revision})});
  expect((await financialRow("entries",payment)).body).toBeNull();
  expect((await financialRow("bills",bill)).body).toBeNull();
  await finance({action:"item",target:sku,name:"Produto de teste",amount:1000});
  await finance({action:"buy",target:sku,quantity:20000,amount:6000,paid:6000,date:"2020-10-01",paymentDate:"2020-10-02"});
  await finance({action:"sell",target:sku,quantity:5000,paid:5000,date:"2020-10-10",paymentDate:"2020-10-12"},sale);
  expect((await financialRow("entries",sale)).body?.date).toBe("2020-10-12");
  await correct({action:"entryEdit",target:sale,expected:(await financialRow("entries",sale)).revision,collection:"sales",origin:sale,originRevision:(await financialRow("sales",sale)).revision,date:"2020-11-01",amount:5000});
  expect((await financialRow("sales",sale)).body).toMatchObject({cost:1500,amount:5000,paid:5000,date:"2020-10-10"});
  expect((await financialRow("items",sku)).body).toMatchObject({quantity:15000,value:4500});
});

it("aceita uma única correção concorrente de aporte e rejeita alteração na origem legada sem conciliação",async()=>{
  await login("authenticated",user);
  const receipt=crypto.randomUUID(),target=crypto.randomUUID();
  await finance({action:"aporte",target,name:"Capital inicial",amount:2500,date:"2020-01-01"},receipt);
  const expected=(await financialRow("entries",receipt)).revision;
  const results=await Promise.allSettled([3000,3500].map(amount=>correct({action:"entryEdit",target:receipt,expected,amount,date:"2020-01-02",name:"Capital",category:"Sócia"})));
  expect(results.filter(r=>r.status==="fulfilled")).toHaveLength(1);
  expect(results.filter(r=>r.status==="rejected")).toHaveLength(1);
  const bill=crypto.randomUUID(),pay=crypto.randomUUID();
  await finance({action:"expense",target:bill,name:"Histórico importado",amount:2000});
  await finance({action:"payment",collection:"bills",target:bill,expected:(await financialRow("bills",bill)).revision,amount:1000,date:"2020-03-01"},pay);
  await db.exec("reset role");
  await db.query("update gl_record set body=jsonb_set(body,'{paid}','900') where workspace=$1 and collection='bills' and id=$2",[w,bill]);
  await login("authenticated",user);
  await expect(correct({action:"entryDelete",target:pay,expected:(await financialRow("entries",pay)).revision,collection:"bills",origin:bill,originRevision:(await financialRow("bills",bill)).revision})).rejects.toThrow("diverge");
  expect((await financialRow("entries",pay)).body?.amount).toBe(1000);
});

async function bookingCorrection(target:string, action:string, extra:Record<string,unknown> = {}) {
  const {body, revision} = await financialRow("bookings",target);
  const linked=await db.query<{collection:string,id:string,revision:number}>(`
    select collection,id,revision from gl_record where workspace=$1 and body is not null and (
      (collection='entries' and body->>'origin'=$2 and body->>'source'='bookings') or
      (collection='moves' and body->>'origin'=$2) or (collection='sales' and id=$3) or
      (collection='register' and id=$4))`,[w,target,body?.contractId??null,"points:bookings:"+target]);
  if(extra.materials==="reverse"){
    for(const movement of linked.rows.filter(r=>r.collection==="moves")){
      const item=(await financialRow("moves",movement.id)).body!.item!;
      linked.rows.push({collection:"items",id:item,revision:(await financialRow("items",item)).revision});
    }
  }
  return {action,target,expected:revision,dependencies:JSON.stringify(Object.fromEntries(linked.rows.map(r=>[r.collection+":"+r.id,r.revision]))),...extra};
}
const applyBooking=(cmd:object,op=crypto.randomUUID(),workspace=w)=>db.query("select gl_booking_record($1,$2,$3)",[workspace,op,cmd]);
async function bookingFixture(withMaterials=false, paid=0){
  const client=crypto.randomUUID(),service=crypto.randomUUID(),item=crypto.randomUUID(),id=crypto.randomUUID();
  for(const [key,kind] of [[client,"client"],[service,"service"]])
    await db.query("select gl_edit($1,$2,'names',$3,0,$4)",[w,crypto.randomUUID(),key,{kind,name:kind}]);
  if(withMaterials){
    await finance({action:"item",target:item,name:"Insumo",amount:1000});
    await finance({action:"buy",target:item,amount:6000,quantity:20000});
    await finance({action:"recipe",target:service,expected:(await financialRow("names",service)).revision,lines:[{item,quantity:5000}]});
  }
  await finance({action:"booking",target:id,client,service,name:"Atendimento de teste",amount:15000,start:"2019-09-10T11:00",duration:30,outsideConfirmed:"yes",
    completed:"yes",initialPaid:paid,paymentDate:"2019-09-11"});
  return {id,client,service,item};
}

it("exclui concluído sem consumo, inclusive com custo zero, sincroniza a lápide e protege o backup",async()=>{
  await login("authenticated",user);
  const {id}=await bookingFixture();
  // Imported legacy bookings can include an explicit zero even when there was no physical movement.
  await db.exec("reset role");
  await db.query("select gl_private.write_record($1,'bookings',$2,body || jsonb_build_object('materialCost',0)) from gl_record where workspace=$1 and collection='bookings' and id=$2",[w,id]);
  await login("authenticated",user);
  expect((await financialRow("bookings",id)).body?.materialCost).toBe(0);
  const snap=async()=>(await db.query<{s:object}>("select gl_backup($1) s",[w])).rows[0].s;
  const restore=async(s:object)=>db.query("select gl_restore($1,(select revision from gl_workspace where id=$1),$2)",[w,s]);
  const previous=await snap(), cmd=await bookingCorrection(id,"completedDelete"), op=crypto.randomUUID();
  await expect(applyBooking(cmd,op,foreign)).rejects.toThrow("Acesso");
  await login("authenticated",other);await expect(applyBooking(cmd)).rejects.toThrow("Acesso");await login("authenticated",user);
  await applyBooking(cmd,op);await applyBooking(cmd,op);
  const removed=await financialRow("bookings",id);
  expect(removed.body).toBeNull();expect(removed.revision).toBeGreaterThan(cmd.expected);
  expect((await financialRow("audit",op)).body).toMatchObject({member:user,action:"completedDelete",origin:id});
  await expect(restore(previous)).rejects.toThrow("anterior");await restore(await snap());expect((await financialRow("bookings",id)).body).toBeNull();
});

it("edita a competência e o valor, preserva datas de caixa e rejeita revisões obsoletas",async()=>{
  const {id,client,service}=await bookingFixture(false,4500);
  const entry=(await db.query<{id:string}>("select id from gl_record where workspace=$1 and collection='entries' and body->>'origin'=$2",[w,id])).rows[0].id;
  const fields={client,service,amount:12500,start:"2019-09-13T10:30",outsideConfirmed:"yes",name:"Descrição corrigida",notes:"Revisado"};
  const cmd=await bookingCorrection(id,"completedEdit",fields);
  await correct({action:"entryEdit",target:entry,expected:(await financialRow("entries",entry)).revision,origin:id,collection:"bookings",originRevision:cmd.expected,date:"2019-09-14",amount:4500});
  await expect(applyBooking(cmd)).rejects.toThrow(/alterado|vínculos/);
  const valid=await bookingCorrection(id,"completedEdit",fields);
  const res=await Promise.allSettled([applyBooking(valid),applyBooking({...valid,name:"Outra edição"})]);
  expect(res.filter(r=>r.status==="fulfilled")).toHaveLength(1);
  expect((await financialRow("bookings",id)).body).toMatchObject({date:"2019-09-13",amount:12500,paid:4500,notes:"Revisado"});
  expect((await financialRow("entries",entry)).body?.date).toBe("2019-09-14");
  await expect(applyBooking(await bookingCorrection(id,"completedEdit",{...fields,amount:1000}))).rejects.toThrow("recebimentos");
  await correct({action:"entryEdit",target:entry,expected:(await financialRow("entries",entry)).revision,origin:id,collection:"bookings",originRevision:(await financialRow("bookings",id)).revision,date:"2019-09-14",amount:3500});
  expect((await financialRow("bookings",id)).body?.paid).toBe(3500);
});

it.each(["credit","incorrect"])("concilia recebimento e estorno preexistentes ao excluir com %s",async(payments)=>{
  const {id,client}=await bookingFixture(false,6000),op=crypto.randomUUID(), refund=crypto.randomUUID();
  await finance({action:"payment",collection:"bookings",target:id,expected:(await financialRow("bookings",id)).revision,amount:-1500,date:"2019-09-12"},refund);
  const entries=(await db.query<{id:string}>("select id from gl_record where workspace=$1 and collection='entries' and body->>'origin'=$2",[w,id])).rows;
  expect(entries).toHaveLength(2);
  const cmd=await bookingCorrection(id,"completedDelete",{payments});
  await expect(applyBooking({...cmd,payments:""})).rejects.toThrow("destino");
  await applyBooking(cmd,op);await applyBooking(cmd,op);
  expect((await financialRow("bookings",id)).body).toBeNull();
  for(const row of entries){
    const b=(await financialRow("entries",row.id)).body;
    if(payments==="credit")expect(b).toMatchObject({source:"sales",origin:op,amount:row.id===refund?-1500:6000,date:row.id===refund?"2019-09-12":"2019-09-11"});
    else expect(b).toBeNull();
  }
  if(payments==="credit"){
    const credit=await financialRow("sales",op);
    expect(credit.body).toMatchObject({client,kind:"bookingCredit",paid:4500,amount:0});
    await finance({action:"payment",collection:"sales",target:op,expected:credit.revision,amount:-1000,date:"2019-09-18"});
    expect((await financialRow("sales",op)).body?.paid).toBe(3500);
  } else expect(await financialRow("sales",op)).toBeUndefined();
  expect(await financialRow("entries",op)).toBeUndefined();
});

it.each(["keep","reverse"])("reabre e reconclui com estoque e fidelidade, trata consumo como %s",async(materials)=>{
  const {id,item}=await bookingFixture(true,6000), op=crypto.randomUUID(),lot="points:bookings:"+id;
  expect((await financialRow("items",item)).body).toMatchObject({quantity:15000,value:4500});
  const points=(await financialRow("register",lot)).body!.points!;
  expect(points).toBeGreaterThan(0);
  const draft=crypto.randomUUID();
  await finance({action:"booking",target:draft,client:(await financialRow("bookings",id)).body?.client,service:(await financialRow("bookings",id)).body?.service,name:"Outra reserva",amount:1000,duration:30,start:"2018-10-10T10:00",outsideConfirmed:"yes"});
  await expect(applyBooking(await bookingCorrection(id,"completedReopen",{start:"2018-10-10T10:00",outsideConfirmed:"yes"}))).rejects.toThrow("ocupado");
  await finance({action:"status",target:draft,collection:"bookings",expected:(await financialRow("bookings",draft)).revision,status:"Cancelado"});
  const reopen=await bookingCorrection(id,"completedReopen",{start:"2019-09-11T09:30",outsideConfirmed:"yes"});
  await applyBooking(reopen);expect((await financialRow("register",lot)).body?.points).toBe(0);
  expect((await financialRow("bookings",id)).body).toMatchObject({status:"Confirmado",paid:6000,materialCost:1500});
  await finance({action:"status",collection:"bookings",target:id,expected:(await financialRow("bookings",id)).revision,status:"Concluído"});
  expect((await financialRow("register",lot)).body?.points).toBe(points);
  expect((await financialRow("items",item)).body).toMatchObject({quantity:15000,value:4500});
  const cmd=await bookingCorrection(id,"completedDelete",{payments:"incorrect",materials});
  if(materials==="reverse"){
    const deps=JSON.parse(cmd.dependencies);deps["items:"+item]--;
    await expect(applyBooking({...cmd,dependencies:JSON.stringify(deps)})).rejects.toThrow("vínculos");
  }
  await expect(applyBooking(await bookingCorrection(id,"completedDelete",{payments:"incorrect"}))).rejects.toThrow("materiais");
  await applyBooking(cmd,op);await applyBooking(cmd,op);
  expect((await financialRow("items",item)).body).toMatchObject(materials==="keep"?{quantity:15000,value:4500}:{quantity:20000,value:6000});
  expect((await financialRow("register","materials:"+op)).body).toMatchObject({cost:materials==="keep"?1500:0,date:"2019-09-10"});
  expect((await financialRow("register",lot)).body?.points).toBe(0);
  const moves=(await db.query("select body from gl_record where workspace=$1 and collection='moves' and body->>'origin'=$2",[w,"materials:"+op])).rows;
  expect(moves).toHaveLength(materials==="keep"?1:2);
});

it("reconcilia um saldo legado com o livro de caixa e permite registrar o pagamento faltante",async()=>{
  await login("authenticated",user);
  const {id}=await bookingFixture(false,2000);
  await db.exec("reset role");
  await db.query("select gl_private.write_record($1,'bookings',$2,body || jsonb_build_object('paid',4500)) from gl_record where workspace=$1 and collection='bookings' and id=$2",[w,id]);
  await login("authenticated",user);
  await expect(applyBooking(await bookingCorrection(id,"completedDelete",{payments:"credit"}))).rejects.toThrow("saldo");
  const reconcile=await bookingCorrection(id,"completedReconcile",{confirmed:"yes"});
  await expect(applyBooking({...reconcile,confirmed:""})).rejects.toThrow("Confira");
  await applyBooking(reconcile);
  expect((await financialRow("bookings",id)).body?.paid).toBe(2000);
  await finance({action:"payment",collection:"bookings",target:id,expected:(await financialRow("bookings",id)).revision,amount:2500,date:"2019-09-12"});
  const op=crypto.randomUUID();
  await applyBooking(await bookingCorrection(id,"completedDelete",{payments:"credit"}),op);
  expect((await financialRow("sales",op)).body?.paid).toBe(4500);
  expect((await db.query("select id from gl_record where workspace=$1 and collection='entries' and body->>'origin'=$2",[w,op])).rows).toHaveLength(2);
});

it("identifica uma baixa importada pelo identificador local e preserva as baixas de outras clientes",async()=>{
  const {id,item}=await bookingFixture(true);
  const old=(await db.query<{id:string,body:object}>("select id,body from gl_record where workspace=$1 and collection='moves' and body->>'origin'=$2",[w,id])).rows[0];
  const key="consumo-47-"+item, otherKey="consumo-470-"+item;
  await db.exec("reset role");
  await db.query("select gl_private.write_record($1,'bookings',$2,body || jsonb_build_object('id',47)) from gl_record where workspace=$1 and collection='bookings' and id=$2",[w,id]);
  await db.query("select gl_private.write_record($1,'moves',$2,null)",[w,old.id]);
  for(const k of [key,otherKey])await db.query("select gl_private.write_record($1,'moves',$2,$3)",[w,k,{...old.body,origin:"Consumo"}]);
  await login("authenticated",user);
  const cmd=await bookingCorrection(id,"completedDelete",{materials:"reverse"});
  await expect(applyBooking(cmd)).rejects.toThrow("vínculos");
  const linked=JSON.parse(cmd.dependencies);
  linked["moves:"+key]=(await financialRow("moves",key)).revision;
  linked["items:"+item]=(await financialRow("items",item)).revision;
  await applyBooking({...cmd,dependencies:JSON.stringify(linked)});
  expect((await financialRow("items",item)).body).toMatchObject({quantity:20000,value:6000});
  expect((await financialRow("moves",otherKey)).body?.origin).toBe("Consumo");
});

it("exclui cadastros com e sem histórico, impede fila antiga e conserva os custos já registrados", async () => {
  await login("authenticated", user);
  const client = crypto.randomUUID(), service = crypto.randomUUID(), unused = crypto.randomUUID(), booking=crypto.randomUUID();
  const edit = async (id:string, expected:number, body:unknown, op=crypto.randomUUID()) => (await db.query<{rev:number}>(
    "select public.gl_edit($1,$2,'names',$3,$4,$5) rev",[w,op,id,expected,body])).rows[0].rev;
  const clientBody={kind:"client",name:"Cliente histórica"}, serviceBody={kind:"service",name:"Serviço técnico",duration:60,price:5000};
  const clientRev=await edit(client,0,clientBody), serviceRev=await edit(service,0,serviceBody);
  const unusedRev=await edit(unused,0,{kind:"client",name:"Cadastro sem vínculos"});
  await db.exec("reset role");
  await db.query("select gl_private.write_record($1,'bookings',$2,$3)",[w,booking,{client,service,status:"Concluído",materialCost:220,paid:4000}]);
  await db.query("select gl_private.write_record($1,'sales',$2,$3)",[w,crypto.randomUUID(),{status:"Encerrado",client,contract:{type:"package",lines:[{item:service,quantity:2}]}}]);
  await login("authenticated",user);
  const op=crypto.randomUUID(), deletion=await edit(client,clientRev,null,op);
  expect(await edit(client,clientRev,null,op)).toBe(deletion);
  await edit(service,serviceRev,null);
  await edit(unused,unusedRev,null);
  const body=async(collection:string,id:string)=>(await db.query<{body:Record<string,unknown> | null}>("select body from gl_record where workspace=$1 and collection=$2 and id=$3",[w,collection,id])).rows[0].body;
  expect(await body("names",unused)).toBeNull();
  expect(await body("names",client)).toMatchObject({kind:"removedClient",name:clientBody.name});
  expect(await body("names",service)).toMatchObject({kind:"removedService",name:serviceBody.name});
  expect(await body("bookings",booking)).toEqual({client,service,status:"Concluído",materialCost:220,paid:4000});
  const otherClient=crypto.randomUUID(), offer=crypto.randomUUID(), newContract=crypto.randomUUID();
  await edit(otherClient,0,{kind:"client",name:"Cliente ativa"});
  await db.exec("reset role");
  await db.query("select gl_private.write_record($1,'register','features',$2)",[w,{kind:"features",combo:true,package:true,loyalty:true}]);
  const offerRev=(await db.query<{rev:number}>("select gl_private.write_record($1,'register',$2,$3) rev",[w,offer,{kind:"offer",type:"package",name:"Pacote",state:"active",amount:1000,discount:0,lines:[{item:service,name:serviceBody.name,quantity:1}]}])).rows[0].rev;
  await login("authenticated",user);
  await expect(db.query("select public.gl_offer($1,$2,$3)",[w,crypto.randomUUID(),{action:"contract",offer,target:newContract,expected:offerRev,client:otherClient,paid:1000}])).rejects.toThrow("Atualize os serviços");
  expect((await db.query("select id from gl_record where workspace=$1 and (id=$2 or body->>'origin'=$2)",[w,newContract])).rows).toEqual([]);
  await expect(edit(client,clientRev,clientBody)).rejects.toThrow("Conflito");
  await expect(edit(unused,unusedRev,clientBody)).rejects.toThrow("Conflito");
  await expect(finance({action:"recipe",target:service,expected:serviceRev,lines:[]})).rejects.toThrow();
  await expect(db.query("select gl_private.edit_directory_before_deletion($1,$2,'names',$3,$4,null)",[w,crypto.randomUUID(),client,clientRev])).rejects.toThrow();
});

it("isola a revenda, preserva preferências de clientes antigos e reconhece reenvios depois de desligar", async () => {
  const ws = crypto.randomUUID(), sku = crypto.randomUUID(), saleOp = crypto.randomUUID();
  await db.exec("reset role");
  await db.query("insert into gl_workspace(id,name) values($1,'Revenda')",[ws]);
  await db.query("insert into gl_membership values($1,$2,'owner')",[ws,user]);
  await login("authenticated",user);
  const call = async (endpoint: "gl_finance" | "gl_offer" | "gl_stock", cmd: object, op=crypto.randomUUID()) =>
    Number((await db.query<{r:number}>("select " + endpoint + "($1,$2,$3) r",[ws,op,cmd])).rows[0].r);
  const sale = {action:"cart",target:crypto.randomUUID(),lines:[{item:sku,quantity:1000}],paid:0,count:1};
  await expect(call("gl_finance",sale)).rejects.toThrow("Ative a revenda");
  await call("gl_finance",{action:"item",target:sku,name:"Produto legado",amount:1500,unit:"un"});
  await call("gl_finance",{action:"buy",target:sku,quantity:10000,amount:10000,paid:0});
  const sold = await call("gl_finance",sale,saleOp);
  const pref = {action:"features",target:"features",combo:true,package:true,loyalty:true};
  const off = await call("gl_offer",{...pref,expected:0,resale:false});
  await expect(call("gl_stock",{action:"stockCreate",target:crypto.randomUUID(),name:"Novo",use:"Revenda",unit:"un",price:2200})).rejects.toThrow("Ative a revenda");
  expect(await call("gl_finance",sale,saleOp)).toBe(sold);
  await expect(call("gl_finance",{...sale,target:crypto.randomUUID()})).rejects.toThrow("Ative a revenda");
  const legacy = await call("gl_offer",{...pref,expected:off});
  await expect(call("gl_finance",sale)).rejects.toThrow("Ative a revenda");
  await call("gl_offer",{...pref,expected:legacy,resale:true});
  await expect(call("gl_finance",{...sale,target:crypto.randomUUID()})).resolves.toBeGreaterThan(sold);
  await login("authenticated",other);
  await expect(call("gl_offer",{...pref,expected:0,resale:true})).rejects.toThrow("Acesso");
});
it("exclui cadastro avulso com tombstone e preserva a oferta de contratos vinculados", async () => {
  await login("authenticated", user);
  const id=crypto.randomUUID();
  const created=await finance({action:"register",target:id,expected:0,kind:"supplier",name:"Fornecedor sem vínculo",state:"active",amount:0});
  const del={action:"catalogDelete",target:id,expected:created}, op=crypto.randomUUID();
  await expect(finance({target:id,expected:created})).rejects.toThrow("Informe a operação");
  const revision=await finance(del,op);
  expect(await finance(del,op)).toBe(revision);
  expect((await db.query("select body from gl_record where workspace=$1 and collection='register' and id=$2",[w,id])).rows[0].body).toBeNull();
  await expect(finance({...del,expected:0})).rejects.toThrow();
  const offer=(await db.query<{id:string;revision:number}>("select id,revision from gl_record r where workspace=$1 and collection='register' and body->>'kind'='offer' and exists(select 1 from gl_record s where s.workspace=r.workspace and s.collection='sales' and s.body->>'offer'=r.id) limit 1",[w])).rows[0];
  expect(offer).toBeDefined();
  await finance({action:"catalogDelete",target:offer.id,expected:offer.revision});
  expect((await db.query("select body->>'state' as state from gl_record where workspace=$1 and collection='register' and id=$2",[w,offer.id])).rows[0].state).toBe("archived");
});

it.each(["package","combo"])("remarca sessão de %s e desfaz respeitando baixa financeira, materiais e revisões", async type=>{
  await login("authenticated",user);
  const workspace=crypto.randomUUID(), id=crypto.randomUUID(), agreement=crypto.randomUUID(), staff=crypto.randomUUID();
  // Isolated, populated workspace. Exercise the public RPC as an authenticated editor.
  await db.exec("reset role");
  await db.query("insert into gl_workspace(id,name,revision) values($1,'Teste de sessão',9)",[workspace]);
  await db.query("insert into gl_membership values($1,$2,'editor')",[workspace,user]);
  const start="2036-06-03T10:00", next="2036-06-03T11:30";
  const body={start,duration:45,client:"cliente",service:"tratamento",professional:staff,status:"Confirmado",contractId:agreement,paid:2500,amount:9000,notes:"Retorno"};
  const seeds=[
    ["bookings",id,body],["sales",agreement,{date:"2036-06-01",expires:"2036-06-30",contract:{type},status:"Ativo"}],
    ["entries","sinal",{date:"2036-05-30",source:"bookings",origin:id,amount:2500}],
    ["register",staff,{kind:"professional",state:"active"}],["items","insumo",{stock:20}],
    ["register","pontos",{kind:"pointLot",client:"cliente",amount:9}],
  ] as const;
  for (const [i,[collection,key,data]] of seeds.entries()) {
    await db.query("insert into gl_record(workspace,collection,id,revision,body) values($1,$2,$3,$4,$5)",[workspace,collection,key,i+1,data]);
  }
  await login("authenticated",user);
  const booking=async()=> (await db.query<{revision:number;body:typeof body}>("select revision,body from gl_record where workspace=$1 and collection='bookings' and id=$2",[workspace,id])).rows[0];
  const ledger=async()=> (await db.query("select collection,id,revision,body from gl_record where workspace=$1 and collection not in ('bookings','audit') order by collection,id",[workspace])).rows;
  const initial=await ledger();
  const move=(expected:number,time:string,target=id,op=crypto.randomUUID())=>db.query("select gl_reschedule($1,$2,$3)",[workspace,op,JSON.stringify({action:"reschedule",target,expected,start:time,duration:45,professional:staff})]);
  const original=await booking(), op=crypto.randomUUID();
  await move(original.revision,next,id,op);
  await move(original.revision,next,id,op);
  const moved=await booking();
  expect(moved.body).toEqual({...body,start:next});
  await expect(move(original.revision,"2036-06-04T10:00")).rejects.toThrow("Conflito");
  await expect(move(moved.revision,"2036-07-03T10:00")).rejects.toThrow("vigência");
  await move(moved.revision,start);
  expect((await booking()).body).toEqual(body);
  await move((await booking()).revision,next);
  const blocker=crypto.randomUUID();
  await db.exec("reset role");
  await db.query("select gl_private.write_record($1,'bookings',$2,$3)",[workspace,blocker,body]);
  await login("authenticated",user);
  await expect(move((await booking()).revision,start)).rejects.toThrow("Horário ocupado");
  expect((await booking()).body.start).toBe(next);
  expect(await ledger()).toEqual(initial);
});
