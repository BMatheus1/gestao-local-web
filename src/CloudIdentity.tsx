import ColorField from "./components/ColorField";
import { SlidersHorizontal } from "lucide-react";
import { sortedBy } from "./sorting";
import { useRef, useState, type FormEvent } from "react";
import ThemeGallery from "./ThemeGallery";
import { Check, Palette, ScanFace, Store } from "lucide-react";
import type { CloudCache, Entity } from "./cloud-sync";
import { identitySchema } from "./identity";
import { identityTheme, themes } from "./themes";
import {
  areas,
  decodePractice,
  encodePractice,
  type AreaId,
} from "./aesthetics";
import BrandImage from "./components/BrandImage";
import { Button } from "./components/ui/button";

export default function CloudIdentity({
  entity,
  workspace,
  db,
  changed,
  name,
  onboarding = false,
  section,
}: {
  entity?: Entity;
  workspace: string;
  db: CloudCache;
  changed: () => void;
  name: string;
  onboarding?: boolean;
  section?: "business" | "practice" | "appearance";
}) {
  const current = entity?.body;
  const original = decodePractice(current?.segment);
  const identityForm=useRef<HTMLFormElement>(null);
  const [draft, updateDraft] = useState({
    name: current?.name ?? name,
    displayName: current?.displayName ?? "",
    secondary: current?.secondary ?? "",
    palette: current?.palette ?? "",
    theme: current?.theme ?? "light",
    accent: current?.accent ?? "",
  });
  function setDraft(next:typeof draft){
    updateDraft(next);
    identityForm.current?.dispatchEvent(new Event("input",{bubbles:true}));
  }
  const [logo, setLogo] = useState(current?.logo ?? null),
    [message, notify] = useState(""),
    [busy, setBusy] = useState(false);
  const [practice, setPractice] = useState(original),
    [custom, setCustom] = useState(Boolean(original.custom));
  const [step, setStage] = useState("business");
  const stage = section ?? step;
  const preset =
    themes.find((t) => t.id === draft.palette) ??
    themes[draft.theme === "dark" ? 1 : 0];
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const data = Object.fromEntries(new FormData(event.currentTarget));
    const segment =
      JSON.stringify(practice) === JSON.stringify(original)
        ? (current?.segment ?? "")
        : encodePractice(
            practice.selected,
            practice.enabled,
            custom ? practice.custom : "",
          );
    const parsed = identitySchema.safeParse({
      ...data,
      ...draft,
      segment,
      accent: draft.accent || undefined,
      secondary: draft.secondary || undefined,
      logo: logo ?? undefined,
    });
    if (!parsed.success) {
      notify("Revise o nome, a cor e o limite da área personalizada.");
      return;
    }
    setBusy(true);
    try {
      await db.enqueue({
        collection: "identity",
        id: workspace,
        revision: entity?.revision ?? 0,
        body: {
          ...parsed.data,
          logo,
          accent: parsed.data.accent ?? preset.primary,
          secondary: parsed.data.secondary ?? preset.secondary,
        },
      });
      changed();
      notify("Identidade salva neste dispositivo. Aguardando sincronização.");
    } catch {
      notify("Conclua a sincronização da alteração anterior.");
    } finally {
      setBusy(false);
    }
  }
  function toggle(id: AreaId) {
    setPractice({
      ...practice,
      selected: practice.selected.includes(id)
        ? practice.selected.filter((value) => value !== id)
        : [...practice.selected, id],
    });
  }
  return (
    <section className="identity-editor" aria-label="Identidade do estabelecimento">
      {onboarding && <h2>Configurar meu espaço</h2>}
      <div className="identity-preview" hidden={stage !== "appearance"} style={identityTheme(draft)}>
        {logo && <img alt="Prévia do logo" src={logo} />}
        <div>
          <small>Prévia no painel</small>
          <strong>{draft.displayName || draft.name || "Gestão Local"}</strong>
        </div>
        <div className="preview-components"><strong>Agenda</strong><em>Confirmado</em></div>
      </div>
      {!section && <div
        className="segmented identity-steps"
        role="group"
        aria-label="Configuração do espaço"
      >
        {(
          [
            ["business", "Estabelecimento", Store],
            ["practice", "Áreas", ScanFace],
            ["appearance", "Aparência", Palette],
          ] as const
        ).map(([id, label, Icon]) => (
          <Button
            key={id}
            type="button"
            variant="ghost"
            size="sm"
            aria-pressed={stage === id}
            onClick={() => setStage(id)}
          >
            <Icon size={16} />
            {label}
          </Button>
        ))}
      </div>}
      <form ref={identityForm} onSubmit={save}>
        <div className="identity-fields" hidden={stage !== "business"}>
          <label>
            Nome do estabelecimento
            <input
              name="name"
              maxLength={100}
              value={draft.name}
              onChange={(e) => setDraft({ ...draft, name: e.target.value })}
            />
          </label>
          <label>
            Nome exibido no aplicativo
            <input
              maxLength={100}
              value={draft.displayName}
              onChange={(event) =>
                setDraft({ ...draft, displayName: event.target.value })
              }
              placeholder="Mesmo nome do estabelecimento"
            />
          </label>
          <label>
            Responsável
            <input name="owner" maxLength={100} defaultValue={current?.owner} />
          </label>
          <label>
            Contato
            <input
              name="contact"
              maxLength={160}
              defaultValue={current?.contact}
            />
          </label>
        </div>
        <div className="identity-fields" hidden={stage !== "practice"}>
          <p>
            Escolha as áreas para receber sugestões ao cadastrar serviços e
            produtos.
          </p>
          <div className="area-grid" role="group" aria-label="Áreas de atuação">
            {sortedBy(areas, entry => entry[1]).map(([id, label]) => (
              <label className="area-choice" key={id}>
                <input
                  type="checkbox"
                  checked={practice.selected.includes(id)}
                  onChange={() => toggle(id)}
                />
                <span>{label}</span>
                <Check size={16} />
              </label>
            ))}
            <label className="area-choice">
              <input
                type="checkbox"
                checked={custom}
                onChange={(e) => {
                  setCustom(e.target.checked);
                  if (!e.target.checked)
                    setPractice({ ...practice, custom: "" });
                }}
              />
              <span>Outros</span>
              <Check size={16} />
            </label>
          </div>
          {custom && (
            <label>
              Outra área de atuação
              <input
                maxLength={92}
                value={practice.custom}
                onChange={(e) =>
                  setPractice({ ...practice, custom: e.target.value })
                }
              />
            </label>
          )}
          <label className="switch-line">
            <input
              type="checkbox"
              checked={practice.enabled}
              onChange={(e) =>
                setPractice({ ...practice, enabled: e.target.checked })
              }
            />
            Ativar sugestões de serviços e materiais
          </label>
        </div>
        <div className="identity-fields" hidden={stage !== "appearance"}>
          <BrandImage logo={logo} onChange={setLogo} />
          <label>
            Tema
            <select
              aria-label="Tema"
              value={draft.theme}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  theme: e.target.value === "dark" ? "dark" : "light",
                  palette:e.target.value==="dark"?"midnight-gold":(draft.theme==="dark"?"golden-white":draft.palette),accent:"",secondary:"",
                })
              }
            >
              <option value="light">Claro</option>
              <option value="dark">Escuro</option>
            </select>
          </label>
          <ThemeGallery active={draft.palette||preset.id} select={(id,dark)=>setDraft({...draft,palette:id,theme:dark?"dark":"light",accent:"",secondary:""})}/>
          <div className="field-grid theme-colors">{(["accent","secondary"] as const).map((k,i)=><ColorField key={k} label={i?"Cor secundária":"Cor principal"} value={/^#[0-9a-f]{6}$/i.test(draft[k])?draft[k]:i?preset.secondary:preset.primary} onChange={value=>setDraft({...draft,[k]:value})}/>)}</div>
          <details className="color-advanced"><summary><SlidersHorizontal size={16}/>Cores avançadas</summary><div className="field-grid">{(["accent","secondary"] as const).map((k,i)=><label key={k}>{i?"Hexadecimal secundário":"Hexadecimal principal"}<input value={draft[k]} maxLength={7} pattern="#[a-fA-F0-9]{6}" placeholder={i?preset.secondary:preset.primary} onChange={e=>setDraft({...draft,[k]:e.target.value})}/>
          {draft[k] && !/^#[a-f0-9]{6}$/i.test(draft[k]) && <small role="status">Use # seguido de seis dígitos hexadecimais.</small>}</label>)}</div></details>
          <div className="appearance-reset">
          <button className="secondary" type="button" onClick={()=>setDraft({...draft,accent:"",secondary:""})}>Restaurar cores da paleta</button>

          <Button
            type="button"
            variant="ghost"
            onClick={() =>
              setDraft({
                ...draft,
                palette: "",
                theme: "light",
                accent: "",
                secondary: "",
              })
            }
          >
            Restaurar tema padrão
          </Button></div>
        </div>
        <footer className="dialog-actions form-actions">{stage==="appearance" && (<button className="secondary" type="button" onClick={()=>setDraft({...draft,palette:current?.palette??"",theme:current?.theme??"light",accent:current?.accent??"",secondary:current?.secondary??""})}>Cancelar prévia de cores</button>)}
        {onboarding && stage !== "appearance" ? (
          <Button
            type="button"
            variant="secondary"
            key="continue"
            onClick={(event) => {
              event.preventDefault();
              setStage(stage === "business" ? "practice" : "appearance");
            }}
          >
            Continuar
          </Button>
        ) : (
          <Button key="save" type="submit" disabled={busy}>
            {busy ? "Salvando…" : "Salvar identidade"}
          </Button>
        )}</footer>
      </form>
      <p role="status">{message}</p>
    </section>
  );
}
