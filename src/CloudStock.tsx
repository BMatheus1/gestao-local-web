import ActionLink from "./components/ActionLink";
import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Boxes, Coins, History, ListFilter, MoreHorizontal, Package, PackageMinus, PackagePlus, PackageX, Pencil, Plus, Search, TriangleAlert } from "lucide-react";
import { ConfirmAction } from "./components/ConfirmAction";
import WorkPanel from "./components/WorkPanel";
import { categoryOptions, type CategoryCatalog } from "./CategorySettings";
import { money } from "./domain";
import { resaleEnabled } from "./resale";
import { searchKey, sortedBy } from "./sorting";
import { StockForm, stockTitles, type StockOperation } from "./StockForm";
import type { Command, Entity } from "./cloud-sync";
import "./stock.css";

const status = (item: Entity) => !item.body?.quantity ? "Sem estoque" : item.body.quantity < (item.body.minimum??0) ? "Estoque baixo" : "Disponível";
const qty = (amount: number) => (amount / 1000).toLocaleString("pt-BR",{maximumFractionDigits:3});
const localDate = (value?: string) => value?.slice(0,10).split("-").reverse().join("/") || "Data indisponível";

function Movements({rows, products, records}: {rows: Entity[]; products: Entity[]; records: Entity[]}) {
  if (!rows.length) return <p className="empty-state">Nenhuma movimentação registrada.</p>;
  const items = new Map(products.map(r=>[r.id,r.body]));
  const bills = new Set(records.filter(r=>r.collection==="bills"&&r.body?.item).map(r=>r.id));
  return <ul className="stock-move-list">{rows.map(r=>{
    const b=r.body!, item=items.get(b.item??""), count=b.quantity??0;
    const operation = b.source==="stockCreate" ? "Estoque inicial" : b.source==="stockRestock" ? "Entrada sem despesa" :
      b.source==="stockWithdraw" ? "Saída física" : b.purchaseVariance!==undefined ? "Devolução ao fornecedor" :
      bills.has(r.id) ? "Compra" : count<0 ? "Saída" : "Entrada";
    return <li key={r.id}><span className="stock-move-icon">{count<0?<PackageMinus size={16}/>:<PackagePlus size={16}/>}</span>
      <div><strong>{item?.name??"Produto excluído"}</strong><small>{operation} · {localDate(b.date)}{b.reason && " · "+b.reason}</small></div>
      <div className="stock-move-value"><strong>{count>0?"+":""}{qty(count)} {item?.unit??"un"}</strong><small>{money(b.cost??0)}</small></div></li>;
  })}</ul>;
}

