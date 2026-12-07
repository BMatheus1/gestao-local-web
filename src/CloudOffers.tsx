import ActionLink from "./components/ActionLink";
import { businessToday,initialHours } from "./opening-hours";
import { PaymentDate } from "./CashCorrection";
import { useState, type FormEvent } from "react";

import { Layers3, Package } from "lucide-react";
import type { Entity, Command } from "./cloud-sync";
import { cents, decimal, money, today } from "./domain";
import { sortedBy } from "./sorting";
import { ConfirmAction } from "./components/ConfirmAction";
import { ValuePicker } from "./components/ValuePicker";

type Send = (cmd: Command) => Promise<void>;
export type OfferType = "combo" | "package";
const titles = { combo: "Combo", package: "Pacote" };
export function Features({
  entry,
  resale,
  pending,
  owner,
  send,
}: {
  entry?: Entity;
  resale: boolean;
  pending: boolean;
  owner: boolean;
  send: Send;
}) {
  const [message, setMessage] = useState("");
  return (
    <form
      key={[entry?.revision, resale, entry?.body?.combo, entry?.body?.package, entry?.body?.loyalty].join("-")}
      onSubmit={async (e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        try {
          await send({
            action: "features",
            target: "features",
            expected: entry?.revision ?? 0,
            ...Object.fromEntries(
              ["combo", "package", "loyalty", "resale"].map((k) => [
                k,
                data.has(k) ? "true" : "false",
              ]),
            ),
          });
          setMessage("Preferências na fila de sincronização.");
        } catch (err) {
          setMessage(String(err));
        }
      }}
    >
      <fieldset disabled={!owner || pending}>
        {(
          [
            ["resale", "Revenda de produtos"],
            ["combo", "Combos"],
            ["package", "Pacotes de sessões"],
            ["loyalty", "Programa de fidelidade"],
          ] as const
        ).map(([k, label]) => (
          <label key={k}>
            <input
              type="checkbox"
              name={k}
              defaultChecked={k === "resale" ? resale : entry?.body?.[k] ?? false}
            />
            <span>{label}{k === "resale" && <small className="feature-help">Permite comercializar produtos, controlar vendas e acompanhar o estoque destinado à revenda.</small>}</span>
          </label>
        ))}
        {owner && <button>Salvar funcionalidades</button>}
      </fieldset>
      <p role="status">{message}</p>
    </form>
  );
}
export function sessionAvailability(contract: Entity, records: Entity[]) {
  const offer = contract.body?.contract;
  const used = records.filter(
    (r) =>
      r.collection === "bookings" &&
      r.body?.contractId === contract.id &&
      ["Confirmado", "Agendado", "Em atendimento", "Concluído"].includes(
        r.body.status ?? "",
      ),
  );
  return (offer?.lines ?? []).map((line) => ({
    ...line,
    free: offer?.together
      ? Math.max(0, 1 - used.length)
      : Math.max(
          0,
          line.quantity -
            used.filter((r) => r.body?.service === line.item).length,
        ),
  }));
}
export function ContractCard({
  row,
  records,
  send,
}: {
  row: Entity;
  records: Entity[];
  send?: Send;
}) {
  const b = row.body!,
    offer = b.contract!;
  const bookings = records
    .filter((r) => r.collection === "bookings" && r.body?.contractId === row.id)
    .sort((a, b) => (a.body?.start ?? "").localeCompare(b.body?.start ?? ""));
  const total = offer.together
    ? 1
    : offer.lines.reduce((n, l) => n + l.quantity, 0);
  const done = bookings.filter((r) => r.body?.status === "Concluído").length;
  const reserved = bookings.filter((r) =>
    ["Agendado", "Confirmado", "Em atendimento"].includes(r.body?.status ?? ""),
  );
  const [message, say] = useState("");
  return (
    <article className="offer-card">
      <h3>{b.name}</h3>
      <p>
        {records.find((r) => r.collection === "names" && r.id === b.client)
          ?.body?.name ?? b.clientName}{" "}
        · {b.status}
      </p>
      <progress value={done} max={total} />
      <p>
        {done} de {total} sessões utilizadas · {total-done} restantes · {reserved.length} reservadas
      </p>
      <p>
        Contratado {money(b.historicalAmount ?? b.amount ?? 0)} · Recebido{" "}
        {money(b.paid ?? 0)} · Saldo {money((b.amount ?? 0) - (b.paid ?? 0))}
      </p>
      {send && (
        <ActionLink to={"/financeiro?visao=contas&registro=sales:" + row.id}>
          Consultar pagamentos
        </ActionLink>
      )}
      <small>
        {b.expires
          ? "Validade até " + b.expires.split("-").reverse().join("/")
          : "Sem vencimento"}
      </small>
      {reserved.length > 0 && (
        <p>Próxima sessão · {reserved[0].body?.start?.replace("T", " às ")}</p>
      )}
      {send &&
        b.status === "Ativo" &&
        (!b.expires || b.expires >= today()) &&
        done + reserved.length < total && (
          <ActionLink
            to={"/agenda?novo=1&cliente=" + b.client + "&contrato=" + row.id}
          >
            Agendar sessão
          </ActionLink>
        )}
      <details>
        <summary>Histórico de sessões</summary>
        {bookings.length ? (
          bookings.map((r) => (
            <p key={r.id}>
              {r.body?.start?.replace("T", " · ")} · {r.body?.name} ·{" "}
              {r.body?.status}
            </p>
          ))
        ) : (
          <p>Nenhuma sessão agendada.</p>
        )}
      </details>
      {send && b.status === "Ativo" && (
        <details>
          <summary>Encerrar contrato</summary>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              try {
                await send({
                  action: "contractCancel",
                  target: row.id,
                  expected: row.revision,
                  retained: cents(String(f.get("retained"))),
                  reason: String(f.get("reason")),
                  date: String(f.get("date")),
                });
                say("Encerramento na fila de sincronização.");
              } catch (err) {
                say(String(err));
              }
            }}
          >
            <p>
              Desmarque as sessões reservadas. Informe o valor que continuará
              devido pelos serviços prestados. Registre separadamente qualquer
              devolução de dinheiro.
            </p>
            <label>
              Data do encerramento<input type="date" name="date" required min={b.date} max={businessToday(records.find(r=>r.id==="opening-hours" && r.collection==="register")?.body?.hours ?? initialHours())} defaultValue={businessToday(records.find(r=>r.id==="opening-hours" && r.collection==="register")?.body?.hours ?? initialHours())}/>
            </label><label>
              Valor final devido
              <input required inputMode="decimal" name="retained" />
            </label>
            <label>
              Motivo
              <input required maxLength={250} name="reason" />
            </label>
            <button>Confirmar encerramento</button>
          </form>
        </details>
      )}
      <p role="status">{message}</p>
    </article>
  );
}
export default function CloudOffers({
  type,
  records,
  enabled,
  send,
  initialClient = "",
}: {
  initialClient?: string;
  type: OfferType;
  records: Entity[];
  enabled: boolean;
  send?: Send;
}) {
  const [busy, lock] = useState(false);
  const [edit, setEdit] = useState<Entity | null | undefined>(),
    [buy, setBuy] = useState<Entity>(),
    [query, search] = useState(""),
    [message, say] = useState("");
  const alphabetical = sortedBy(records, row => row.body?.name ?? "");
  const services = alphabetical.filter(
    (r) => r.collection === "names" && r.body?.kind === "service",
  );
  const [selected, select] = useState<Record<string, number>>({}),
    [discount, setDiscount] = useState("0"),
    [mode, setMode] = useState("fixed");
  const lines = Object.entries(selected)
    .filter(([, n]) => n > 0)
    .map(([item, quantity]) => ({ item, quantity }));
  const sum = (field: "price" | "cost" | "duration") =>
    lines.reduce(
      (n, l) =>
        n +
        l.quantity *
          (services.find((s) => s.id === l.item)?.body?.[field] ??
            (field === "duration" ? 60 : 0)),
      0,
    );
  const individual = sum("price"),
    cost = sum("cost"),
    numeric = Number(discount.replace(",", ".")),
    benefit = Math.round(
      mode === "percent" ? (individual * numeric) / 100 : numeric * 100,
    ),
    price = individual - benefit;
  function open(r: Entity | null) {
    setEdit(r);
    setBuy(undefined);
    select(
      Object.fromEntries(
        (r?.body?.lines ?? []).map((l) => [l.item, l.quantity]),
      ),
    );
    setMode("fixed");
    setDiscount(decimal(r?.body?.discount ?? 0));
    search("");
    say("");
  }
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!send || busy) return;
    lock(true);
    const f = new FormData(e.currentTarget),
      v = (k: string) => String(f.get(k) ?? "");
    try {
      if (buy)
        await send({
          action: "contract",
          target: crypto.randomUUID(),
          offer: buy.id,
          expected: buy.revision,
          client: v("client"),
          date: v("date"),
          paid: cents(v("paid")),paymentDate:v("paymentDate"),
          discount: cents(v("extra")),
          installments: Number(v("parts")),
          notes: v("notes"),
        });
      else {
        if (!lines.length) throw Error("Selecione ao menos um serviço.");
        await send({
          action: "offer",
          target: edit?.id ?? crypto.randomUUID(),
          expected: edit?.revision ?? 0,
          type,
          together: String(f.has("together")),
          name: v("name"),
          notes: v("notes"),
          description: v("description"),
          state: "active",
          discount: cents(discount),
          discountKind: mode,
          validDays: Number(v("validDays")),
          intervalDays: Number(v("intervalDays")),
          lines,
        });
      }
      setEdit(undefined);
      setBuy(undefined);
      say("Registro na fila de sincronização.");
    } catch (err) {
      say(String(err));
    } finally {
      lock(false);
    }
  }
  const offers = alphabetical.filter(
    (r) =>
      r.collection === "register" &&
      r.body?.kind === "offer" &&
      r.body.type === type && r.body.state !== "archived",
  );
  return (
    <section className="commercial-panel">
      <h2>
        {type === "combo" ? <Layers3 size={19} /> : <Package size={19} />}{" "}
        {titles[type]}s
      </h2>
      {enabled && send && edit === undefined && !buy && (
        <button onClick={() => open(null)}>
          Criar {titles[type].toLowerCase()}
        </button>
      )}
      {edit !== undefined && (
        <form onSubmit={save}>
          <label>
            Nome
            <input
              name="name"
              required
              maxLength={120}
              defaultValue={edit?.body?.name}
            />
          </label>
          <label>
            Descrição
            <input
              name="description"
              maxLength={500}
              defaultValue={edit?.body?.description}
            />
          </label>
          <label>
            Buscar serviços
            <input
              type="search"
              value={query}
              onChange={(e) => search(e.target.value)}
            />
          </label>
          {services
            .filter((r) =>
              r.body?.name
                ?.toLocaleLowerCase()
                .includes(query.toLocaleLowerCase()),
            )
            .map((r) => (
              <label className="offer-line" key={r.id}>
                {r.body?.name} · {money(r.body?.price ?? 0)}
                <input
                  aria-label={"Quantidade de " + r.body?.name}
                  type="number"
                  min={0}
                  max={100}
                  value={selected[r.id] ?? 0}
                  onChange={(e) =>
                    select({ ...selected, [r.id]: Number(e.target.value) })
                  }
                />
              </label>
            ))}
          <div className="field-grid">
            <label>
              Tipo de desconto
              <select value={mode} onChange={(e) => setMode(e.target.value)}>
                {sortedBy([["fixed","Valor em reais"],["percent","Percentual"]], entry => entry[1])
                  .map(([value,label]) => <option key={value} value={value}>{label}</option>)}
              </select>
            </label>
            <label>
              Desconto
              <input
                inputMode="decimal"
                required
                value={discount}
                onChange={(e) => setDiscount(e.target.value)}
              />
            </label>
            <label>
              Validade em dias (opcional)
              <input
                name="validDays"
                type="number"
                min={0}
                max={3650}
                defaultValue={edit?.body?.validDays || ""}
              />
            </label>
            <label>
              Intervalo sugerido em dias
              <input
                type="number"
                min={0}
                max={3650}
                name="intervalDays"
                defaultValue={edit?.body?.intervalDays || ""}
              />
            </label>
          </div>
          <p>
            Total individual {money(individual)} · Economia{" "}
            {money(benefit || 0)} · Preço final {money(price || 0)}
          </p>
          <p>
            {sum("duration")} min · Custo {money(cost)} · Lucro bruto estimado{" "}
            {money(price - cost || 0)} · Margem{" "}
            {price > 0
              ? (((price - cost) * 100) / price).toFixed(1) + "%"
              : "—"}
          </p>
          {type === "combo" && (
            <label>
              <input
                type="checkbox"
                name="together"
                defaultChecked={edit?.body?.together}
              />
              Realizar todos os serviços no mesmo atendimento
            </label>
          )}
          <label>
            Observações
            <textarea
              name="notes"
              maxLength={500}
              defaultValue={edit?.body?.notes}
            />
          </label>

          <button disabled={busy}>Salvar {titles[type].toLowerCase()}</button>
          <button
            type="button"
            className="secondary"
            onClick={() => setEdit(undefined)}
          >
            Voltar
          </button>
        </form>
      )}
      {buy && (
        <form onSubmit={save}>
          <h3>Contratar {buy.body?.name}</h3>
          <p>{money(buy.body?.amount ?? 0)}</p>
          <ValuePicker
            required
            label="Cliente do contrato"
            name="client"
            defaultValue={initialClient}
            options={records
              .filter(
                (r) => r.collection === "names" && r.body?.kind === "client",
              )
              .map((r) => ({ value: r.id, label: r.body!.name! }))}
          />
          <div className="field-grid">
            <label>
              Data
              <input name="date" type="date" defaultValue={today()} required />
            </label>
            <label>
              Desconto adicional
              <input name="extra" defaultValue="0" inputMode="decimal" />
            </label>
            <label>
              Sinal recebido
              <input name="paid" defaultValue="0" inputMode="decimal" />
            </label>
            <PaymentDate day={businessToday(records.find(r=>r.collection==="register"&&r.id==="opening-hours")?.body?.hours ?? initialHours())}/>
            <label>
              Parcelas mensais
              <input
                name="parts"
                type="number"
                defaultValue={1}
                min={1}
                max={36}
              />
            </label>
          </div>
          <label>
            Observações
            <textarea name="notes" maxLength={500} />
          </label>
          <button disabled={busy}>Confirmar contratação</button>
          <button
            type="button"
            className="secondary"
            onClick={() => setBuy(undefined)}
          >
            Voltar
          </button>
        </form>
      )}
      {edit === undefined &&
        !buy &&
        offers.map((r) => (
          <article key={r.id} className="offer-card">
            <h3>{r.body?.name}</h3>
            <p>
              {r.body?.lines
                ?.map((l) => l.quantity + " × " + l.name)
                .join(" · ")}
            </p>
            <strong>{money(r.body?.amount ?? 0)}</strong>
            <small>{r.body?.state === "active" ? "Ativo" : "Inativo"}</small>
            {enabled && send && (
              <div>
                <button className="secondary" onClick={() => open(r)}>
                  Editar
                </button>
                <ConfirmAction title={"Excluir " + r.body?.name} description="A oferta sairá do catálogo. Contratos e sessões já registrados continuarão disponíveis." action={() => send({action:"catalogDelete",target:r.id,expected:r.revision})} />
                {r.body?.state === "active" && (
                  r.body.lines?.some(line => !services.some(service => service.id === line.item))
                    ? <small>Atualize os serviços desta oferta para contratar.</small>
                    : <button onClick={() => setBuy(r)}>Contratar</button>
                )}
              </div>
            )}
          </article>
        ))}
      {edit === undefined && !buy && !offers.length && (
        <p>Nenhum {titles[type].toLowerCase()} cadastrado.</p>
      )}
      <p role="status">{message}</p>
      {records
        .filter(
          (r) => r.collection === "sales" && r.body?.contract?.type === type,
        )
        .map((r) => (
          <ContractCard key={r.id} row={r} records={records} send={send} />
        ))}
    </section>
  );
}
