import { useRef, useState, type FormEvent } from "react";
import { Boxes, Check, Wallet } from "lucide-react";
import { cents, decimal, money, quantity } from "./domain";
import { convert } from "./units";
import { paymentMethods, units } from "./suggestions";
import { categoryOptions, type CategoryCatalog } from "./CategorySettings";
import { practiceSuggestions } from "./aesthetics";
import type { Command, Entity } from "./cloud-sync";

export type StockOperation = "stockCreate" | "stockEdit" | "stockRestock" | "stockWithdraw";
export const stockTitles = {
  stockCreate: "Novo produto ou material", stockEdit: "Editar cadastro",
  stockRestock: "Repor estoque", stockWithdraw: "Registrar saída",
};
const purposes = [
  ["Consumo interno","Material de consumo"], ["Descartável","Descartável"],
  ["Equipamento","Ferramenta ou equipamento"], ["Revenda","Produto para revenda"], ["Uso misto","Consumo e revenda"],
];
function hasResale(purpose: string) { return ["Revenda","Uso misto"].includes(purpose); }
export function stockTotal(qty: number, cost: number, mode: string) {
  if (qty === 0) return 0;
  const total = mode === "unit" ? Number((BigInt(qty) * BigInt(cost) + 500n) / 1000n) : cost;
  if (!Number.isSafeInteger(total) || total > 1e12) throw Error("Custo acima do limite.");
  return total;
}
export function StockForm({ operation, item, records, catalog, segment, resale, day, send, close }: {
  operation: StockOperation; item?: Entity; records: Entity[]; catalog?: CategoryCatalog; segment?: string;
  resale: boolean; day: string; send: (cmd: Command) => Promise<void>; close: () => void;
}) {
  const b = item?.body;
  const identity = operation === "stockCreate" || operation === "stockEdit";
  const entry = operation === "stockCreate" || operation === "stockRestock";
  const [purpose, setPurpose] = useState(b?.disposable ? "Descartável" : b?.use ?? (item ? "" : "Consumo interno"));
  const salePriceVisible = resale && (hasResale(purpose) || (!purpose && !!b?.price));
  const [unit, setUnit] = useState(b?.unit ?? "un");
  const [qty, setQty] = useState("");
  const [rawCost, setCost] = useState("");
  const [mode, setMode] = useState("unit");
  const [expense, setExpense] = useState(false);
  const [situation, setSituation] = useState("pending");
  const [purchaseDate, setPurchaseDate] = useState(day);
  const [due, setDue] = useState(day);
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const [error,setError] = useState("");
  const current = records.filter(r=>r.collection==="items" && r.body && r.body.state!=="archived");
  const allowedUnits = identity ? categoryOptions([...units, unit]) : categoryOptions([unit,b?.unit,...units.filter(u=>{
    try { convert(1000,u,b?.unit ?? "un"); return true; } catch { return false; }
  })]);
  let displayTotal: number | undefined;
  try { displayTotal = stockTotal(quantity(qty || "0"),cents(rawCost || "0"),mode); } catch { /* Incomplete decimal input */ }

  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (lock.current) return;
    const data = new FormData(e.currentTarget);
    const read = (key: string) => String(data.get(key) ?? "").trim();
    lock.current = true; setBusy(true); setError("");
    try {
      const cmd: Command = {action: operation, target: item?.id ?? crypto.randomUUID(), expected: item?.revision ?? 0};
      if (identity) {
        if (!read("name") || read("name").length>120) throw Error("Informe um nome de até 120 caracteres.");
        const price = salePriceVisible ? cents(read("price") || "0") : b?.price ?? 0;
        Object.assign(cmd,{name:read("name"),category:read("category"),brand:read("brand"),notes:read("notes"),
          use:purpose==="Descartável"?"Consumo interno":purpose,disposable:purpose==="Descartável"?1:0,
          unit,price,minimum:quantity(read("minimum") || "0")});
      }
      if (entry || operation==="stockWithdraw") {
        const entered = quantity(qty || "0");
        if (entered>1e9 || (!entered && operation!=="stockCreate")) throw Error("Informe uma quantidade válida.");
        cmd.quantity = identity ? entered : convert(entered,unit,b?.unit ?? "un");
        cmd.date = expense ? purchaseDate : read("date") || day;
        if (operation==="stockWithdraw") {
          if (Number(cmd.quantity)>(b?.quantity ?? 0)) throw Error("Quantidade superior ao estoque disponível.");
          cmd.reason=read("reason");
        } else {
          const cost = cents(rawCost || "0");
          if (!entered && cost) throw Error("Informe a quantidade correspondente a esse custo.");
          cmd.cost = stockTotal(entered,cost,mode);
          if (expense) {
            if (!entered || !cmd.cost) throw Error("Informe a quantidade e o custo da compra.");
            const paid = situation==="paid" ? cmd.cost : situation==="partial" ? cents(read("paid")) : 0;
            if (situation==="partial" && (paid<=0 || paid>=cmd.cost)) throw Error("O pagamento parcial deve ser menor que o total e maior que zero.");
            Object.assign(cmd,{expense:1,paid,due:situation==="paid"?purchaseDate:due,supplier:read("supplier")});
            const supplier=records.find(r=>r.collection==="register" && r.body?.kind==="supplier" && r.body.state!=="archived" && (r.body.name??r.body.description)===cmd.supplier);
            if (supplier) cmd.supplierId=supplier.id;
            if (paid) Object.assign(cmd,{paymentDate:read("paymentDate"),method:read("method")});
          }
        }
      }
      await send(cmd);
      close();
    } catch (err) { setError(err instanceof Error ? err.message : String(err)); }
    finally { lock.current=false; setBusy(false); }
  }

  return <form onSubmit={save} className="stock-entry-form">
    <fieldset disabled={busy}>
    {item && <div className="stock-context"><Boxes size={18}/><div><strong>{b?.name}</strong><small>{((b?.quantity??0)/1000).toLocaleString("pt-BR")} {b?.unit ?? "un"} disponíveis · {money(b?.value??0)} em estoque</small></div></div>}
    {identity && <section><h3>Identificação</h3><div className="stock-field-grid">
      <label className="wide">Nome do produto ou material<input required name="name" maxLength={120} defaultValue={b?.name} list="stock-name-options" autoComplete="off"/></label>
      <datalist id="stock-name-options">{practiceSuggestions(segment,"item",current.map(r=>r.body?.name??"")).map(n=><option key={n} value={n}/>)}</datalist>
      <label>Categoria<input name="category" maxLength={80} list="stock-categories" defaultValue={b?.category}/></label>
      <datalist id="stock-categories">{categoryOptions(catalog?.items ?? current.map(r=>r.body?.category)).map(x=><option key={x} value={x}/>)}</datalist>
      <label>Marca (opcional)<input name="brand" maxLength={100} defaultValue={b?.brand}/></label>
      <label>Unidade de medida<input required maxLength={16} list="stock-units" value={unit} onChange={e=>setUnit(e.target.value)}/></label>
      <datalist id="stock-units">{allowedUnits.map(u=><option key={u} value={u}/>)}</datalist>
      <label>Finalidade<select value={purpose} onChange={e=>setPurpose(e.target.value)}>{item && !b?.use && <option value="">Manter o cadastro anterior</option>}{purposes.filter(([v])=>resale || !hasResale(v) || v===b?.use).map(([v,label])=><option key={v} value={v}>{label}</option>)}</select></label>
      {salePriceVisible && <label>Preço de revenda<input inputMode="decimal" name="price" defaultValue={decimal(b?.price ?? 0)}/></label>}
      <label className="wide">Observações (opcional)<textarea rows={2} name="notes" maxLength={1000} defaultValue={b?.notes}/></label>
    </div></section>}

    <section><h3>{operation==="stockWithdraw"?"Saída física":"Estoque"}</h3><div className="stock-field-grid">
      {(entry || operation==="stockWithdraw") && <label>{operation==="stockCreate"?"Quantidade disponível":operation==="stockRestock"?"Quantidade de entrada":"Quantidade de saída"}<input inputMode="decimal" name="quantity" placeholder="0" required={operation!=="stockCreate"} value={qty} onChange={e=>setQty(e.target.value)}/></label>}
      {!identity && <label>Unidade da movimentação<select value={unit} onChange={e=>setUnit(e.target.value)}>{allowedUnits.map(u=><option key={u}>{u}</option>)}</select></label>}
      {identity && <label>Estoque mínimo<input name="minimum" inputMode="decimal" defaultValue={String((b?.minimum??0)/1000).replace(".",",")}/></label>}
      {entry && <><label>Informar custo por<select value={mode} onChange={e=>setMode(e.target.value)}><option value="unit">Unidade</option><option value="total">Total da quantidade</option></select></label>
        <label>{mode==="unit"?"Custo unitário":"Custo total"} (R$)<input inputMode="decimal" name="cost" value={rawCost} onChange={e=>setCost(e.target.value)} placeholder="0,00"/></label>
        <output className="stock-calculation wide">Valor total da entrada <strong>{displayTotal===undefined?"—":money(displayTotal)}</strong></output></>}
      {operation==="stockWithdraw" && <><label>Data da saída<input type="date" name="date" defaultValue={day} max={day} required/></label><label className="wide">Motivo da saída<input name="reason" maxLength={250} required/></label></>}
      {operation==="stockRestock" && !expense && <label>Data da entrada<input type="date" name="date" defaultValue={day} max={day} required/></label>}
    </div></section>

    {entry && <section className="stock-finance-fields"><label className="stock-expense-choice"><Wallet size={18}/><span>Registrar também como despesa</span><input type="checkbox" checked={expense} onChange={e=>setExpense(e.target.checked)}/></label>
      {expense && <div className="stock-field-grid">
        <label>Data da compra<input required type="date" value={purchaseDate} max={day} onChange={e=>{setPurchaseDate(e.target.value);if(due===purchaseDate)setDue(e.target.value)}}/></label>
        <label>Situação do pagamento<select value={situation} onChange={e=>setSituation(e.target.value)}><option value="pending">Pendente</option><option value="partial">Parcialmente paga</option><option value="paid">Integralmente paga</option></select></label>
        {situation!=="paid" && <label>Vencimento<input type="date" value={due} onChange={e=>setDue(e.target.value)} required/></label>}
        {situation!=="pending" && <><label>Valor pago (R$){situation==="paid"?<input readOnly value={decimal(displayTotal??0)}/>:<input inputMode="decimal" name="paid" required/>}</label>
          <label>Data efetiva do pagamento<input name="paymentDate" type="date" defaultValue={day} required max={day}/></label>
          <label>Forma de pagamento<select name="method" required defaultValue=""><option value="" disabled>Selecione</option>{categoryOptions(paymentMethods).map(m=><option key={m}>{m}</option>)}</select></label></>}
        <label>Fornecedor (opcional)<input name="supplier" maxLength={160} list="stock-suppliers"/></label>
        <datalist id="stock-suppliers">{categoryOptions(records.filter(r=>r.collection==="register"&&r.body?.kind==="supplier"&&r.body.state!=="archived").map(r=>r.body?.name??r.body?.description)).map(n=><option key={n} value={n}/>)}</datalist>
      </div>}
    </section>}
    {error && <p role="alert">{error}</p>}
    <div className="stock-form-footer dialog-actions form-actions"><button type="button" className="secondary" onClick={close}>Cancelar</button><button type="submit" className="overview-primary"><Check size={16}/>{busy?"Salvando…":operation==="stockEdit"?"Salvar alterações":operation==="stockWithdraw"?"Confirmar saída":operation==="stockRestock"?"Confirmar reposição":"Salvar produto"}</button></div>
    </fieldset></form>;
}
