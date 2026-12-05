import { useState, type FormEvent } from "react";
import type { Command, Entity } from "./cloud-sync";
import { cents, quantity, today } from "./domain";
export default function CloudCart({
  items,
  clients,
  enqueue,
}: {
  items: Entity[];
  clients: Entity[];
  enqueue: (cmd: Command) => Promise<void>;
}) {
  const [lines, setLines] = useState([crypto.randomUUID()]),
    [status, notify] = useState(""),
    [busy, lock] = useState(false);
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    lock(true);
    const form = event.currentTarget,
      f = new FormData(form);
    try {
      const basket = lines.map((k) => ({
        item: String(f.get("item" + k)),
        quantity: quantity(String(f.get("quantity" + k))),
      }));
      if (new Set(basket.map((l) => l.item)).size !== basket.length)
        throw Error("Use uma linha por produto.");
      await enqueue({
        action: "cart",
        target: crypto.randomUUID(),
        lines: basket,
        date: today(),
        due: String(f.get("due")),
        client: String(f.get("client")),
        count: Number(f.get("count")),
        paid: cents(String(f.get("paid"))),
        discount: cents(String(f.get("discount"))),
      });
      setLines([crypto.randomUUID()]);
      form.reset();
      notify("Venda enviada à fila.");
    } catch (err) {
      notify(String(err));
    } finally {
      lock(false);
    }
  }
  return (
    <details>
      <summary>Venda com itens e parcelas</summary>
      <form onSubmit={save}>
        <fieldset disabled={busy}>
          <label>
            Cliente
            <select name="client">
              <option value="">Sem identificação</option>
              {clients.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.body?.name}
                </option>
              ))}
            </select>
          </label>
          {lines.map((k) => (
            <div key={k}>
              <label>
                Produto
                <select name={"item" + k} required>
                  {items.map((i) => (
                    <option key={i.id} value={i.id}>
                      {i.body?.name} ({i.body?.unit ?? "un"})
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Quantidade
                <input required name={"quantity" + k} />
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
            <input required name="discount" defaultValue="0" />
          </label>
          <label>
            Recebido agora
            <input required name="paid" defaultValue="0" />
          </label>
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
          <button>Registrar venda</button>
        </fieldset>
      </form>
      <p role="status">{status}</p>
    </details>
  );
}
