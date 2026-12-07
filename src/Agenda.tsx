import ActionLink from "./components/ActionLink";
import {useRegister} from './use-register'
import {saveRecord} from './register'
import {discountAmount,type Discount} from './discount'
import { useEffect, useState, type FormEvent } from 'react'
import { liveQuery } from 'dexie'
import { AgendaCalendar } from './components/AgendaCalendar'
import { cents, decimal, today } from './domain'
import { identityRepository } from './identity'
import { agenda, saveBooking, type Booking, type Contact } from './schedule'
import { statuses } from './accounts'

export function Agenda() {
  const [workspace, setWorkspace] = useState('')
  const [day,setDay] = useState(today)
  const records=useRegister(workspace)
  const blocks=records.filter(r=>r.kind==="blockedDay" && r.state==="active")
  const [view,setView] = useState('week')
  const [rows,setRows] = useState<Booking[]>([])
  const [catalog,setCatalog] = useState<Contact[]>([])
  const [names,setNames] = useState(new Map<number,string>())
  const [entry,setEntry] = useState<{date:string; row?:Booking}>()
  const [message,setMessage] = useState('')
  useEffect(() => {
    const sub = liveQuery(async () => {
      const id = (await identityRepository.read())?.id ?? ''
      return {id, rows:await agenda.bookings.where({workspace:id}).toArray(), names:await agenda.names.where({workspace:id}).toArray()}
    }).subscribe({next: result => {
      setWorkspace(result.id)
      setRows(result.rows);setCatalog(result.names)
      setNames(new Map(result.names.map(n => [n.id!,n.name])))
    }, error: () => setMessage('Falha ao abrir a agenda local.')})
    return () => sub.unsubscribe()
  },[])
  async function save(event:FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const value = (key:string) => String(form.get(key) ?? '')
    try {
      const discount:Discount={mode:value("discountMode")==="percentual"?"percentual":"reais",value:cents(value("discount")),reason:value("reason")}
      if(entry?.row && (entry.row.price!==cents(value("price"))-discountAmount(cents(value("price")),discount) || entry.row.status!==value("status")) && !window.confirm("Alterar o atendimento? Pagamentos anteriores serão preservados. Confira diferenças e créditos no Financeiro.")) return
      await saveBooking(workspace,{discount,client:value('client'), service:value('service'), start:value('start'),
        status:statuses.find(s=>s===value('status')),notes:value('notes'),duration:Number(value('duration')),price:cents(value('price'))},entry?.row)
      setEntry(undefined)
      setMessage('Horário salvo.')
    } catch(error) {setMessage(error instanceof Error ? error.message : 'Falha ao salvar.')}
  }
  return <><h1>Agenda</h1>{workspace ? <>
    <label>Visualização<select value={view} onChange={e=>setView(e.target.value)}>
      <option value="day">Dia</option><option value="week">Semana</option><option value="month">Mês</option></select></label>
    <AgendaCalendar reference={day} onReference={setDay} view={view} appointments={rows.filter(r=>r.status!=="Arquivado")}
      blockedDays={new Map(blocks.map(r=>[r.date,{reason:r.description}]))} dayActions={<button onClick={()=>setEntry({date:day})}>Agendar</button>}
      name={id=>names.get(id) ?? ''} create={date=>setEntry({date})}
      edit={a=>setEntry({date:a.start.slice(0,10),row:rows.find(row=>row.id===a.id)})}/>
    <button onClick={async()=>{try{
      const prior=blocks.find(r=>r.date===day)
      await saveRecord(prior?{...prior,state:'archived'}:{id:crypto.randomUUID(),workspace,kind:'blockedDay',description:'Dia bloqueado',date:day,category:'Agenda',amount:0,revision:0,state:'active'})
      setMessage(prior?'Dia liberado.':'Dia bloqueado.')
    }catch(err){setMessage(String(err))}}}>{blocks.some(r=>r.date===day)?'Liberar dia selecionado':'Bloquear dia selecionado'}</button>
    <details><summary>Histórico de horários</summary>{rows.map(r=><p key={r.id}><button onClick={()=>setEntry({date:r.start.slice(0,10),row:r})}>{r.start.replace("T"," ")} · {names.get(r.client_id)} · {r.status}</button></p>)}</details>
    {entry && <section key={entry.row?.id ?? entry.date}><h2>{entry.row ? 'Editar horário' : 'Novo horário'}</h2>
      <form onSubmit={save}><fieldset>
      <datalist id="clients">{catalog.filter(n=>n.kind==="client" && !n.inactive).map(n=><option key={n.id} value={n.name}/>)}</datalist><label>Cliente<input list="clients" name="client" required maxLength={120} defaultValue={names.get(entry.row?.client_id ?? -1)}/></label>
      <datalist id="services">{catalog.filter(n=>n.kind==="service" && !n.inactive).map(n=><option key={n.id} value={n.name}/>)}</datalist><label>Serviço<input list="services" onChange={e=>{const s=catalog.find(n=>n.kind==="service" && n.name===e.target.value);const form=e.currentTarget.form;if(s && form){if(s.price!==undefined)(form.elements.namedItem("price") as HTMLInputElement).value=decimal(s.price);if(s.duration)(form.elements.namedItem("duration") as HTMLInputElement).value=String(s.duration)}}} name="service" required maxLength={120} defaultValue={names.get(entry.row?.service_id ?? -1)}/></label>
      <label>Início<input name="start" type="datetime-local" required defaultValue={entry.row?.start ?? entry.date+'T09:00'}/></label>
      <label>Duração em minutos<input name="duration" type="number" min="1" max="1440" required defaultValue={entry.row?.duration ?? 60}/></label>
      <label>Valor em reais<input name="price" inputMode="decimal" required defaultValue={decimal(entry.row?.original ?? entry.row?.price ?? 0)}/></label>
      <label>Tipo de desconto<select name="discountMode" defaultValue={entry.row?.discount?.mode}><option value="reais">Reais</option><option value="percentual">Percentual</option></select></label><label>Desconto<input name="discount" defaultValue={decimal(entry.row?.discount?.value??0)}/></label><label>Motivo do desconto<input name="reason" defaultValue={entry.row?.discount?.reason}/></label><label>Situação<select name="status" defaultValue={entry.row?.status??"Agendado"}>{statuses.map(s=><option key={s}>{s}</option>)}</select></label><label>Observações<input name="notes" defaultValue={entry.row?.notes}/></label><button>Salvar horário</button><button type="button" onClick={()=>setEntry(undefined)}>Fechar</button>
      </fieldset></form></section>}
    </> : <ActionLink to="/configuracoes">Configurar estabelecimento para agendar</ActionLink>}
    <p role="status">{message}</p></>
}
