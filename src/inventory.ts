import {discountAmount,type Discount} from './discount'
import {installments} from './sale-adjustments'
import { z } from 'zod'
import { agenda } from './schedule'
import { audit, post, type Bill } from './accounts'
import { today } from './domain'

export type Item = {id:string;workspace:string;name:string;unit:string;use:'Revenda'|'Consumo interno'|'Uso misto';price:number;minimum:number;quantity:number;value:number}
type Line = {returned?:number;item:string;name:string;quantity:number;price:number;cost:number}
type SaleDetails={clientId?:number;method?:string;notes?:string}
export type Sale = SaleDetails & {requestSignature?:string;discountSpec?:Discount;adjustments?:{date:string;revenue:number;cost:number}[];cancelled?:boolean;allowance?:number;tokens?:string[];parts?:{date:string;amount:number}[];id:string;workspace:string;date:string;due:string;amount:number;cost:number;discount:number;lines:Line[]}
export type StockMove = {id:string;workspace:string;item:string;date:string;quantity:number;cost:number;origin:string}
const natural=z.number().int().nonnegative().safe()
const positive=natural.positive()
function prorate(total:number,part:number,whole:number){
  const denominator=BigInt(whole)
  return natural.parse(Number((BigInt(total)*BigInt(part)+denominator/2n)/denominator))
}
export function createItem(workspace:string,name:string,unit:string,use:Item['use'],price:number,minimum:number,id:string){
 const item={workspace:z.string().min(1).parse(workspace),name:z.string().trim().min(1).max(120).parse(name),unit:z.string().trim().min(1).parse(unit),use:z.enum(['Revenda','Consumo interno','Uso misto']).parse(use),price:natural.parse(price),minimum:natural.parse(minimum),id:z.uuid().parse(id),quantity:0,value:0}
 return agenda.transaction('rw',agenda.items,agenda.audit,async()=>{
  await agenda.items.add(item)
  await audit(workspace,'Cadastro de estoque',id,item)
 })
}
export async function purchase(workspace:string,itemId:string,quantity:number,cost:number,paid:number,due:string,id:string,supplierId?:string){
 positive.parse(quantity);positive.parse(cost);natural.max(cost).parse(paid);z.iso.date().parse(due);z.uuid().parse(id)
 await agenda.transaction('rw',[agenda.items,agenda.moves,agenda.bills,agenda.entries,agenda.bookings,agenda.sales,agenda.audit,agenda.table("register")],async()=>{
  const item=await agenda.items.get(itemId)
  if(!item || item.workspace!==workspace)throw Error('Produto indisponível.')
  if(await agenda.moves.get(id)){
    const prior=await agenda.moves.get(id)
    if(prior?.workspace!==workspace || prior.item!==itemId || prior.quantity!==quantity || prior.cost!==cost)throw Error('Operação conflitante.')
    return
  }
  const date=today()
  const supplier=supplierId?await agenda.table('register').get(supplierId):undefined
  if(supplierId && (supplier?.workspace!==workspace||supplier.kind!=='supplier'||supplier.state!=='active'))throw Error('Fornecedor indisponível.')
  const bill:Bill={id,workspace,date,due,description:'Compra de '+item.name,category:'Compra de estoque',amount:cost,stockPurchase:true,supplierId,supplierName:supplier?.description}
  await agenda.bills.add(bill)
  await agenda.items.update(itemId,{quantity:natural.parse(item.quantity+quantity),value:natural.parse(item.value+cost)})
  await agenda.moves.add({id,workspace,item:itemId,date,quantity,cost,origin:'Compra'})
  if(paid)await post(workspace,'expense',id,paid,id+'-pago')
  await audit(workspace,'Compra',id,bill)
 })
}
export async function sell(workspace:string,basket:{item:string;quantity:number}[],discount:number|Discount,paid:number,due:string,id:string,count=1,details:SaleDetails={}){
 z.uuid().parse(id);z.iso.date().parse(due);natural.parse(paid)
 if(!basket.length || new Set(basket.map(l=>l.item)).size!==basket.length)throw Error('Revise os itens da venda.')
 await agenda.transaction('rw',[agenda.names,agenda.items,agenda.moves,agenda.sales,agenda.entries,agenda.bills,agenda.bookings,agenda.audit],async()=>{
  const existing=await agenda.sales.get(id)
  const discountSpec:Discount=typeof discount==='number'?{mode:'reais',value:discount,reason:''}:discount
  const requestSignature=JSON.stringify([workspace,basket.map(l=>[l.item,l.quantity]),discountSpec.mode,discountSpec.value,discountSpec.reason,paid,due,count,details.clientId??null,details.method??'',details.notes??''])
  if(existing){
   if(existing.workspace!==workspace || (existing.requestSignature && existing.requestSignature!==requestSignature))throw Error('Identificador já utilizado para outra venda.')
   return
  }
  if(details.clientId!==undefined){
   const client=await agenda.names.get(details.clientId)
   if(!client || client.workspace!==workspace || client.kind!=='client' || client.inactive)throw Error('Cliente indisponível.')
  }
  const date=today(),lines:Line[]=[]
  let subtotal=0,cost=0
  for(const line of basket){
   positive.parse(line.quantity)
   const item=await agenda.items.get(line.item)
   if(!item || item.workspace!==workspace || item.use==='Consumo interno' || line.quantity>item.quantity)throw Error('Estoque insuficiente ou item indisponível.')
   const historical=prorate(item.value,line.quantity,item.quantity)
   lines.push({...line,name:item.name,price:item.price,cost:historical})
   subtotal=natural.parse(subtotal+prorate(item.price,line.quantity,1000));cost+=historical
   await agenda.items.update(item.id,{quantity:item.quantity-line.quantity,value:item.value-historical})
   await agenda.moves.add({id:id+'-'+item.id,workspace,item:item.id,date,quantity:-line.quantity,cost:historical,origin:'Venda'})
  }
  const reduction=discountAmount(subtotal,discountSpec)
  const amount=natural.parse(subtotal-reduction)
  if(paid>amount)throw Error('Recebimento maior que a venda.')
  const sale={clientId:details.clientId,method:details.method?.trim(),notes:details.notes?.trim(),id,workspace,date,due,amount,cost,discount:reduction,discountSpec,requestSignature,lines,parts:installments(amount,due,count)}
  await agenda.sales.add(sale)
  if(paid)await post(workspace,'sale',id,paid,id+'-recebido')
  await audit(workspace,'Venda',id,sale)
 })
}
