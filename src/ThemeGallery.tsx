import { sortedBy, sortedNames, searchKey } from "./sorting";
import { useState } from "react";
import { Check } from "lucide-react";
import { themes, themeStyles, themeStyle, isDarkPreset } from "./themes";
export default function ThemeGallery({
  active,
  select,
}: {
  active: string;
  select: (id: string, dark: boolean) => void;
}) {
  const [category, filter] = useState("Todos"),
    [mode, setMode] = useState("Todos"),
    [search, find] = useState("");
  const palettes = sortedBy(themes, theme => theme.name).filter(
    (p) =>
      (category === "Todos" || category === p.style) &&
      (mode === "Todos" || (mode === "Escuros") === isDarkPreset(p)) &&
      searchKey(p.name).includes(searchKey(search)),
  );
  return (
    <section className="palette-gallery" aria-label="Galeria de temas">
      <div className="field-grid">
        <label>
          Buscar tema
          <input
            type="search"
            value={search}
            onChange={(e) => find(e.target.value)}
          />
        </label>
        <label>
          Coleção
          <select value={category} onChange={(e) => filter(e.target.value)}>
            {["Todos", ...sortedNames(themeStyles.filter(name => name !== "Todos"))].map((v) => (
              <option key={v}>{v}</option>
            ))}
          </select>
        </label>
        <label>
          Luminosidade
          <select value={mode} onChange={(e) => setMode(e.target.value)}>
            {["Todos", "Claros", "Escuros"].map((v) => (
              <option key={v}>{v}</option>
            ))}
          </select>
        </label>
      </div>
      <div className="theme-grid" role="group" aria-label="Miniaturas de temas">
        {palettes.map((p) => (
          <button
            type="button"
            key={p.id}
            aria-label={p.name}
            aria-pressed={active === p.id}
            onClick={() => select(p.id, isDarkPreset(p))}
            style={themeStyle({
              theme_id: p.id,
              primary: p.primary,
              secondary: p.secondary,
            })}
          >
            <span className="theme-mini" aria-hidden="true">
              <i />
              <span>
                <b>Aa</b>
                <em />
                <em />
                <strong>
                  <i />
                  <i />
                  <i />
                  <i />
                  <i />
                </strong>
              </span>
            </span>
            <span className="theme-caption">
              <strong>{p.name}</strong>
              <small>
                {isDarkPreset(p) ? "Escuro" : "Claro"}{" "}
                {active === p.id && <Check size={13} />}
              </small>
            </span>
          </button>
        ))}
      </div>
      {!palettes.length && <p>Nenhum tema encontrado.</p>}
    </section>
  );
}
