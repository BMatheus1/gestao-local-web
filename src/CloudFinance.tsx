import { CalendarClock, ChevronRight, X } from "lucide-react";
import { ConfirmAction } from "./components/ConfirmAction";
import { practiceSuggestions } from "./aesthetics";
import { ValuePicker } from "./components/ValuePicker";
import { units } from "./suggestions";
import CloudCalendar from "./CloudCalendar";
import CloudRecipe from "./CloudRecipe";
import CloudCart from "./CloudCart";
import CloudReport from "./CloudReport";
import { convert } from "./units";
import { useEffect, useRef, useState, type FormEvent } from "react";
import type { CloudCache, Entity, Command } from "./cloud-sync";
import { money, cents, quantity, today } from "./domain";
export default function CloudFinance({
  db,
  records,
  page,
  segment,
  editable,
  changed,
}: {
  db: CloudCache;
  records: Entity[];
  page: string;
  segment?: string;
  editable: boolean;
  changed: () => void;
}) {
  const allowed =
    page === "/agenda"
      ? ["booking"]
      : page === "/estoque"
        ? ["item", "buy"]
        : page === "/vendas"
          ? ["sell"]
          : ["expense", "aporte", "retirada", "prolabore"];
  const [action, choose] = useState(allowed[0]),
    [message, notify] = useState(""),
    [busy, lock] = useState(false);
  const [formVersion, resetForm] = useState(0);
  const [appointment, setAppointment] = useState<string>();
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (appointment && dialog.current && !dialog.current.open)
      dialog.current.showModal();
  }, [appointment]);
  const [accountFilter, setAccountFilter] = useState("all");
  const [newStart, setStart] = useState("");
  const [filter, setFilter] = useState("");
  const matches = (name?: string) =>
    (name ?? "")
      .toLocaleLowerCase("pt-BR")
      .includes(filter.trim().toLocaleLowerCase("pt-BR"));
  const items = records.filter((r) => r.collection === "items" && r.body);
  const charges = records.filter(
    (r) => ["bookings", "bills", "sales"].includes(r.collection) && r.body,
  );
  const movements = records.filter((r) => r.collection === "entries" && r.body);
  const cash = movements.reduce(
    (v, r) =>
      v +
      (["bills", "retirada", "prolabore"].includes(String(r.body!.source))
        ? -1
        : 1) *
        Number(r.body!.amount),
    0,
  );
  async function enqueue(cmd: Command) {
    await db.enqueueCommand(cmd);
    changed();
    notify(
      "Operação na fila. Os saldos refletem o último estado confirmado pelo servidor.",
    );
  }
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    lock(true);
    const form = event.currentTarget,
      f = new FormData(form),
      field = (k: string) => String(f.get(k) ?? "");
    try {
      const trade = action === "buy" || action === "sell";
      const cmd: Command = {
        action,
        target: trade ? field("item") : crypto.randomUUID(),
        date: today(),
      };
      if (trade && !cmd.target) throw Error("Selecione um produto.");
      if (!trade && !field("name").trim()) throw Error("Informe a descrição.");
      if (trade) {
        cmd.quantity = convert(
          quantity(field("quantity")),
          field("unit"),
          items.find((r) => r.id === cmd.target)?.body?.unit ?? "un",
        );
        cmd.paid = cents(field("paid"));
      } else cmd.name = field("name");
      if (field("due")) cmd.due = field("due");
      if (action === "item") cmd.unit = field("unit");
      if (action === "booking") {
        cmd.client = field("client");
        cmd.service = field("service");
        if (!cmd.client || !cmd.service)
          throw Error("Selecione cliente e serviço.");
        cmd.start = field("start");
        cmd.duration = Number(field("duration"));
      }
      if (action !== "sell") cmd.amount = cents(field("amount"));
      await enqueue(cmd);
      form.reset();
      resetForm((v) => v + 1);
      setStart("");
    } catch (err) {
      notify(String(err));
    } finally {
      lock(false);
    }
  }
  const selected = charges.find(
    (r) => r.id === appointment && r.collection === "bookings",
  );
  function renderCharge(r: Entity) {
    return (
      <article id={r.collection + r.id} tabIndex={-1} key={r.collection + r.id}>
        <strong>{r.body!.name}</strong>
        {r.collection === "bookings" && (
          <div className="badge-line">
            <span>{r.body?.status}</span>
            <span>
              {(r.body?.paid ?? 0) >= (r.body?.amount ?? 0)
                ? "Quitado"
                : r.body?.paid
                  ? "Pago em parte"
                  : "Sem recebimento"}
            </span>
          </div>
        )}
        <p>
          {r.body?.start &&
            new Date(r.body.start).toLocaleString("pt-BR", {
              dateStyle: "short",
              timeStyle: "short",
            })}{" "}
          · Total {money(Number(r.body!.amount))} · Pago{" "}
          {money(Number(r.body!.paid))} · Saldo{" "}
          {money(Number(r.body!.amount) - Number(r.body!.paid))}{" "}
          {r.body!.due &&
            Number(r.body!.paid) < Number(r.body!.amount) &&
            !["Cancelado", "Arquivado"].includes(r.body!.status ?? "") && (
              <strong>
                {r.body!.due < today()
                  ? "Vencido"
                  : r.body!.due === today()
                    ? "Vence hoje"
                    : "A vencer"}{" "}
                · {r.body!.due}
              </strong>
            )}
        </p>
        {editable && r.body!.status !== "Arquivado" && (
          <>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const form = e.currentTarget,
                  f = new FormData(form);
                try {
                  await enqueue({
                    action: "payment",
                    target: r.id,
                    collection: r.collection,
                    amount:
                      cents(String(f.get("amount"))) *
                      (f.get("mode") === "refund" ? -1 : 1),
                    expected: r.revision,
                    date: today(),
                  });
                  form.reset();
                } catch (err) {
                  notify(String(err));
                }
              }}
            >
              <label>
                Valor
                <input name="amount" inputMode="decimal" required />
              </label>
              <select name="mode" aria-label="Movimentação">
                <option>Pagamento</option>
                <option value="refund">Estorno</option>
              </select>
              <button>Salvar movimentação</button>
            </form>
            {r.collection === "sales" && (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const form = e.currentTarget,
                    fields = new FormData(form);
                  try {
                    await enqueue({
                      action: "return",
                      target: r.id,
                      item: String(fields.get("item")),
                      quantity: quantity(String(fields.get("quantity"))),
                      allowance: cents(String(fields.get("allowance"))),
                      expected: r.revision,
                      date: today(),
                    });
                    form.reset();
                  } catch (err) {
                    notify(String(err));
                  }
                }}
              >
                <label>
                  Item devolvido
                  <select required name="item">
                    {(
                      r.body!.lines ??
                      (r.body!.item
                        ? [
                            {
                              item: r.body!.item,
                              name: r.body!.name,
                              quantity: r.body!.quantity ?? 0,
                              returned: 0,
                            },
                          ]
                        : [])
                    )
                      .filter((l) => l.quantity > (l.returned ?? 0))
                      .map((l) => (
                        <option key={l.item} value={l.item}>
                          {l.name}
                        </option>
                      ))}
                  </select>
                </label>
                <label>
                  Quantidade devolvida
                  <input required name="quantity" />
                </label>
                <label>
                  Abatimento em reais
                  <input required name="allowance" defaultValue="0" />
                </label>
                <button>Registrar devolução física</button>
              </form>
            )}
            {r.collection === "bookings" &&
              r.body?.status === "Concluído" &&
              r.body.materialCost === undefined && (
                <button
                  onClick={async () => {
                    try {
                      const svc = records.find(
                        (x) =>
                          x.collection === "names" && x.id === r.body?.service,
                      );
                      if (!svc?.body?.pricing?.recipe.length)
                        throw Error(
                          "Configure primeiro a ficha de materiais do serviço.",
                        );
                      if (
                        confirm(
                          "Baixar os materiais da ficha deste atendimento?",
                        )
                      )
                        await enqueue({
                          action: "consume",
                          target: r.id,
                          expected: r.revision,
                          serviceRevision: svc.revision,
                          date: today(),
                        });
                    } catch (err) {
                      notify(String(err));
                    }
                  }}
                >
                  Consumir materiais da ficha
                </button>
              )}
            {r.collection === "bookings" && (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  try {
                    await enqueue({
                      action: "amend",
                      target: r.id,
                      collection: "bookings",
                      expected: r.revision,
                      amount: cents(
                        String(new FormData(e.currentTarget).get("newAmount")),
                      ),
                    });
                  } catch (err) {
                    notify(String(err));
                  }
                }}
              >
                <label>
                  Novo valor do atendimento
                  <input name="newAmount" required />
                </label>
                <button>Corrigir valor</button>
                <ConfirmAction
                  title="Arquivar atendimento"
                  description="O atendimento sairá da agenda e permanecerá no histórico. Quite ou estorne saldos conforme as regras do atendimento."
                  action={() =>
                    enqueue({
                      action: "archive",
                      target: r.id,
                      collection: "bookings",
                      expected: r.revision,
                    })
                  }
                />
              </form>
            )}
            {r.collection === "bookings" &&
              ["Concluído", "Cancelado"].map((status) => (
                <button
                  key={status}
                  onClick={() =>
                    enqueue({
                      action: "status",
                      target: r.id,
                      collection: r.collection,
                      expected: r.revision,
                      status,
                    }).catch((err) => notify(String(err)))
                  }
                >
                  {status}
                </button>
              ))}
          </>
        )}
      </article>
    );
  }
  return (
    <>
      {page === "/financeiro" && <CloudReport records={records} cash={cash} />}
      <section>
        <datalist id="inventory-units">
          {units.map((unit) => (
            <option key={unit} value={unit} />
          ))}
        </datalist>
        {["/estoque", "/vendas", "/financeiro"].includes(page) && (
          <label>
            Pesquisar registros
            <input
              type="search"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
            />
          </label>
        )}

        {page === "/agenda" && (
          <CloudCalendar
            records={records}
            onAppointment={setAppointment}
            create={
              editable
                ? (date) => {
                    choose("booking");
                    setStart(date + "T09:00");
                    requestAnimationFrame(() =>
                      document.getElementById("cloud-start")?.focus(),
                    );
                  }
                : undefined
            }
          />
        )}
        {editable && page !== "/servicos" && (
          <form key={formVersion} onSubmit={save}>
            <fieldset disabled={busy}>
              <label>
                Operação
                <select value={action} onChange={(e) => choose(e.target.value)}>
                  {Object.entries({
                    booking: "Confirmar atendimento",
                    expense: "Registrar despesa",
                    item: "Cadastrar produto",
                    buy: "Comprar produto",
                    sell: "Vender produto",
                    aporte: "Aporte",
                    retirada: "Retirada",
                    prolabore: "Pró-labore",
                  })
                    .filter(([k]) => allowed.includes(k))
                    .map(([k, v]) => (
                      <option value={k} key={k}>
                        {v}
                      </option>
                    ))}
                </select>
              </label>
              {action === "sell" || action === "buy" ? (
                <>
                  <ValuePicker
                    label="Produto"
                    name="item"
                    required
                    options={items.map((r) => ({
                      value: r.id,
                      label: r.body?.name ?? r.id,
                    }))}
                  />
                  <label>
                    Quantidade
                    <input required name="quantity" />
                  </label>
                  <label>
                    {action === "buy" ? "Pago agora" : "Recebido agora"}
                    <input name="paid" defaultValue="0" required />
                  </label>
                </>
              ) : action === "item" || action === "expense" ? (
                <ValuePicker
                  key={action}
                  label={
                    action === "item"
                      ? "Produto ou material"
                      : "Descrição da despesa"
                  }
                  name="name"
                  required
                  custom
                  options={practiceSuggestions(
                    segment,
                    action,
                    action === "item"
                      ? items.map((r) => r.body?.name ?? "")
                      : charges
                          .filter((r) => r.collection === "bills")
                          .map((r) => r.body?.name ?? ""),
                  ).map((value) => ({ label: value, value }))}
                />
              ) : (
                <label>
                  Descrição
                  <input required name="name" maxLength={120} />
                </label>
              )}
              {["buy", "sell", "item"].includes(action) && (
                <label>
                  Unidade
                  <input
                    name="unit"
                    list="inventory-units"
                    placeholder={
                      action === "item"
                        ? "un, kg, g, l ou ml"
                        : "Unidade do produto"
                    }
                    maxLength={16}
                  />
                </label>
              )}
              {["buy", "sell", "expense", "booking"].includes(action) && (
                <label>
                  Vencimento
                  <input
                    type="date"
                    name="due"
                    defaultValue={today()}
                    required
                  />
                </label>
              )}
              {action === "booking" && (
                <>
                  {(["client", "service"] as const).map((kind) => (
                    <ValuePicker
                      key={kind}
                      label={kind === "client" ? "Cliente" : "Serviço"}
                      name={kind}
                      required
                      options={records
                        .filter(
                          (r) =>
                            r.collection === "names" && r.body?.kind === kind,
                        )
                        .map((r) => ({
                          value: r.id,
                          label: r.body?.name ?? r.id,
                        }))}
                    />
                  ))}
                  <label>
                    Início
                    <input
                      id="cloud-start"
                      name="start"
                      required
                      type="datetime-local"
                      value={newStart}
                      onChange={(e) => setStart(e.target.value)}
                    />
                  </label>
                  <label>
                    Duração em minutos
                    <input
                      name="duration"
                      type="number"
                      required
                      min="1"
                      max="1440"
                      defaultValue="60"
                    />
                  </label>
                </>
              )}
              {action !== "sell" && (
                <label>
                  {action === "item" ? "Preço unitário" : "Valor total"}
                  <input required name="amount" inputMode="decimal" />
                </label>
              )}
              <button>Registrar operação</button>
            </fieldset>
          </form>
        )}
        {editable && page === "/servicos" && (
          <CloudRecipe records={records} enqueue={enqueue} />
        )}
        {editable && page === "/vendas" && (
          <CloudCart
            items={items}
            clients={records.filter(
              (r) => r.collection === "names" && r.body?.kind === "client",
            )}
            enqueue={enqueue}
          />
        )}
        {page === "/estoque" && <h3>Estoque confirmado</h3>}
        {page === "/estoque" &&
          items
            .filter((r) => matches(r.body?.name))
            .map((r) => (
              <p key={r.id}>
                {r.body!.name} · {Number(r.body!.quantity) / 1000}{" "}
                {r.body!.unit ?? "un"} · {money(Number(r.body!.value))}
              </p>
            ))}
        {["/financeiro", "/agenda", "/vendas"].includes(page) && (
          <h3>
            {page === "/agenda"
              ? "Histórico de atendimentos"
              : page === "/vendas"
                ? "Histórico de vendas"
                : "Contas a pagar e a receber"}
          </h3>
        )}
        {page === "/financeiro" && (
          <label>
            Filtrar contas
            <select
              value={accountFilter}
              onChange={(e) => setAccountFilter(e.target.value)}
            >
              <option value="all">Todas</option>
              <option value="receive">A receber</option>
              <option value="pay">A pagar</option>
              <option value="due">Vencidas</option>
            </select>
          </label>
        )}
        {charges
          .filter((r) => matches(r.body?.name))
          .filter(
            (r) =>
              page === "/financeiro" ||
              (page === "/agenda" && r.collection === "bookings") ||
              (page === "/vendas" && r.collection === "sales"),
          )
          .filter(
            (r) =>
              page !== "/financeiro" ||
              accountFilter === "all" ||
              (accountFilter === "pay" && r.collection === "bills") ||
              (accountFilter === "receive" && r.collection !== "bills") ||
              (accountFilter === "due" &&
                !["Cancelado", "Arquivado"].includes(r.body?.status ?? "") &&
                Boolean(
                  r.body?.due &&
                    r.body.due < today() &&
                    (r.body.paid ?? 0) < (r.body.amount ?? 0),
                )),
          )
          .map((r) =>
            page === "/agenda" ? (
              <button
                key={r.id}
                type="button"
                className="appointment-row secondary"
                onClick={() => setAppointment(r.id)}
              >
                <CalendarClock size={20} />
                <span>
                  <strong>{r.body?.name}</strong>
                  <small>
                    {r.body?.start?.replace("T", " ")} · {r.body?.status}
                  </small>
                </span>
                <ChevronRight size={18} />
              </button>
            ) : (
              renderCharge(r)
            ),
          )}
        {page === "/agenda" && (
          <dialog
            className="sheet appointment-sheet"
            ref={dialog}
            aria-labelledby="appointment-title"
            onClose={() => setAppointment(undefined)}
          >
            <div className="sheet-title">
              <h2 id="appointment-title">Detalhes do atendimento</h2>
              <button
                type="button"
                className="secondary icon-button"
                aria-label="Fechar atendimento"
                onClick={() => dialog.current?.close()}
              >
                <X size={18} />
              </button>
            </div>
            {selected && renderCharge(selected)}
            <p role="status">{message}</p>
          </dialog>
        )}

        <p role="status">{message}</p>
      </section>
    </>
  );
}
