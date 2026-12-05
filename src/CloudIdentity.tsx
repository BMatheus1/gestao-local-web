import { segments } from "./suggestions";
import { useState, type FormEvent } from "react";
import { type CloudCache, type Entity } from "./cloud-sync";
import { identitySchema } from "./identity";
import { identityTheme, themes } from "./themes";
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
  const [draft, setDraft] = useState({
    name: current?.name ?? "",
    palette: current?.palette ?? "",
    theme: current?.theme ?? "light",
    accent: current?.accent ?? "",
  });
  const [logo, setLogo] = useState(current?.logo ?? null),
    [message, notify] = useState("");
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    const parsed = identitySchema.safeParse({
      ...fields,
      accent: draft.accent || undefined,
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
        body: {
          ...parsed.data,
          logo,
          accent:
            parsed.data.accent ??
            themes.find((t) => t.id === draft.palette)?.primary ??
            themes[draft.theme === "dark" ? 1 : 0].primary,
        },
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
      <div className="identity-preview" style={identityTheme(draft)}>
        {logo && <img alt="Prévia do logo" src={logo} />}
        <div>
          <small>Prévia da identidade</small>
          <strong>{draft.name || "Gestão Local"}</strong>
        </div>
      </div>
      <form
        onSubmit={save}
        onChange={(event) => {
          const fields = new FormData(event.currentTarget);
          setDraft({
            name: String(fields.get("name") ?? ""),
            palette: String(fields.get("palette") ?? ""),
            theme: fields.get("theme") === "dark" ? "dark" : "light",
            accent: String(fields.get("accent") ?? ""),
          });
        }}
      >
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
              list={k === "segment" ? "business-segments" : undefined}
              required={k === "name"}
              defaultValue={current?.[k]}
              maxLength={k === "contact" ? 160 : 100}
            />
          </label>
        ))}
        <datalist id="business-segments">
          {segments.map((segment) => (
            <option key={segment} value={segment} />
          ))}
        </datalist>
        <label>
          Tema
          <select
            name="theme"
            value={draft.theme}
            onChange={(event) => {
              event.stopPropagation();
              setDraft({
                ...draft,
                theme: event.target.value === "dark" ? "dark" : "light",
              });
            }}
          >
            <option value="light">Claro</option>
            <option value="dark">Escuro</option>
          </select>
        </label>
        <label>
          Paleta
          <select
            name="palette"
            value={draft.palette}
            onChange={(event) => {
              event.stopPropagation();
              setDraft({ ...draft, palette: event.target.value, accent: "" });
            }}
          >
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
            value={draft.accent}
            placeholder="Cor da paleta"
            maxLength={7}
            pattern="#[0-9a-fA-F]{6}"
            onChange={(e) => setDraft({ ...draft, accent: e.target.value })}
          />
        </label>
        <label>
          Seletor visual
          <input
            aria-label="Seletor de cor de destaque"
            type="color"
            value={
              /^#[0-9a-f]{6}$/i.test(draft.accent)
                ? draft.accent
                : (themes.find((t) => t.id === draft.palette)?.primary ??
                  "#79591F")
            }
            onChange={(e) => {
              e.stopPropagation();
              setDraft({ ...draft, accent: e.target.value });
            }}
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
        <div className="quick-links">
          <button
            type="button"
            className="secondary"
            onClick={() =>
              setDraft({ ...draft, palette: "", theme: "light", accent: "" })
            }
          >
            Restaurar tema padrão
          </button>
          <button>Salvar identidade</button>
        </div>
      </form>
      <p role="status">{message}</p>
    </details>
  );
}
