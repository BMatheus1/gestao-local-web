import { useState, type FormEvent } from "react";
import { sortedBy, sortedNames } from "./sorting";
import { Tags, Pencil, Plus } from "lucide-react";
import type { Entity, CloudCache } from "./cloud-sync";
import { ConfirmAction } from "./components/ConfirmAction";

export type CategoryCatalog = Partial<
  Record<"services" | "items" | "expenses", string[]>
>;
const groups = {
  services: "Serviços",
  items: "Produtos e materiais",
  expenses: "Despesas",
} as const;
const normalize = (value: string) =>
  value
    .trim()
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLocaleLowerCase("pt-BR");
export function categoryOptions(values: (string | undefined)[]) {
  const unique = new Map<string, string>();
  for (const value of values) {
    if (value?.trim() && !unique.has(normalize(value)))
      unique.set(normalize(value), value.trim());
  }
  return sortedNames([...unique.values()]);
}
export default function CategorySettings({
  identity,
  db,
  changed,
}: {
  identity: Entity;
  db: CloudCache;
  changed: () => void;
}) {
  const [group, setGroup] = useState<keyof CategoryCatalog>("services"),
    [edit, setEdit] = useState<string>(),
    [draft, setDraft] = useState(""),
    [status, notify] = useState("");
  const catalog: CategoryCatalog = identity.body?.catalog ?? {};
  const values = sortedNames(catalog[group] ?? []);
  async function save(next: string[]) {
    if (!identity.body?.name)
      throw Error("Salve primeiro a identidade do estabelecimento.");
    await db.enqueue({
      ...identity,
      body: {
        name: identity.body.name,
        catalog: { ...catalog, [group]: next },
      },
    });
    changed();
    notify("Alteração na fila de sincronização.");
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const clean = draft.trim();
    if (
      !clean ||
      values.some((v) => v !== edit && normalize(v) === normalize(clean))
    ) {
      notify("Informe um nome de categoria diferente.");
      return;
    }
    try {
      await save(
        edit ? values.map((v) => (v === edit ? clean : v)) : [...values, clean],
      );
      setEdit(undefined);
      setDraft("");
    } catch {
      notify(
        "Já existe uma alteração de identidade pendente. Sincronize antes de salvar.",
      );
    }
  }
  return (
    <details className="settings-group">
      <summary>
        <Tags size={18} /> Categorias compartilhadas
      </summary>
      <label>
        Catálogo
        <select
          value={group}
          onChange={(event) => {
            setGroup(event.target.value as keyof CategoryCatalog);
            setEdit(undefined);
            setDraft("");
          }}
        >
          {sortedBy(Object.entries(groups), entry => entry[1]).map(([key, label]) => (
            <option key={key} value={key}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <div className="module-rows">
        {values.map((value) => (
          <div key={value}>
            <strong>{value}</strong>
            <div className="module-actions">
              <button
                type="button"
                className="secondary icon-button"
                aria-label={"Editar " + value}
                title="Editar categoria"
                onClick={() => {
                  setEdit(value);
                  setDraft(value);
                }}
              >
                <Pencil size={16} />
              </button>
              <ConfirmAction
                title={"Excluir categoria " + value}
                description="Remove a categoria das sugestões configuradas. Os lançamentos existentes mantêm a classificação que foi salva."
                action={() => save(values.filter((v) => v !== value))}
              />
            </div>
          </div>
        ))}
      </div>
      <form className="field-grid" onSubmit={submit}>
        <label>
          {edit ? "Novo nome" : "Nome da categoria"}
          <input
            required
            maxLength={80}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
          />
        </label>
        <button>
          {edit ? (
            "Salvar categoria"
          ) : (
            <>
              <Plus size={16} /> Adicionar categoria
            </>
          )}
        </button>
      </form>
      <p role="status">{status}</p>
    </details>
  );
}
