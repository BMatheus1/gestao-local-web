import {useState} from 'react'
import type {Booking} from './schedule'
import type {Sale} from './inventory'
import type {Bill,Entry} from './accounts'
import {money,cents,today} from './domain'
import {project,obligations,type Flow} from './planning'
export function PlanningView({rows,bills,sales,entries}:{rows:Booking[];bills:Bill[];sales:Sale[];entries:Entry[]}){
 const start=today()
 const horizon=(days:number)=>{const d=new Date(start+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+days-1);return d.toISOString().slice(0,10)}
 const [end,setEnd]=useState(horizon(30)),[date,setDate]=useState(start),[amount,setAmount]=useState('0'),[reserve,setReserve]=useState('0'),[filter,setFilter]=useState('Todos')
 const flows=obligations(rows,bills,sales,entries)
 const overdue=flows.filter(f=>f.date<start && (f.kind==='A receber'||f.kind==='A pagar'))
 const opening=entries.reduce((n,e)=>n+(e.source==='expense'?-e.amount:e.amount),0)
 let simulation:Flow[]=[],floor=0,valid=true
 try{floor=cents(reserve);const cost=cents(amount);if(cost)simulation=[{date,label:'Compra planejada',kind:'Simulação',amount:-cost}]}catch{valid=false}
 const days=valid?project(opening,start,end,floor,[...flows,...simulation]):[]
 return <section><h2>Planejamento e vencimentos</h2>
 <p>{overdue.length} pendência(s) vencida(s) · A pagar {money(-overdue.filter(f=>f.amount<0).reduce((n,f)=>n+f.amount,0))} · A receber {money(overdue.filter(f=>f.amount>0).reduce((n,f)=>n+f.amount,0))}</p>
 <label>Prazo<select defaultValue="30" onChange={e=>setEnd(horizon(Number(e.target.value)))}>{[7,15,30,60,90].map(d=><option key={d} value={d}>{d} dias</option>)}</select></label>
 <label>Projetar até<input type="date" min={start} value={end} onChange={e=>setEnd(e.target.value)}/></label>
 <label>Reserva mínima da simulação<input value={reserve} onChange={e=>setReserve(e.target.value)}/></label>
 <label>Gasto simulado em reais<input value={amount} onChange={e=>setAmount(e.target.value)}/></label>
 <label>Data do gasto<input type="date" min={start} value={date} onChange={e=>setDate(e.target.value)}/></label>
 <p>Saldo inicial {money(opening)}. O cenário conservador considera apenas as saídas.</p>
 {!valid && <p role="alert">Informe valores monetários válidos.</p>}
 {days.map(d=><article key={d.date}><strong>{d.date} · {d.level}</strong><p>Previsto {money(d.projected)} · Conservador {money(d.conservative)}</p><small>{d.level==='Vermelho'?'Caixa projetado negativo.':d.level==='Amarelo'?'A reserva depende dos recebimentos ou pode ficar descoberta.':'Reserva coberta nas projeções.'}</small></article>)}
 <label>Situação<select value={filter} onChange={e=>setFilter(e.target.value)}>{['Todos','Vencidos','Hoje','Próximos'].map(s=><option key={s}>{s}</option>)}</select></label>
 {flows.filter(f=>f.date<=end && (filter==='Todos'||(filter==='Hoje'?f.date===start:filter==='Vencidos'?overdue.includes(f):f.date>start))).map((f,i)=><p key={i}>{f.date} · {f.label} · {f.kind} · {money(f.amount)}</p>)}
 </section>
}
