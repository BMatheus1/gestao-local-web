import ActionLink from "./components/ActionLink";
import {expenseCategories,paymentMethods} from "./suggestions";
import {HistoryPanel} from './HistoryPanel'
import {ReportPanel} from './ReportPanel'
import {PricingForm,ConsumeButton} from './PricingForm'
import {PlanningView} from './PlanningView'
import { useEffect,useState,type FormEvent } from 'react'
import {liveQuery} from 'dexie'
import {Link} from 'react-router-dom'
import {identityRepository} from './identity'
import {agenda,type Contact,type Booking} from './schedule'
import {audit,post,addBill,balance,periodMetrics,totals,type Entry,type Bill} from './accounts'
import {cents,decimal,money,today} from './domain'

export function Management({kind}:{kind:'client'|'service'|'finance'}) {
 const [workspace,setWorkspace]=useState('')
 const [records,setRecords]=useState<Contact[]>([])
 const [rows,setRows]=useState<Booking[]>([])
 const [entries,setEntries]=useState<Entry[]>([])
 const [items,setItems]=useState<import("./inventory").Item[]>([])
 const [sales,setSales]=useState<import("./inventory").Sale[]>([])
 const [bills,setBills]=useState<Bill[]>([])
 const [edit,setEdit]=useState<Contact>()
 const [from,setFrom]=useState(today().slice(0,7)+"-01")
 const [to,setTo]=useState(today())
 const [query,search]=useState('')
 const [other,setOther]=useState(false)
 const [msg,notify]=useState('')
 const [token,setToken]=useState(()=>crypto.randomUUID())
 useEffect(()=>{
  const sub=liveQuery(async()=>{
   const workspace=(await identityRepository.read())?.id ?? ''
   return {workspace,items:await agenda.items.where({workspace}).toArray(),sales:await agenda.sales.where({workspace}).toArray(),records:await agenda.names.where({workspace}).toArray(),rows:await agenda.bookings.where({workspace}).toArray(),entries:await agenda.entries.where({workspace}).toArray(),bills:await agenda.bills.where({workspace}).toArray()}
  }).subscribe({next:s=>{setWorkspace(s.workspace);setRecords(s.records);setRows(s.rows);setEntries(s.entries);setBills(s.bills);setSales(s.sales);setItems(s.items)},error:()=>notify('Falha ao abrir dados locais.')})
  return ()=>sub.unsubscribe()
 },[])
 async function submit(e:FormEvent<HTMLFormElement>){
  e.preventDefault()
  const form=e.currentTarget
  const f=new FormData(form)
  const v=(key:string)=>String(f.get(key)??'').trim()
  try {
   if(kind==='finance'){
    await addBill({workspace,id:token,description:v('name'),category:v('category'),amount:cents(v('price')),due:v('due'),date:v('date'),method:v('method'),notes:v('notes')},Number(v('count')),v('mode')==='repeat'?'repeat':'installments')
   } else {
    const record:Contact={...edit,workspace,kind,name:v('name'),notes:v('notes'),inactive:f.has('inactive'),revision:(edit?.revision??0)+1}
    if(!record.name) throw Error('Informe o nome.')
    if(kind==='service'){record.category=v('category')==='Outros'?v('customCategory'):v('category');record.cost=cents(v('cost'));record.duration=Number(v('duration'));record.price=cents(v('price'))}
    else {record.birthday=v('birthday');record.email=v('email');record.phone=v('phone')}
    await agenda.transaction('rw',agenda.names,agenda.audit,async()=>{
     if(edit?.id && (await agenda.names.get(edit.id))?.revision!==edit.revision)throw Error('Cadastro atualizado em outra janela.')
     const id=await agenda.names.put(record)
     await audit(workspace,'Cadastro',String(id),record)
    })
   }
   setEdit(undefined);setOther(false);form.reset();setToken(crypto.randomUUID());notify('Salvo.')
  } catch(error){notify(String(error))}
 }
 const title=kind==='finance'?'Financeiro':kind==='service'?'Serviços':'Clientes'
 if(!workspace)return <ActionLink to="/configuracoes">Configurar estabelecimento</ActionLink>
 return <><h1>{title}</h1>{kind==='finance' && <section className="metrics">{Object.entries(totals(rows,bills,entries,sales)).map(([label,value])=><div key={label}>{label}<strong>{money(value)}</strong></div>)}</section>}
 <section><h2>{kind==='finance'?'Nova despesa':edit?'Editar cadastro':'Novo cadastro'}</h2>
 <form key={edit?.id??0} onSubmit={submit}><fieldset>
 <label>{kind==='finance'?'Descrição':'Nome'}<input name="name" required maxLength={120} defaultValue={edit?.name}/></label>
 {kind==='client' && <><label>Nascimento opcional<input name="birthday" type="date" defaultValue={edit?.birthday}/></label><label>Telefone<input name="phone" defaultValue={edit?.phone}/></label><label>E-mail<input name="email" type="email" defaultValue={edit?.email}/></label></>}
 {kind!=='client' && <label>Valor em reais<input name="price" required defaultValue={decimal(edit?.price??0)}/></label>}
 {kind==='service' && <><label>Categoria<select name="category" onChange={e=>setOther(e.target.value==="Outros")} defaultValue={edit?.category && !['Atendimento','Consultoria','Manutenção'].includes(edit.category)?'Outros':edit?.category}><option>Atendimento</option><option>Consultoria</option><option>Manutenção</option><option>Outros</option></select></label>{other && <label>Categoria personalizada para Outros<input required name="customCategory" defaultValue={edit?.category}/></label>}<label>Custo estimado<input required name="cost" defaultValue={decimal(edit?.cost??0)}/></label><label>Duração em minutos<input name="duration" type="number" min="1" max="1440" defaultValue={edit?.duration??60} required/></label></>}
 {kind==='finance'?<><label>Data<input required type="date" name="date" defaultValue={today()}/></label><label>Forma de pagamento<input name="method" list="expense-methods"/><datalist id="expense-methods">{paymentMethods.map(v=><option key={v} value={v}/>)}</datalist></label><label>Observações<input name="notes"/></label><label>Distribuição<select name="mode"><option value="installments">Dividir o valor em parcelas mensais</option><option value="repeat">Repetir o valor mensalmente</option></select></label><label>Quantidade de meses<input required type="number" min="1" max="120" name="count" defaultValue="1"/></label><label>Categoria<input required name="category" list="expense-categories"/><datalist id="expense-categories">{expenseCategories.map(v=><option key={v} value={v}/>)}</datalist></label><label>Vencimento<input required type="date" name="due" defaultValue={today()}/></label></>:<><label>Observações<input name="notes" defaultValue={edit?.notes}/></label><label><input type="checkbox" name="inactive" defaultChecked={edit?.inactive}/>Inativo</label></>}
 <button>Salvar</button>{edit && <button type="button" onClick={()=>setEdit(undefined)}>Fechar edição</button>}</fieldset></form></section>
 {kind==='finance'?<><section><h2>Movimentação no período</h2><label>Mês do fechamento<input type="month" onChange={e=>{const m=e.target.value;if(!m)return;const [y,n]=m.split("-").map(Number);setFrom(m+"-01");setTo(new Date(Date.UTC(y,n,0)).toISOString().slice(0,10))}}/></label><label>De<input type="date" value={from} max={to} onChange={e=>setFrom(e.target.value)}/></label><label>Até<input type="date" value={to} min={from} onChange={e=>setTo(e.target.value)}/></label>{Object.entries(periodMetrics(rows,bills,entries,from,to)).map(([label,value])=><p key={label}>{label} · {money(value)}</p>)}</section><section><h2>Atendimentos</h2>{rows.map(r=>{
 const b=balance(r,entries)
 return <article key={r.id}><strong>{records.find(n=>n.id===r.client_id)?.name} · {r.start.replace('T',' ')}</strong><p>{r.status} · Recebido {money(b.received)} · Previsto {money(b.forecast)} · A receber {money(b.due)} · Crédito {money(b.credit)}</p>
 <ConsumeButton row={r} notify={notify}/><Payment workspace={workspace} origin={r.id} source="booking" notify={notify}/></article>
 })}</section><section><h2>Contas a pagar</h2>{bills.map(b=><article key={b.id}><strong>{b.description}</strong> · {b.due} · Saldo {money(b.amount-entries.filter(e=>e.source==='expense'&&e.origin===b.id).reduce((n,e)=>n+e.amount,0))}
 <Payment workspace={workspace} origin={b.id} source="expense" notify={notify}/></article>)}</section>
 <HistoryPanel workspace={workspace}/><ReportPanel workspace={workspace} from={from} to={to} rows={rows} bills={bills} sales={sales} entries={entries} items={items}/><PlanningView workspace={workspace} rows={rows} entries={entries} bills={bills} sales={sales}/><section><h2>Histórico de pagamentos</h2>{entries.map(e=><p key={e.id}>{e.date} · {e.source==='booking'?'Atendimento':e.source==='sale'?'Venda':e.source==='expense'?'Despesa':e.source} · {money(e.amount)}</p>)}</section></>:<section><label>Pesquisar<input value={query} onChange={e=>search(e.target.value)}/></label>
 {records.filter(r=>r.kind===kind && r.name.toLocaleLowerCase().includes(query.toLocaleLowerCase())).map(r=><article key={r.id}><strong>{r.name}</strong> {r.inactive?'Inativo':''} <button onClick={()=>{setEdit(r);setOther(!!r.category && !["Atendimento","Consultoria","Manutenção"].includes(r.category))}}>Editar</button></article>)}</section>}
 {edit && kind==='service' && <PricingForm key={edit.id} service={records.find(r=>r.id===edit.id)??edit} items={items} notify={notify}/>}
 {edit && kind==='client' && <section><h2>Histórico do cliente</h2>{sales.filter(s=>s.clientId===edit.id).map(s=><article key={s.id}><strong>Venda · {s.date} · {money(s.amount)}</strong><p>{s.lines.map(l=>l.name).join(", ")} · {s.cancelled?"Cancelada":"Ativa"}</p>{entries.filter(e=>e.source==="sale" && e.origin===s.id).map(e=><p key={e.id}>{e.date} · {money(e.amount)}</p>)}</article>)}{rows.filter(r=>r.client_id===edit.id).map(r=>{
  const account=balance(r,entries)
  return <article key={r.id}>{r.start.replace('T',' ')} · {r.status} · {money(r.price)}
    <p>Recebido {money(account.received)} · Previsto {money(account.forecast)} · A receber {money(account.due)}</p>
    {entries.filter(e=>e.source==='booking' && e.origin===r.id).map(e=><p key={e.id}>{e.date} · {money(e.amount)}</p>)}
  </article>
 })}</section>}
 <p role="status">{msg}</p></>
}
export function Payment({workspace,origin,source,notify}:{workspace:string;origin:number|string;source:Entry['source'];notify:(s:string)=>void}){
 const [key,newKey]=useState(()=>crypto.randomUUID())
 async function submit(event:FormEvent<HTMLFormElement>){
  event.preventDefault()
  const form=event.currentTarget
  const data=new FormData(form)
  try {
   const amount=cents(String(data.get('amount')))
   await post(workspace,source,origin,data.get('action')==='reverse'?-amount:amount,key)
   form.reset();newKey(crypto.randomUUID());notify('Movimentação registrada.')
  } catch(error){notify(String(error))}
 }
 return <form onSubmit={submit}><label>Valor do pagamento<input required name="amount" inputMode="decimal"/></label>
 <select name="action" aria-label="Operação"><option value="pay">Pagamento</option><option value="reverse">Estorno</option></select><button>Registrar</button></form>
}
