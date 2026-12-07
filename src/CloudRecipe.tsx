import { useState } from "react";
import { Calculator, FlaskConical, Pencil, Plus, Trash2 } from "lucide-react";
import type { Entity, Command } from "./cloud-sync";
import CloudCalculator from "./CloudCalculator";
import WorkPanel from "./components/WorkPanel";
import { ValuePicker } from "./components/ValuePicker";
import { money } from "./domain";
import { availableMaterial, materialCost, materialUnits, usageQuantity, type RecipeLine } from "./service-recipe";
import { sortedBy } from "./sorting";
import "./service-recipe.css";

const formatQty = (q: number) => (q / 1000).toLocaleString("pt-BR", { useGrouping: false });
const costLabel = (c?: number) => c === undefined ? "Indisponível" : money(c);

export default function CloudRecipe({ records, service, close, enqueue }: {
  records: Entity[]; service: Entity; close: () => void;
  enqueue?: (cmd: Command) => Promise<void>;
}) {
  const [showCalculator, setShowCalculator] = useState(false);
  const [revision] = useState(service.revision);
  const [lines, setLines] = useState<RecipeLine[]>(() => [...(service.body?.pricing?.recipe ?? [])]);
  const [editor, setEditor] = useState<string | null>(null);
  const [chosen, choose] = useState(""), [qty, setQty] = useState(""), [unit, setUnit] = useState("");
  const [message, notify] = useState(""), [busy, setBusy] = useState(false);
  const stock = new Map(records.filter(r => r.collection === "items").map(r => [r.id, r]));
  const items = sortedBy(records.filter(availableMaterial), r => r.body?.name ?? "");
  const getName = (line: RecipeLine) => stock.get(line.item)?.body?.name ?? "Material excluído";
  const selected = stock.get(chosen);
  const stockUnit = selected?.body?.unit || "un";
  const update = records.filter(r=>r.collection==="audit" && r.body?.action==="recipe" && r.body.origin===service.id && r.body.at)
    .reduce<Entity | undefined>((latest,row)=>!latest || latest.revision<row.revision ? row : latest, undefined)?.body?.at;
  const updatedAt = update && Number.isFinite(Date.parse(update)) ? new Date(update).toLocaleString("pt-BR", {dateStyle:"short",timeStyle:"short"}) : undefined;
  const price = service.body?.price;
  const unavailable = lines.some(line => !stock.get(line.item) || !availableMaterial(stock.get(line.item)!));
  const costs = lines.map(line => materialCost(line.quantity, stock.get(line.item)?.body));
  const total = costs.every((c): c is number => c !== undefined) ? costs.reduce((a,b) => a+b,0) : undefined;
  const result = total !== undefined && price !== undefined ? price-total : undefined;
  function selectItem(id: string) {
    choose(id); notify("");
    const storedUnit=stock.get(id)?.body?.unit || "un";
    setUnit(materialUnits(storedUnit).find(u=>u.toLowerCase()===storedUnit.toLowerCase()) ?? storedUnit);
  }
  function edit(line?: RecipeLine) {
    setEditor(line?.item ?? ""); selectItem(line?.item ?? "");
    setQty(line ? formatQty(line.quantity) : "");
  }
  function apply() {
    try {
      if (!selected || !availableMaterial(selected)) throw Error("Selecione um material disponível no estoque.");
      if (lines.some(l => l.item === chosen && l.item !== editor)) throw Error("Este material já está na ficha. Edite a quantidade na composição.");
      if (!editor && lines.length >= 100) throw Error("A ficha já contém 100 materiais.");
      const line = { item: chosen, quantity: usageQuantity(qty, unit, stockUnit) };
      setLines(current => editor ? current.map(l => l.item === editor ? line : l) : [...current, line]);
      setEditor(null); notify("");
    } catch (e) { notify(e instanceof Error ? e.message : "Revise a quantidade."); }
  }
  async function save() {
    if (!enqueue || busy) return;
    setBusy(true); notify("");
    try {
      await enqueue({ action: "recipe", target: service.id, expected: revision, lines });
      close();
    } catch (e) { notify(e instanceof Error ? e.message : "Falha ao salvar a ficha."); }
    finally { setBusy(false); }
  }
  let preview: number | undefined;
  if (selected && qty) {
    try { preview = materialCost(usageQuantity(qty, unit, stockUnit), selected.body); }
    catch { /* A validação detalhada ocorre ao adicionar. */ }
  }
  return <WorkPanel open title="Ficha técnica do serviço" icon={<FlaskConical size={19}/>} close={close}>
    <div className="service-recipe">
      <header><h3>{service.body?.name}</h3>
        <p>{[service.body?.category,service.body?.duration && service.body.duration+" min",price!==undefined && "Preço "+money(price)].filter(Boolean).join(" · ")}</p>
        <small>{lines.length} {lines.length===1?"material":"materiais"} · Custo estimado: {costLabel(total)}</small>
        {updatedAt && <small>Ficha atualizada em {updatedAt}</small>}
      </header>
      <section aria-label="Materiais utilizados">
        <div className="recipe-heading"><h4>Composição do serviço</h4>{enqueue && editor===null && <button type="button" className="secondary" onClick={()=>edit()}><Plus size={16}/>Adicionar material</button>}</div>
        {editor!==null && <div className="recipe-editor">
          <ValuePicker key={editor} label="Material do estoque" name="recipeMaterial" required defaultValue={chosen} options={items.map(r=>({ value:r.id,label:r.body!.name! }))} onValueChange={selectItem}/>
          <label>Quantidade utilizada<input inputMode="decimal" value={qty} onChange={e=>setQty(e.target.value)} /></label>
          <label>Unidade<select aria-label="Unidade de uso" value={unit || stockUnit} onChange={e=>setUnit(e.target.value)}>{materialUnits(stockUnit).map(u=><option key={u}>{u}</option>)}</select></label>
          <small>Custo por uso · {costLabel(preview)}</small>
          <div className="recipe-editor-actions"><button type="button" className="secondary" onClick={()=>{setEditor(null);notify("");}}>Voltar</button><button type="button" onClick={apply}>{editor ? "Atualizar material" : "Incluir na ficha"}</button></div>
        </div>}
        {message && <p role="alert">{message}</p>}
        {lines.length>0 ? <div className="recipe-composition">
          <div className="recipe-columns" aria-hidden="true"><span>Material</span><span>Quantidade</span><span>Unidade</span><span>Custo por uso</span><span>Ações</span></div>
          {sortedBy(lines,getName).map(line=>{
            const item=stock.get(line.item), valid=!!item && availableMaterial(item);
            return <div className="recipe-line" key={line.item}><strong>{getName(line)}{!valid && <small>Indisponível no estoque</small>}</strong>
              <span className="recipe-quantity">{formatQty(line.quantity)}</span><span className="recipe-unit">{item?.body ? item.body.unit || "un" : "—"}</span>
              <span className="recipe-cost">{costLabel(materialCost(line.quantity,item?.body))}</span>
              <div>{enqueue && <><button type="button" aria-label={"Editar material "+getName(line)} className="secondary icon-button" onClick={()=>edit(line)}><Pencil size={16}/></button><button type="button" aria-label={"Excluir material "+getName(line)} className="secondary icon-button" onClick={()=>{setLines(lines.filter(l=>l.item!==line.item));if(editor===line.item)setEditor(null);notify("");}}><Trash2 size={16}/></button></>}</div>
            </div>;
          })}
        </div> : <p className="recipe-empty">Nenhum material na composição deste serviço.</p>}
        {unavailable && <p role="status">Remova ou substitua os materiais indisponíveis para salvar a ficha.</p>}
      </section>
      <section className="recipe-summary" aria-label="Resumo de custos">
        <h4>Resumo de custos</h4><dl>
          <div><dt>Materiais</dt><dd>{lines.length}</dd></div>
          <div><dt>Custo estimado dos materiais</dt><dd>{costLabel(total)}</dd></div>
          <div><dt>Preço atual</dt><dd>{costLabel(price)}</dd></div>
          <div><dt>Resultado após materiais</dt><dd>{costLabel(result)}</dd></div>
          {result !== undefined && !!price && <div><dt>Margem sobre materiais</dt><dd>{(result/price).toLocaleString("pt-BR",{style:"percent", maximumFractionDigits:1})}</dd></div>}
        </dl><button type="button" className="secondary" disabled={busy || editor!==null} aria-expanded={showCalculator} onClick={()=>setShowCalculator(!showCalculator)}><Calculator size={16}/>Calculadora de preços</button>
      </section>
      {showCalculator && <CloudCalculator initialService={service.id} records={records.map(r=>r.collection==="names" && r.id===service.id && r.body ? {...r,body:{...r.body,pricing:{recipe:lines}}} : r)}/>}
      <div className="dialog-actions"><button type="button" className="secondary" onClick={close}>{enqueue?"Cancelar":"Voltar"}</button>{enqueue && <button type="button" disabled={busy || editor!==null || unavailable} onClick={save}>Salvar ficha técnica</button>}</div>
    </div>
  </WorkPanel>;
}
