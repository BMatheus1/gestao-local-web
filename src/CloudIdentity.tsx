import { useState, type FormEvent } from "react";
import { type CloudCache, type Entity } from "./cloud-sync";
import { identitySchema } from "./identity";
import { themes } from "./themes";
export default function CloudIdentity({
  entity,
  workspace,
  db,
  changed,
}: {
  entity?: Entity;
  workspace: string;
  db: CloudCache;
  changed: () => void;
}) {
  const current = entity?.body;
  const [logo, setLogo] = useState(current?.logo ?? null),
    [message, notify] = useState("");
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    const parsed = identitySchema.safeParse({
      ...fields,
      logo: logo ?? undefined,
    });
    if (!parsed.success) {
      notify("Revise os campos da identidade.");
      return;
    }
    try {
      await db.enqueue({
        collection: "identity",
        id: workspace,
        revision: entity?.revision ?? 0,
        body: { ...parsed.data, logo },
      });
      changed();
      notify("Identidade na fila de sincronização.");
    } catch {
      notify("Conclua a sincronização da alteração anterior.");
    }
  }
  return (
    <details>
      <summary>Identidade visual</summary>
      <form onSubmit={save}>
        {(
          [
            ["name", "Nome"],
            ["owner", "Responsável"],
            ["segment", "Segmento"],
            ["contact", "Contato"],
          ] as const
        ).map(([k, label]) => (
          <label key={k}>
            {label}
            <input
              name={k}
              required={k === "name"}
              defaultValue={current?.[k]}
              maxLength={k === "contact" ? 160 : 100}
            />
          </label>
        ))}
        <label>
          Tema
          <select name="theme" defaultValue={current?.theme}>
            <option value="light">Claro</option>
            <option value="dark">Escuro</option>
          </select>
        </label>
        <label>
          Paleta
          <select name="palette" defaultValue={current?.palette}>
            <option value="">Padrão</option>
            {themes.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Destaque
          <input
            name="accent"
            type="color"
            defaultValue={current?.accent ?? "#173c36"}
          />
        </label>
        <label>
          Logo
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              if (
                file.size > 290000 ||
                !["image/png", "image/jpeg", "image/webp"].includes(file.type)
              ) {
                notify("Selecione PNG, JPEG ou WebP até 290 KB.");
                return;
              }
              const reader = new FileReader();
              reader.onload = () => setLogo(String(reader.result));
              reader.onerror = () => notify("Erro de leitura.");
              reader.readAsDataURL(file);
            }}
          />
        </label>
        {logo && (
          <button type="button" onClick={() => setLogo(null)}>
            Remover logo
          </button>
        )}
        <button>Salvar identidade</button>
      </form>
      <p role="status">{message}</p>
    </details>
  );
}
