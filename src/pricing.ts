import {z} from 'zod'
import {agenda} from './database'
import {audit} from './accounts'
import {today} from './domain'
import type {Item} from './inventory'
export type Recipe={item:string;quantity:number}[]
export type Pricing={recipe:Recipe;hour:number;indirect:number;fee:number;commission:number;margin:number}
export function quoteService(config:Pricing,duration:number,current:number,items:Item[]){
 const whole=z.number().int().nonnegative().safe()
 const basis=config.fee+config.commission+config.margin
 for(const n of [config.hour,config.indirect,config.fee,config.commission,config.margin,duration,current])whole.parse(n)
 if(basis>=10000)throw Error('Taxas, comissão e margem devem somar menos de 100%.')
 if(new Set(config.recipe.map(r=>r.item)).size!==config.recipe.length)throw Error('Material repetido.')
 const lines=config.recipe.map(r=>{
  whole.positive().parse(r.quantity)
  const i=items.find(i=>i.id===r.item)
  if(!i || !i.quantity || i.use==='Revenda')throw Error('Material sem saldo para estimar o custo.')
  const cost=whole.parse(Number((BigInt(i.value)*BigInt(r.quantity)+BigInt(i.quantity)/2n)/BigInt(i.quantity)))
  return {...r,cost}
 })
 const materials=lines.reduce((s,r)=>s+r.cost,0)
 const base=materials+Math.round(config.hour*duration/60)+config.indirect
 const profit=current-base-Math.round(current*(config.fee+config.commission)/10000)
 return {lines,materials,base,suggested:Math.ceil(base*10000/(10000-basis)),profit,margin:current?profit/current:0}
}
export async function savePricing(workspace:string,id:number,config:Pricing,revision:number){
 return agenda.transaction('rw',agenda.items,agenda.names,agenda.audit,async()=>{
  const service=await agenda.names.get(id)
  if(!service || service.workspace!==workspace || service.kind!=='service' || (service.revision??0)!==revision)throw Error('Reabra a ficha atualizada.')
  const quote=quoteService(config,service.duration??60,service.price??0,await agenda.items.where({workspace}).toArray())
  await agenda.names.update(id,{pricing:config,cost:quote.base,revision:revision+1})
  await audit(workspace,'Ficha técnica',String(id),config)
  return quote
 })
}
export async function consume(workspace:string,id:number){
 await agenda.transaction('rw',[agenda.bookings,agenda.names,agenda.moves,agenda.items,agenda.audit],async()=>{
  const row=await agenda.bookings.get(id)
  if(!row || row.workspace!==workspace || row.status!=='Concluído')throw Error('Selecione um atendimento concluído.')
  if(row.materialCost!==undefined)return
  const service=await agenda.names.get(row.service_id)
  if(!service?.pricing?.recipe.length || service.workspace!==workspace)throw Error('O serviço precisa de ficha de materiais.')
  const {lines,materials}=quoteService(service.pricing,row.duration,row.price,await agenda.items.where({workspace}).toArray())
  for(const l of lines){
   const item=(await agenda.items.get(l.item))!
   if(l.quantity>item.quantity)throw Error('Estoque insuficiente para o consumo.')
   await agenda.items.update(item.id,{quantity:item.quantity-l.quantity,value:item.value-l.cost})
   await agenda.moves.add({id:'consumo-'+id+'-'+item.id,workspace,item:item.id,date:today(),origin:'Consumo',quantity:-l.quantity,cost:l.cost})
  }
  await agenda.bookings.update(id,{materialCost:materials,revision:row.revision+1})
  await audit(workspace,'Consumo do atendimento',String(id),lines)
 })
}
