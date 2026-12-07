import FormActions from "./components/FormActions";
import { useRef, useState, type FormEvent } from "react";
import { Pencil, Trash2 } from "lucide-react";
import WorkPanel from "./components/WorkPanel";
import { cents, money } from "./domain";
import type { Entity, Command } from "./cloud-sync";

export function PaymentDate({ day, appointment, label = "Data do pagamento" }: { day:string; appointment?:string; label?:string }) {
  const [date, setDate] = useState(day);
  const input=useRef<HTMLInputElement>(null);
  return <div><label>{label}<input ref={input} type="date" lang="pt-BR" name="paymentDate" required max={day} value={date} onChange={e=>setDate(e.target.value)}/></label>
    {appointment && appointment <= day && <div className="module-actions"><button type="button" className="secondary" onClick={()=>setDate(day)}>Hoje</button><button type="button" className="secondary" onClick={()=>setDate(appointment)}>Data do atendimento</button><button type="button" className="secondary" onClick={()=>{input.current?.focus();input.current?.showPicker?.();}}>Escolher outra data</button></div>}
  </div>;
}

export function PaymentFields({ day,appointment,refundOnly }: {day:string; appointment?:string; refundOnly:boolean}) {
  const [refund,setRefund]=useState(refundOnly);
  return <>
    <label>Movimentação<select name="mode" value={refundOnly || refund?"refund":"payment"} onChange={e=>setRefund(e.target.value==="refund")}>
      {!refundOnly && <option value="payment">Pagamento</option>}
      <option value="refund">Estorno</option>
    </select></label>
    <PaymentDate day={day} appointment={appointment} label={refundOnly||refund?"Data do estorno":"Data do pagamento"}/>
    <label>Forma de pagamento<input name="method" maxLength={80}/></label>
  </>;
}

export default function CashCorrection({row, origin, linked = [], day, send}: {row:Entity; origin?:Entity; linked?:Entity[]; day:string; send:(cmd:Command)=>Promise<void>}) {
  const [mode,setMode]=useState<"edit"|"delete"|null>(null);
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);
  const b=row.body!;
  const expense=row.collection==="bills";
  const label=expense?"despesa":"movimentação";
  const title=mode==="delete"?"Excluir registro incorreto":"Editar "+label;
  const name=b.name || origin?.body?.name || b.source || "Despesa";
  const [value,setValue]=useState("");
  const [snapshot,setSnapshot]=useState({entry:0,origin:0,linked:"{}"});
  function open(next:"edit"|"delete") {
    setSnapshot({entry:row.revision,origin:origin?.revision??0,linked:JSON.stringify(Object.fromEntries(linked.map(r=>[r.id,r.revision])))});
    setError("");setValue((Math.abs(b.amount??0)/100).toFixed(2).replace(".",","));setMode(next);
  }
  async function save(e:FormEvent<HTMLFormElement>) {
    e.preventDefault();if(busy)return;
    const f=new FormData(e.currentTarget), field=(key:string)=>String(f.get(key)??"");
    setBusy(true);
    try {
      const action=(expense?"expense":"entry")+(mode==="delete"?"Delete":"Edit");
      const cmd:Command={action,target:row.id,expected:snapshot.entry,reason:field("reason")};
      if (expense && mode==="delete" && f.has("incorrectPayments")) cmd.incorrectPayments=snapshot.linked;
      if(origin) Object.assign(cmd,{collection:origin.collection,origin:origin.id,originRevision:snapshot.origin});
      if(mode==="edit") Object.assign(cmd,{date:field("date"),amount:cents(value),name:field("name"),method:field("method"),category:field("category"),notes:field("notes"),due:field("due")});
      await send(cmd);setMode(null);
    }catch(err){setError(String(err));}finally{setBusy(false);}
  }
  let revised=0;try{revised=cents(value)*Math.sign(b.amount??1);}catch{/* Incomplete decimal input. */}
  return <><button type="button" className="secondary icon-button" aria-label={"Editar "+label} onClick={()=>open("edit")}><Pencil size={16}/></button>
    <button type="button" className="secondary icon-button" aria-label="Excluir registro incorreto" onClick={()=>open("delete")}><Trash2 size={16}/></button>
    {mode && <WorkPanel title={title} compact={mode==="delete"} icon={mode==="delete"?<Trash2 size={19}/>:<Pencil size={18}/>} open={!!mode} close={()=>setMode(null)}>{mode&&<form onSubmit={save}><fieldset disabled={busy}>
      <div className="form-summary"><strong>{origin?.body?.name || name}</strong><small>{money(b.amount??0)} · {b.date?.slice(0,10).split("-").reverse().join("/")}</small></div>
      {mode==="edit"&&<>
        <label>Descrição<input name="name" required defaultValue={name} maxLength={120}/></label>
        <div className="field-grid"><label>Novo valor<input inputMode="decimal" required value={value} onChange={e=>setValue(e.target.value)}/></label>
        <label>{expense?"Data de competência":"Data financeira"}<input type="date" name="date" required max={expense?undefined:day} defaultValue={b.date?.slice(0,10)}/></label></div>
        <label>Categoria<input name="category" maxLength={120} defaultValue={b.category || origin?.body?.category}/></label>
        {expense?<label>Vencimento<input name="due" type="date" required defaultValue={b.due || b.date}/></label>:<label>Forma de pagamento<input name="method" maxLength={80} defaultValue={b.method}/></label>}
        <label>Observações<textarea name="notes" maxLength={250} defaultValue={b.notes}/></label>
      </>}
      {expense && mode==="delete" && linked.length>0 && <>
        <p>{linked.length} movimentação(ões) vinculada(s), com saldo pago de {money(b.paid??0)}.</p>
        <label><input required type="checkbox" name="incorrectPayments"/>Confirmo que a despesa e todas essas movimentações foram lançadas por engano.</label>
      </>}
      <p className="form-impact">{expense?(mode==="delete"?"A despesa sairá das contas a pagar. Confira primeiro os pagamentos vinculados.":"O valor contratado e o vencimento serão atualizados."):
        mode==="delete"?"Este lançamento será retirado do caixa na data original.":"Valor corrigido deste lançamento no caixa: "+money(revised*(["bills","retirada","prolabore"].includes(b.source??"")?-1:1))+"."}
        {origin && " Total pago após a correção: "+money((origin.body?.paid??0)-(b.amount??0)+(mode==="delete"?0:revised))+"."}</p>
      <label>Motivo da correção (opcional)<input name="reason" maxLength={250}/></label>
      {error && <p role="alert">{error}</p>}
      <FormActions back={()=>setMode(null)} submit={mode==="delete"?"Confirmar exclusão":"Salvar correção"} busy={busy} danger={mode==="delete"}/>
    </fieldset></form>}</WorkPanel>}</>;
}
