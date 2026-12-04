import {agenda} from './database'
import {audit} from './accounts'
import {today} from './domain'
import {z} from 'zod'
import type {Sale} from './inventory'
export function saleCharge(s:Sale){return s.cancelled?0:s.amount-(s.allowance??0)}
export function installments(amount:number,due:string,count:number){
 z.number().int().min(1).max(120).parse(count)
 if(count>1 && count>amount)throw Error('Cada parcela precisa de ao menos um centavo.')
 const [year,month,day]=due.split('-').map(Number)
 return Array.from({length:count},(_,i)=>{
  const d=new Date(Date.UTC(year,month+i,0));d.setUTCDate(Math.min(day,d.getUTCDate()))
  return {date:d.toISOString().slice(0,10),amount:Math.floor(amount/count)+(i<amount%count?1:0)}
 })
}
export function unpaidParts(s:Sale,paid:number){
 let remaining=saleCharge(s)
 return (s.parts??[{date:s.due,amount:s.amount}]).map(p=>{
  const charge=Math.min(remaining,p.amount);remaining-=charge
  const used=Math.min(charge,paid);paid-=used
  return {date:p.date,amount:charge-used}
 }).filter(p=>p.amount>0)
}
export async function adjustSale(workspace:string,id:string,action:'cancel'|'return',item:string,quantity:number,allowance:number,token:string){
 await agenda.transaction('rw',[agenda.sales,agenda.items,agenda.moves,agenda.audit],async()=>{
  const sale=await agenda.sales.get(id)
  if(!sale || sale.workspace!==workspace)throw Error('Venda inválida.')
  if(sale.tokens?.includes(token))return
  if(action==='cancel'){
   if(sale.cancelled)return
   await agenda.sales.update(id,{cancelled:true,adjustments:[...(sale.adjustments??[]),{date:today(),revenue:-saleCharge(sale),cost:0}],tokens:[...(sale.tokens??[]),token]})
  }else{
   z.number().int().positive().parse(quantity);z.number().int().min(0).max(saleCharge(sale)).parse(allowance)
   const line=sale.lines.find(l=>l.item===item),product=await agenda.items.get(item)
   if(!line || !product || product.workspace!==workspace)throw Error('Produto inválido.')
   const returned=line.returned??0,newQty=returned+quantity
   if(newQty>line.quantity)throw Error('Quantidade superior à vendida.')
   const allocated=(q:number)=>Number((BigInt(line.cost)*BigInt(q)+BigInt(line.quantity)/2n)/BigInt(line.quantity))
   const cost=allocated(newQty)-allocated(returned)
   await agenda.items.update(item,{quantity:product.quantity+quantity,value:product.value+cost})
   await agenda.moves.add({id:token,workspace,item,date:today(),quantity,cost,origin:'Devolução da venda '+id})
   await agenda.sales.update(id,{lines:sale.lines.map(l=>l.item===item?{...l,returned:newQty}:l),adjustments:[...(sale.adjustments??[]),{date:today(),revenue:-allowance,cost:-cost}],allowance:(sale.allowance??0)+allowance,tokens:[...(sale.tokens??[]),token]})
  }
  await audit(workspace,action==='cancel'?'Cancelamento de venda':'Devolução física',id,{item,quantity,allowance,token})
 })
}
