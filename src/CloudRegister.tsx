import { sortedBy } from "./sorting";
import { ConfirmAction } from "./components/ConfirmAction";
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
        state: "active",
      });
      changed();
      select(undefined);
      form.reset();
      notify("Registro na fila de sincronização.");
    } catch (err) {
      notify(String(err));
    }
  }
  const visible = records.filter(r => r.collection === "register" && r.body?.kind && r.body.state !== "archived" && Object.hasOwn(types, r.body.kind));
  const suppliers = sortedBy(visible.filter(r => r.body?.kind === "supplier"), r => r.body?.description ?? "");
  const planned = visible.filter(r => r.body?.kind !== "supplier").sort((a,b) => (a.body?.date ?? "").localeCompare(b.body?.date ?? "") || a.revision-b.revision);
  return (
    <details>
      <summary><ListChecks size={17}/>Fornecedores, planejamento e metas</summary>
      {[...suppliers, ...planned].map((r) => (
          <article className="register-row" key={r.id}>
            {types[r.body!.kind as keyof typeof types]} · {r.body!.description}{" "}
            · {money(r.body!.amount ?? 0)} · {r.body!.date} ·{" "}
            {r.body!.state === "converted" ? "Convertido" : "Ativo"}{" "}
            {editable && <ConfirmAction title={"Excluir " + r.body?.description} description="O cadastro sairá das listas de seleção. Os lançamentos vinculados serão preservados." action={async () => {
              await db.enqueueCommand({action:"catalogDelete",target:r.id,expected:r.revision});
              changed();
              if (edit?.id === r.id) select(undefined);
            }} />}
            {editable && (
              <button onClick={() => select(r)}>Editar registro</button>
            )}
          </article>
        ))}
      {editable && (
        <form key={edit?.id ?? "novo"} onSubmit={save}>
          <label>
            Tipo
            <select name="kind" defaultValue={edit?.body?.kind}>
              {sortedBy(Object.entries(types), entry => entry[1])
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
