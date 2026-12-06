import { PaymentDate } from "./CashCorrection";
import { ValuePicker } from "./components/ValuePicker";
import { useState, type FormEvent } from "react";
import type { Command, Entity } from "./cloud-sync";
import { cents, money, quantity, today } from "./domain";
export default function CloudCart({
  day, items,
  clients,
  enqueue,
  done,
}: {
  day:string; items: Entity[];
  clients: Entity[];
  enqueue: (cmd: Command) => Promise<void>;
  done: () => void;
}) {
  const [lines, setLines] = useState([crypto.randomUUID()]),
    [status, notify] = useState(""),
    [busy, lock] = useState(false);
  const [draft, setDraft] = useState<Record<string, { item?: string; quantity?: string }>>({});
  const [discount, setDiscount] = useState("0");
  const priceByItem = new Map(items.map((r) => [r.id, r.body?.price ?? 0]));
  function previewValue(input: string, parse: (value: string) => number) {
    try { return parse(input); } catch { return 0; }
  }
  const subtotal = lines.reduce((sum, id) => {
    const line = draft[id];
    return sum + Math.round((priceByItem.get(line?.item ?? "") ?? 0) * previewValue(line?.quantity ?? "", quantity) / 1000);
  }, 0);
  const total = subtotal - previewValue(discount, cents);
  function updateLine(id: string, patch: { item?: string; quantity?: string }) {
    setDraft((previous) => ({ ...previous, [id]: { ...previous[id], ...patch } }));
  }
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    lock(true);
    const form = event.currentTarget,
      f = new FormData(form);
    try {
      const basket = lines.map((k) => ({
        item: String(f.get("item" + k) ?? ""),
        quantity: quantity(String(f.get("quantity" + k))),
      }));
      if (basket.some((line) => !line.item))
        throw Error("Selecione o produto de cada linha.");
      if (new Set(basket.map((l) => l.item)).size !== basket.length)
        throw Error("Use uma linha por produto.");
      await enqueue({
        action: "cart",
        target: crypto.randomUUID(),
        lines: basket,
        date: String(f.get("date")), paymentDate:String(f.get("paymentDate")),
        due: String(f.get("due")),
        client: String(f.get("client")),
        count: Number(f.get("count")),
        paid: cents(String(f.get("paid"))),
        discount: cents(String(f.get("discount"))),
      });
      setLines([crypto.randomUUID()]);
      form.reset();
      done();
    } catch (err) {
      notify(String(err));
    } finally {
      lock(false);
    }
  }
  return (
    <>
      <form onSubmit={save}>
        <fieldset disabled={busy}>
          <label>Data da venda<input name="date" type="date" defaultValue={day} max={day} required/></label>
          <ValuePicker
            label="Cliente"
            name="client"
            options={clients.map((c) => ({
              value: c.id,
              label: c.body?.name ?? c.id,
            }))}
          />
          {lines.map((k) => (
            <div key={k}>
              <ValuePicker
                label="Produto"
                name={"item" + k}
                required
                onValueChange={(item) => updateLine(k, { item })}
                options={items.map((i) => ({
                  value: i.id,
                  label:
                    (i.body?.name ?? i.id) +
                    " (" +
                    (i.body?.unit ?? "un") +
                    ")",
                }))}
              />
              <label>
                Quantidade
                <input required name={"quantity" + k} inputMode="decimal" value={draft[k]?.quantity ?? ""} onChange={(e) => updateLine(k, { quantity: e.target.value })} />
              </label>
              {lines.length > 1 && (
                <button
                  type="button"
                  onClick={() => setLines(lines.filter((id) => id !== k))}
                >
                  Remover item
                </button>
              )}
            </div>
          ))}
          <button
            type="button"
            disabled={lines.length >= 100}
            onClick={() => setLines([...lines, crypto.randomUUID()])}
          >
            Adicionar item
          </button>
          <label>
            Desconto em reais
            <input required name="discount" inputMode="decimal" value={discount} onChange={(e) => setDiscount(e.target.value)} />
          </label>
          <label>
            Recebido agora
            <input required name="paid" defaultValue="0" />
          </label>
          <PaymentDate day={day}/>
          <label>
            Parcelas
            <input
              name="count"
              required
              type="number"
              min="1"
              max="60"
              defaultValue="1"
            />
          </label>
          <label>
            Primeiro vencimento
            <input name="due" type="date" required defaultValue={today()} />
          </label>
          <div className="cart-totals">
            <span>Subtotal <b>{money(subtotal)}</b></span>
            <strong>Total <b>{money(Math.max(0, total))}</b></strong>
            <button className="overview-primary">Registrar venda</button>
          </div>
        </fieldset>
      </form>
      <p role="status">{status}</p>
    </>
  );
}
