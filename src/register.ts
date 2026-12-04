import {z} from 'zod'
import {agenda} from './database'
import {addBill,audit} from './accounts'
export const recordSchema=z.object({id:z.uuid(),workspace:z.uuid(),kind:z.enum(['plan','reserve','goal','supplier','blockedDay']),description:z.string().trim().min(1).max(200),category:z.string().max(200),amount:z.number().int().nonnegative(),date:z.iso.date(),revision:z.number().int().nonnegative(),state:z.enum(['active','archived','converted'])})
export type LocalRecord=z.infer<typeof recordSchema>
export async function saveRecord(input:LocalRecord,convert=false){
 const data=recordSchema.parse(input)
 return agenda.transaction('rw',[agenda.table('register'),agenda.bills,agenda.bookings,agenda.audit],async()=>{
  const t=agenda.table<LocalRecord>('register'),prior=await t.get(data.id)
  if(prior && (prior.workspace!==data.workspace||prior.revision!==data.revision||prior.state!=='active'))throw Error('Registro mudou. Reabra os dados atuais.')
  if(!prior && data.revision!==0)throw Error('Registro ausente.')
  if(data.kind==='reserve' && (await t.where({workspace:data.workspace}).toArray()).some(r=>r.kind==='reserve'&&r.id!==data.id))throw Error('A reserva foi atualizada em outra janela.')
  if(data.kind==='blockedDay' && data.state==='active'){
   if((await t.where({workspace:data.workspace}).toArray()).some(r=>r.kind==='blockedDay'&&r.state==='active'&&r.date===data.date&&r.id!==data.id))throw Error('Dia já bloqueado.')
   if((await agenda.bookings.where({workspace:data.workspace}).toArray()).some(b=>b.start.startsWith(data.date)&&['Confirmado','Agendado','Em atendimento'].includes(b.status)))throw Error('Reagende os horários ativos antes de bloquear o dia.')
  }
  if(convert){
   if(!prior || data.kind!=='plan')throw Error('Planejamento inválido.')
   await addBill({id:data.id,workspace:data.workspace,amount:data.amount,date:data.date,due:data.date,category:data.category,description:data.description})
   data.state='converted'
  }
  await t.put({...data,revision:data.revision+1})
  await audit(data.workspace,convert?'Planejamento convertido':data.kind,data.id,{before:prior,after:data})
 })
}
export async function ownerEntry(workspace:string,source:'aporte'|'retirada'|'prolabore',amount:number,date:string,id:string){
 z.uuid().parse(workspace);z.uuid().parse(id);z.number().int().positive().parse(amount);z.iso.date().parse(date)
 await agenda.transaction('rw',agenda.entries,agenda.audit,async()=>{
  const prior=await agenda.entries.get(id)
  if(prior){if(prior.workspace!==workspace||prior.amount!==amount||prior.source!==source||prior.date!==date)throw Error('Operação conflitante.');return}
  await agenda.entries.add({id,workspace,source,origin:id,date,amount})
  await audit(workspace,source,id,{amount,date})
 })
}
