import {useState,useEffect} from 'react'
import {liveQuery} from 'dexie'
import {agenda} from './database'
import type {Audit} from './accounts'
export function HistoryPanel({workspace}:{workspace:string}){
 const [rows,setRows]=useState<Audit[]>([]),[search,setSearch]=useState(''),[limit,setLimit]=useState(30)
 useEffect(()=>{const sub=liveQuery(()=>agenda.audit.where({workspace}).reverse().toArray()).subscribe(setRows);return ()=>sub.unsubscribe()},[workspace])
 const filtered=rows.filter(r=>(r.action+' '+r.origin+' '+r.detail).toLocaleLowerCase().includes(search.toLocaleLowerCase()))
 return <details><summary>Histórico de operações</summary><section><label>Pesquisar no histórico<input type="search" value={search} onChange={e=>{setSearch(e.target.value);setLimit(30)}}/></label>
 {filtered.slice(0,limit).map(r=><details key={r.id}><summary>{new Date(r.at).toLocaleString('pt-BR')} · {r.action}</summary><p>Origem · {r.origin}</p><pre style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{r.detail}</pre></details>)}
 {!filtered.length&&<p>Nenhuma operação encontrada.</p>}
 {filtered.length>limit&&<button onClick={()=>setLimit(limit+30)}>Carregar mais operações</button>}</section></details>
}
