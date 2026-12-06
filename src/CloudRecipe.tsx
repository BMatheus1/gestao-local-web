import { FlaskConical } from "lucide-react";
import { useState, type FormEvent } from "react";
import type { Entity, Command } from "./cloud-sync";
import { quantity } from "./domain";
export default function CloudRecipe({
  records,
  enqueue,
}: {
  records: Entity[];
  enqueue: (cmd: Command) => Promise<void>;
}) {
  const services = records.filter(
    (r) => r.collection === "names" && r.body?.kind === "service",
  );
  const items = records.filter(
    (r) =>
      r.collection === "items" &&
      r.body &&
      r.body.state !== "archived" &&
      !["Revenda", "Equipamento"].includes(r.body.use ?? ""),
  );
  const [service, select] = useState<Entity>(),
    [status, notify] = useState("");
  const [query, search] = useState("");
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!service) return;
    const data = new FormData(event.currentTarget);
    try {
      const lines = items
        .filter((r) => String(data.get(r.id) ?? "").trim())
        .map((r) => ({
          item: r.id,
          quantity: quantity(String(data.get(r.id))),
        }));
      await enqueue({
        action: "recipe",
        target: service.id,
        expected: service.revision,
        lines,
      });
      select(undefined);
      notify("Ficha na fila de sincronização.");
    } catch (err) {
      notify(String(err));
    }
  }
  return (
    <details>
      <summary><FlaskConical size={17}/>Ficha de materiais por serviço</summary>
      <label>
        Serviço
        <select
          value={service?.id ?? ""}
          onChange={(e) =>
            select(services.find((r) => r.id === e.target.value))
          }
        >
          <option value="">Selecionar</option>
          {services.map((r) => (
            <option key={r.id} value={r.id}>
              {r.body?.name}
            </option>
          ))}
        </select>
      </label>
      {service && (
        <form key={service.id} onSubmit={save}>
          <label>
            Filtrar materiais
            <input
              type="search"
              value={query}
              onChange={(e) => search(e.target.value)}
            />
          </label>
          {items.map((r) => {
            const qty = service.body?.pricing?.recipe.find(
              (l) => l.item === r.id,
            )?.quantity;
            return (
              <label
                key={r.id}
                className="recipe-material"
                hidden={
                  !r.body?.name
                    ?.toLocaleLowerCase("pt-BR")
                    .includes(query.trim().toLocaleLowerCase("pt-BR"))
                }
              >
                {r.body?.name} ({r.body?.unit ?? "un"})
                <input
                  name={r.id}
                  defaultValue={qty ? String(qty / 1000).replace(".", ",") : ""}
                />
              </label>
            );
          })}
          <button>Salvar ficha de materiais</button>
        </form>
      )}
      <p role="status">{status}</p>
    </details>
  );
}
