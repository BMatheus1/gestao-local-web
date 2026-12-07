import {useState,type FormEvent} from 'react'
import {saveRecord,ownerEntry,type LocalRecord} from './register'
import {cents,decimal,money,today} from './domain'
export function RegisterPanel({workspace,records,suppliers=false}:{workspace:string;records:LocalRecord[];suppliers?:boolean}){
 const [selected,select]=useState<LocalRecord>(),[kind,setKind]=useState(suppliers?'supplier':'plan'),[message,notify]=useState('')
 const [token,renew]=useState(()=>crypto.randomUUID())
 async function save(e:FormEvent<HTMLFormElement>){
  e.preventDefault();const form=e.currentTarget,f=new FormData(form),v=(k:string)=>String(f.get(k)??'')
  try{
   if(kind==='aporte'||kind==='retirada'||kind==='prolabore')await ownerEntry(workspace,kind,cents(v('amount')),v('date'),token)
   else {
    const prior=selected??(kind==='reserve'?records.find(r=>r.kind==='reserve'):undefined)
    await saveRecord({id:prior?.id??token,workspace,kind:kind as LocalRecord['kind'],amount:suppliers?0:cents(v('amount')),date:v('date')||today(),description:v('description')||kind,category:v('category'),revision:prior?.revision??0,state:'active'})
   }
   form.reset();select(undefined);renew(crypto.randomUUID());notify('Registro salvo.')
  }catch(err){notify(String(err))}
 }
 async function change(r:LocalRecord,convert:boolean){
  if(!confirm(convert?'Criar uma conta a pagar com este gasto?':'Excluir este registro das listas de seleção?'))return
  try{await saveRecord({...r,state:convert?'active':'archived'},convert);notify('Registro atualizado.')}catch(err){notify(String(err))}
 }
 return <section><h2>{suppliers?'Fornecedores':'Planos, metas e capital'}</h2><form key={selected?.id??token} onSubmit={save}><fieldset>
 {!suppliers && <label>Tipo de registro<select value={kind} disabled={!!selected} onChange={e=>setKind(e.target.value)}>{Object.entries({plan:'Gasto planejado',reserve:'Reserva mínima',goal:'Meta mensal de faturamento',aporte:'Aporte',retirada:'Retirada pessoal',prolabore:'Pró-labore'}).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>}
 <label>{suppliers?'Nome do fornecedor':'Descrição'}<input name="description" required={suppliers||kind==='plan'||kind==='goal'} defaultValue={selected?.description}/></label>
 <label>{suppliers?'Contato':'Categoria'}<input name="category" defaultValue={selected?.category}/></label>
 {!suppliers && <><label>Valor do registro<input name="amount" required defaultValue={decimal(selected?.amount??0)}/></label><label>Data do registro<input type="date" required name="date" defaultValue={selected?.date??today()}/></label></>}
 <button>Salvar registro</button>{selected&&<button type="button" onClick={()=>select(undefined)}>Sair da edição</button>}</fieldset></form>
 {records.filter(r=>r.kind!=='blockedDay' && r.state!=='archived' && (r.kind==='supplier')===suppliers).map(r=><article key={r.id}><strong>{r.description}</strong> · {r.category} {suppliers?'':money(r.amount)+' · '+r.date} · {r.state==='active'?'Ativo':'Convertido'}
 {r.state==='active'&&<><button onClick={()=>{select(r);setKind(r.kind)}}>Editar registro</button>{r.kind!=='reserve'&&<button onClick={()=>change(r,false)}>Excluir registro</button>}{r.kind==='plan'&&<button onClick={()=>change(r,true)}>Converter em conta a pagar</button>}</>}</article>)}
 <p role="status">{message}</p></section>
}
