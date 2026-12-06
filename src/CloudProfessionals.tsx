import { UsersRound } from "lucide-react";
import { useState, type FormEvent } from "react";
import { ConfirmAction } from "./components/ConfirmAction";
import type { Command, Entity } from "./cloud-sync";

export function ProfessionalOptions({
  records,
  current,
}: {
  records: Entity[];
  current?: string;
}) {
  return <>
    <option value="">Sem profissional</option>
    {records.filter((r) => r.body?.state === "active" || r.id === current).map((r) => (
      <option value={r.id} key={r.id}>{r.body?.name}</option>
    ))}
  </>;
}

export default function CloudProfessionals({
  records,
  enqueue,
}: {
  records: Entity[];
  enqueue: (command: Command) => Promise<void>;
}) {
  const [editing, setEditing] = useState<Entity>();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const save = (name: string, row?: Entity, state = "active") => enqueue({
    action: "register",
    target: row?.id ?? crypto.randomUUID(),
    expected: row?.revision ?? 0,
    kind: "professional",
    amount: 0,
    name,
    state,
  });
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const name = String(new FormData(form).get("name") ?? "").trim();
    if (!name || saving) return;
    setSaving(true);
    setError("");
    try {
      await save(name, editing);
      setEditing(undefined);
      form.reset();
    } catch (error) {
      setError(String(error));
    } finally {
      setSaving(false);
    }
  }
  return (
    <details className="operation-panel">
      <summary><UsersRound size={17}/>Gerenciar profissionais</summary>
      <form key={editing?.id ?? "new"} onSubmit={submit}>
        <label>
          Nome do profissional
          <input name="name" required maxLength={120} defaultValue={editing?.body?.name} />
        </label>
        <div className="actions">
          <button disabled={saving}>{editing ? "Salvar nome" : "Cadastrar profissional"}</button>
          {editing && <button type="button" className="secondary" onClick={() => setEditing(undefined)}>Voltar</button>}
        </div>
      </form>
      <p role="status">{error}</p>
      <div>
        {records.filter((r) => r.body?.state === "active").map((r) => (
          <article className="finance-record" key={r.id}>
            <strong>{r.body?.name}</strong>
            <div className="actions">
              <button type="button" className="secondary" onClick={() => setEditing(r)}>Editar</button>
              <ConfirmAction
                title={`Arquivar ${r.body?.name}`}
                description="Os atendimentos anteriores mantêm o vínculo. Remarque os atendimentos ativos antes de arquivar."
                action={() => save(r.body!.name ?? "", r, "archived")}
              />
            </div>
          </article>
        ))}
        {records.filter(r => r.body?.state === "archived").map(r => <div className="record-row" key={r.id}><span>{r.body?.name} · Arquivado</span><button type="button" className="secondary" onClick={() => save(r.body?.name ?? "", r).catch(error => setError(String(error)))}>Reativar profissional</button></div>)}
      </div>
    </details>
  );
}