export default function CloudStock({records, catalog, segment, editable, day, send}: {
  records: Entity[]; catalog?: CategoryCatalog; segment?: string; editable: boolean; day: string; send:(cmd:Command)=>Promise<void>;
}) {
  const [params,setParams] = useSearchParams();
  const [panel,setPanel] = useState<{operation: StockOperation | "history" | "actions"; item?:Entity}>();
  const [query,setQuery] = useState(""), [category,setCategory] = useState(""), [state,setState] = useState("");
  const [filters,setFilters] = useState(false), [message,notify] = useState("");
  const all=records.filter(r=>r.collection==="items" && r.body);
  const items=sortedBy(all.filter(r=>r.body?.state!=="archived"),r=>r.body?.name??"");
  const moves=records.filter(r=>r.collection==="moves"&&r.body).sort((a,b)=>(b.body?.date??"").localeCompare(a.body?.date??"")||b.revision-a.revision);
  const visible=items.filter(r=>(!category || r.body?.category===category) && (!state || status(r)===state)
    && searchKey([r.body?.name,r.body?.category,r.body?.brand].join(" ")).includes(searchKey(query)));
  const resale=resaleEnabled(records);
  const requestNew=params.has("novo"), product=params.get("produto");
  useEffect(()=>{if(editable && requestNew)setPanel({operation:"stockCreate"});},[editable,requestNew]);
  useEffect(()=>{if(product)document.getElementById("produto-"+product)?.scrollIntoView({block:"center"});},[product,records]);
  function close() {
    setPanel(undefined);
    if(requestNew)setParams(p=>{const next=new URLSearchParams(p);next.delete("novo");return next;},{replace:true});
  }
  useEffect(()=>{
    if (!message) return;
    const timeout=window.setTimeout(()=>notify(""),4500);
    return ()=>window.clearTimeout(timeout);
  },[message]);
  async function queue(cmd: Command) {
    await send(cmd);
    notify("Operação enviada para sincronização.");
  }
  const choices=<><label>Categoria<select value={category} onChange={e=>setCategory(e.target.value)}><option value="">Todas as categorias</option>
    {categoryOptions(items.map(r=>r.body?.category)).map(c=><option key={c}>{c}</option>)}</select></label>
    <label>Situação<select value={state} onChange={e=>setState(e.target.value)}><option value="">Todas as situações</option>
    {["Disponível","Estoque baixo","Sem estoque"].map(s=><option key={s}>{s}</option>)}</select></label></>;
  const selected=panel?.item;
  const linkedServices=selected ? records.filter(r=>r.collection==="names" && r.body?.kind==="service" && r.body.state!=="archived" && r.body.pricing?.recipe?.some(line=>line.item===selected.id)) : [];
  const archiveInfo=selected?.body?.quantity ? " O saldo físico de "+qty(selected.body.quantity)+" "+(selected.body.unit??"un")+" e o valor de "+money(selected.body.value??0)+" continuarão registrados." : "";
  return <>
    {editable && <div className="operation-toolbar"><button className="overview-primary" onClick={()=>setPanel({operation:"stockCreate"})}><Plus size={17}/>Novo produto ou material</button></div>}
    <section className="module-workspace stock-workspace">
      <div className="stock-metrics">{([
        ["Valor do estoque",money(all.reduce((s,r)=>s+(r.body?.value??0),0)),Coins],
        ["Produtos cadastrados",items.length,Boxes],["Estoque baixo",items.filter(r=>status(r)==="Estoque baixo").length,TriangleAlert],
        ["Sem estoque",items.filter(r=>!r.body?.quantity).length,PackageX],
      ] as const).map(([label,value,Icon])=><div key={label}><Icon size={18}/><span>{label}</span><strong>{value}</strong></div>)}</div>
      <div className="stock-filters"><label className="stock-search"><Search size={17}/><input aria-label="Pesquisar registros" type="search" placeholder="Pesquisar produtos" value={query} onChange={e=>setQuery(e.target.value)}/></label>
        <div className="stock-desktop-filters">{choices}</div><button className="secondary stock-mobile-filter" onClick={()=>setFilters(true)}><ListFilter size={16}/>Filtros{category||state?" •":""}</button>
      </div>
      {filters && <WorkPanel open title="Filtrar produtos" close={()=>setFilters(false)}>{choices}<button onClick={()=>setFilters(false)}>Ver produtos</button></WorkPanel>}
      {message && <p role="status">{message}</p>}
      <div className="stock-heading"><h3>Produtos e materiais</h3><span>{visible.length}</span></div>
      {!visible.length && <div className="stock-empty"><Package size={24}/><h3>{items.length?"Nenhum produto encontrado":"Seu estoque começa aqui"}</h3><p>{items.length?"Ajuste os filtros ou a pesquisa.":"Cadastre um produto ou material para acompanhar as quantidades e os custos."}</p></div>}
      {visible.map(r=><article className="inventory-card stock-list-row" key={r.id} id={"produto-"+r.id}>
        <div className="stock-row-name"><h3>{r.body?.name}</h3><p>{[r.body?.category||"Sem categoria",r.body?.brand].filter(Boolean).join(" · ")}</p>
          <span className="stock-status" data-low={status(r)!=="Disponível"}>{status(r)}</span></div>
        <dl className="stock-figures"><div><dt>Disponível</dt><dd>{qty(r.body?.quantity??0)} {r.body?.unit??"un"}</dd></div>
          <div><dt>Custo unitário</dt><dd>{r.body?.quantity?money(Math.round((r.body.value??0)*1000/r.body.quantity)):"—"}</dd></div>
          <div><dt>Valor em estoque</dt><dd>{money(r.body?.value??0)}</dd></div></dl>
        <div className="stock-row-actions">{editable && <button className="secondary" onClick={()=>setPanel({operation:"stockRestock",item:r})}><PackagePlus size={16}/>Repor estoque</button>}
          <button type="button" className="secondary stock-more" aria-label={"Ações de "+r.body?.name} onClick={()=>setPanel({operation:"actions",item:r})}><MoreHorizontal size={18}/></button></div>
      </article>)}
      <details><summary><History size={18}/><span>Histórico de movimentações<small>Entradas, saídas e ajustes de estoque</small></span><b className="history-count">{moves.length}</b></summary>
        <Movements rows={moves} products={all} records={records}/>
      </details>
    </section>
    {panel && <WorkPanel key={panel.operation} open compact={panel.operation==="actions"} close={close} title={panel.operation==="history"?"Histórico do produto":panel.operation==="actions"?(selected?.body?.name??"Ações do produto"):stockTitles[panel.operation]}>
      {panel.operation==="history"?<Movements rows={moves.filter(r=>r.body?.item===selected?.id)} products={all} records={records}/>:
        panel.operation==="actions" && selected?<div className="stock-context-actions">
          {editable && <><button className="secondary" onClick={()=>setPanel({operation:"stockEdit",item:selected})}><Pencil size={16}/>Editar cadastro</button>
          <button className="secondary" onClick={()=>setPanel({operation:"stockRestock",item:selected})}><PackagePlus size={16}/>Repor estoque</button>
          <button className="secondary" onClick={()=>setPanel({operation:"stockWithdraw",item:selected})}><PackageMinus size={16}/>Registrar saída</button></>}
          <button className="secondary" onClick={()=>setPanel({operation:"history",item:selected})}><History size={16}/>Consultar histórico</button>
          {editable && (linkedServices.length ? <details>
            <summary>Excluir cadastro</summary><p>Substitua ou remova o material nas fichas técnicas abaixo antes de excluir o cadastro.</p>
            <ul>{sortedBy(linkedServices,r=>r.body?.name??"").map(r=><li key={r.id}><ActionLink to={"/servicos?ficha="+encodeURIComponent(r.id)}>{r.body?.name}</ActionLink></li>)}</ul>
          </details> : <ConfirmAction title="Excluir cadastro" triggerLabel="Excluir cadastro" description={"Este produto sairá das listas e dos seletores. As movimentações, compras e vendas vinculadas continuarão no histórico."+archiveInfo}
            action={async()=>{await queue({action:"stockDelete",target:selected.id,expected:selected.revision});close();}}/>)}
        </div>:
        panel.operation!=="actions" && <StockForm operation={panel.operation} item={selected} records={records} catalog={catalog} segment={segment} resale={resale} day={day} send={queue} close={close}/>}
    </WorkPanel>}
  </>;
}
