import {useState,type FormEvent} from 'react'
import {cents,decimal,money,quantity} from './domain'
import {savePricing,consume} from './pricing'
import type {Item} from './inventory'
import type {Booking,Contact} from './schedule'
export function PricingForm({service,items,notify}:{service:Contact;items:Item[];notify:(s:string)=>void}){
 const saved=service.pricing
 const [result,setResult]=useState('')
 async function save(e:FormEvent<HTMLFormElement>){
  e.preventDefault()
  const f=new FormData(e.currentTarget),value=(key:string)=>String(f.get(key)??'')
  try{
   const recipe=items.filter(i=>value(i.id) && quantity(value(i.id))>0).map(i=>({item:i.id,quantity:quantity(value(i.id))}))
   const q=await savePricing(service.workspace,service.id!,{recipe,hour:cents(value('hour')),indirect:cents(value('indirect')),fee:cents(value('fee')),commission:cents(value('commission')),margin:cents(value('margin'))},service.revision??0)
   setResult('Materiais '+money(q.materials)+' · Custo total '+money(q.base)+' · Preço sugerido '+money(q.suggested)+' · Lucro estimado '+money(q.profit)+' · Margem '+(q.margin*100).toFixed(1)+'%')
  }catch(err){notify(String(err))}
 }
 return <section><h2>Precificação de {service.name}</h2><form onSubmit={save}><fieldset>
 {items.filter(i=>i.use!=='Revenda').map(i=><label key={i.id}>{i.name} ({i.unit})<input name={i.id} defaultValue={(saved?.recipe.find(l=>l.item===i.id)?.quantity??0)/1000}/></label>)}
 {([['hour','Valor da hora'],['indirect','Custo indireto por atendimento'],['fee','Taxa (%)'],['commission','Comissão (%)'],['margin','Margem desejada (%)']] as const).map(([key,label])=><label key={key}>{label}<input name={key} defaultValue={decimal(saved?.[key]??0)}/></label>)}
 <button>Calcular e salvar ficha</button></fieldset></form><p role="status">{result}</p></section>
}
export function ConsumeButton({row,notify}:{row:Booking;notify:(s:string)=>void}){
 if(row.status!=='Concluído')return null
 if(row.materialCost!==undefined)return <p>Custo de materiais registrado {money(row.materialCost)}</p>
 return <button onClick={async()=>{try{await consume(row.workspace,row.id);notify('Consumo registrado.')}catch(err){notify(String(err))}}}>Registrar consumo da ficha</button>
}
