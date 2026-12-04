import {agenda} from './database'
import {audit} from './accounts'
import {today} from './domain'
import {z} from 'zod'
export async function stockAdjustment(workspace:string,itemId:string,quantity:number,entryCost:number,reason:string,id:string){
 z.number().int().safe().refine(n=>n!==0).parse(quantity);z.string().trim().min(1).parse(reason);z.number().int().nonnegative().parse(entryCost)
 await agenda.transaction('rw',[agenda.items,agenda.moves,agenda.audit],async()=>{
  const prior=await agenda.moves.get(id)
  if(prior){if(prior.item!==itemId||prior.quantity!==quantity||prior.workspace!==workspace)throw Error('Movimento conflitante.');return}
  const item=await agenda.items.get(itemId)
  if(item?.workspace!==workspace || item.quantity+quantity<0)throw Error('Saldo insuficiente ou item inválido.')
  const cost=quantity>0?entryCost:Number((BigInt(item.value)*BigInt(-quantity)+BigInt(item.quantity)/2n)/BigInt(item.quantity))
  await agenda.items.update(itemId,{quantity:item.quantity+quantity,value:item.value+(quantity>0?cost:-cost)})
  await agenda.moves.add({id,workspace,item:itemId,date:today(),quantity,cost,origin:reason})
  await audit(workspace,'Ajuste físico',itemId,{quantity,cost,reason,id})
 })
}
