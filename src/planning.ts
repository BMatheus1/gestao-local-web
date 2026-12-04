import {unpaidParts,saleCharge} from './sale-adjustments'
import type {Booking} from './schedule'
import type {Sale} from './inventory'
import {balance,type Bill,type Entry} from './accounts'
export type Flow={date:string;label:string;amount:number;kind:'Previsto'|'A receber'|'A pagar'|'Crédito'|'Simulação'}
export function obligations(rows:Booking[],bills:Bill[],sales:Sale[],entries:Entry[]):Flow[]{
 const flows:Flow[]=[]
 for(const row of rows){
  const b=balance(row,entries),date=row.start.slice(0,10)
  if(b.forecast || b.due)flows.push({date,label:'Atendimento '+row.id,amount:b.forecast+b.due,kind:b.due?'A receber':'Previsto'})
  if(b.credit)flows.push({date,label:'Crédito do atendimento '+row.id,amount:-b.credit,kind:'Crédito'})
 }
 for(const bill of bills){
  const remaining=bill.amount-entries.filter(e=>e.source==='expense' && e.origin===bill.id).reduce((n,e)=>n+e.amount,0)
  if(remaining)flows.push({date:bill.due,label:bill.description,amount:-remaining,kind:'A pagar'})
 }
 for(const sale of sales){
  const paid=entries.filter(e=>e.source==='sale' && e.origin===sale.id).reduce((n,e)=>n+e.amount,0)
  const label=sale.lines.map(l=>l.name).join(', ')
  for(const part of unpaidParts(sale,paid))flows.push({...part,label,kind:'A receber'})
  if(paid>saleCharge(sale))flows.push({date:sale.due,label,amount:saleCharge(sale)-paid,kind:'Crédito'}) }
 return flows.sort((a,b)=>a.date.localeCompare(b.date))
}
export function project(opening:number,start:string,end:string,reserve:number,flows:Flow[]){
 const days=new Map<string,{income:number;expense:number}>()
 days.set(start,{income:0,expense:0})
 for(const flow of flows){
  if(flow.date>end)continue
  const day=flow.date<start?start:flow.date
  const bucket=days.get(day)??{income:0,expense:0}
  if(flow.amount>0)bucket.income+=flow.amount
  else bucket.expense-=flow.amount
  days.set(day,bucket)
 }
 let projected=opening,conservative=opening
 return [...days].sort(([a],[b])=>a.localeCompare(b)).map(([date,b])=>{
  projected+=b.income-b.expense
  conservative-=b.expense
  return {date,...b,projected,conservative,level:projected<0?'Vermelho':conservative<reserve || projected<reserve?'Amarelo':'Verde'}
 })
}
