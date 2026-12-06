import { ListChecks } from "lucide-react";
import { useState, type FormEvent } from "react";
import type { CloudCache, Entity } from "./cloud-sync";
import { money, cents, today } from "./domain";
const types = {
  supplier: "Fornecedor",
  plan: "Planejamento",
  goal: "Meta",
  reserve: "Reserva",
  blockedDay: "Bloqueio de agenda",
};
export default function CloudRegister({
  db,
  records,
  editable,
  changed,
}: {
  db: CloudCache;
  records: Entity[];
  editable: boolean;
  changed: () => void;
}) {
  const [edit, select] = useState<Entity>(),
    [message, notify] = useState("");
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget,
      f = new FormData(form);
    try {
      await db.enqueueCommand({
        action: "register",
        target: edit?.id ?? crypto.randomUUID(),
        expected: edit?.revision ?? 0,
        kind: String(f.get("kind")),
        name: String(f.get("name")),
        amount: cents(String(f.get("amount"))),
        date: String(f.get("date")),
        state: String(f.get("state")),
      });
      changed();
      select(undefined);
      form.reset();
      notify("Registro na fila de sincronização.");
    } catch (err) {
      notify(String(err));
    }
  }
  return (
    <details>
      <summary><ListChecks size={17}/>Fornecedores, planejamento e metas</summary>
      {records
        .filter((r) => r.collection === "register" && r.body?.kind && Object.hasOwn(types, r.body.kind))
        .map((r) => (
          <p key={r.id}>
            {types[r.body!.kind as keyof typeof types]} · {r.body!.description}{" "}
            · {money(r.body!.amount ?? 0)} · {r.body!.date} ·{" "}
            {r.body!.state === "active" ? "Ativo" : "Arquivado"}{" "}
            {editable && (
              <button onClick={() => select(r)}>Editar registro</button>
            )}
          </p>
        ))}
      {editable && (
        <form key={edit?.id ?? "novo"} onSubmit={save}>
          <label>
            Tipo
            <select name="kind" defaultValue={edit?.body?.kind}>
              {Object.entries(types)
                .filter(([k]) => !edit || k === edit.body?.kind)
                .map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
            </select>
          </label>
          <label>
            Descrição
            <input
              name="name"
              required
              maxLength={200}
              defaultValue={edit?.body?.description}
            />
          </label>
          <label>
            Valor
            <input
              name="amount"
              required
              defaultValue={((edit?.body?.amount ?? 0) / 100)
                .toFixed(2)
                .replace(".", ",")}
            />
          </label>
          <label>
            Data
            <input
              name="date"
              type="date"
              required
              defaultValue={edit?.body?.date ?? today()}
            />
          </label>
          <label>
            Situação
            <select name="state" defaultValue={edit?.body?.state}>
              <option value="active">Ativo</option>
              <option value="archived">Arquivado</option>
            </select>
          </label>
          <button>Salvar registro</button>
          {edit && (
            <button type="button" onClick={() => select(undefined)}>
              Cancelar edição
            </button>
          )}
        </form>
      )}
      <p role="status">{message}</p>
    </details>
  );
}
