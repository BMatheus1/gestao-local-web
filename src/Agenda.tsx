import { useEffect, useState, type FormEvent } from 'react'
import { liveQuery } from 'dexie'
import { AgendaCalendar } from './components/AgendaCalendar'
import { cents, decimal, today } from './domain'
import { identityRepository } from './identity'
import { agenda, saveBooking, type Booking } from './schedule'
import { Link } from 'react-router-dom'

export function Agenda() {
  const [workspace, setWorkspace] = useState('')
  const [day,setDay] = useState(today)
  const [view,setView] = useState('week')
  const [rows,setRows] = useState<Booking[]>([])
  const [names,setNames] = useState(new Map<number,string>())
  const [entry,setEntry] = useState<{date:string; row?:Booking}>()
  const [message,setMessage] = useState('')
  useEffect(() => {
    const sub = liveQuery(async () => {
      const id = (await identityRepository.read())?.id ?? ''
      return {id, rows:await agenda.bookings.where({workspace:id}).toArray(), names:await agenda.names.where({workspace:id}).toArray()}
    }).subscribe({next: result => {
      setWorkspace(result.id)
      setRows(result.rows)
      setNames(new Map(result.names.map(n => [n.id!,n.name])))
    }, error: () => setMessage('Falha ao abrir a agenda local.')})
    return () => sub.unsubscribe()
  },[])
  async function save(event:FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const value = (key:string) => String(form.get(key) ?? '')
    try {
      await saveBooking(workspace,{client:value('client'), service:value('service'), start:value('start'),
        duration:Number(value('duration')),price:cents(value('price'))},entry?.row)
      setEntry(undefined)
      setMessage('Horário salvo.')
    } catch(error) {setMessage(error instanceof Error ? error.message : 'Falha ao salvar.')}
  }
  return <><h1>Agenda</h1>{workspace ? <>
    <label>Visualização<select value={view} onChange={e=>setView(e.target.value)}>
      <option value="day">Dia</option><option value="week">Semana</option><option value="month">Mês</option></select></label>
    <AgendaCalendar reference={day} onReference={setDay} view={view} appointments={rows}
      blockedDays={new Map()} dayActions={<button onClick={()=>setEntry({date:day})}>Agendar</button>}
      name={id=>names.get(id) ?? ''} create={date=>setEntry({date})}
      edit={a=>setEntry({date:a.start.slice(0,10),row:rows.find(row=>row.id===a.id)})}/>
    {entry && <section key={entry.row?.id ?? entry.date}><h2>{entry.row ? 'Editar horário' : 'Novo horário'}</h2>
      <form onSubmit={save}><fieldset>
      <label>Cliente<input name="client" required maxLength={120} defaultValue={names.get(entry.row?.client_id ?? -1)}/></label>
      <label>Serviço<input name="service" required maxLength={120} defaultValue={names.get(entry.row?.service_id ?? -1)}/></label>
      <label>Início<input name="start" type="datetime-local" required defaultValue={entry.row?.start ?? entry.date+'T09:00'}/></label>
      <label>Duração em minutos<input name="duration" type="number" min="1" max="1440" required defaultValue={entry.row?.duration ?? 60}/></label>
      <label>Valor em reais<input name="price" inputMode="decimal" required defaultValue={decimal(entry.row?.price ?? 0)}/></label>
      <button>Salvar horário</button><button type="button" onClick={()=>setEntry(undefined)}>Fechar</button>
      </fieldset></form></section>}
    </> : <Link to="/configuracoes">Configurar estabelecimento para agendar</Link>}
    <p role="status">{message}</p></>
}
