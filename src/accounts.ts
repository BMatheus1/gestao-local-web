import {saleCharge} from './sale-adjustments'
import { z } from 'zod'
import {agenda} from './database'
import type {Booking} from './schedule'
import { today } from './domain'

export type Entry = {id:string; workspace:string; source:'booking'|'expense'|'sale'|'aporte'|'retirada'|'prolabore'; origin:number|string; amount:number; date:string}
export type Bill = {id:string; workspace:string; description:string; category:string; amount:number; due:string; date?:string; method?:string; notes?:string;supplierId?:string;supplierName?:string;stockPurchase?:boolean}
export type Audit = {id?:number; workspace:string; action:string; origin:string; at:string; detail:string}
export const statuses = ['Agendado','Confirmado','Em atendimento','Concluído','Cancelado','Não compareceu','Arquivado'] as const
export function audit(workspace:string,action:string,origin:string,detail:unknown) {
  return agenda.audit.add({workspace,action,origin,at:new Date().toISOString(),detail:JSON.stringify(detail)})
}
export function balance(row:Booking, entries:Entry[]) {
  const received = entries.filter(e=>e.source==='booking' && e.workspace===row.workspace && e.origin===row.id).reduce((n,e)=>n+e.amount,0)
  const active = ['Confirmado','Em atendimento','Concluído'].includes(row.status)
  const charge = active ? row.price : 0
  const outstanding = Math.max(0,charge-received)
  return {received,forecast:row.status==='Concluído'?0:outstanding,due:row.status==='Concluído'?outstanding:0,
    credit:Math.max(0,received-(['Cancelado','Arquivado','Não compareceu'].includes(row.status)?0:row.price))}
}
export async function post(workspace:string, source:Entry['source'], origin:number|string, amount:number, id:string) {
  if(!['booking','sale','expense'].includes(source))throw Error('Origem de pagamento inválida.')
  z.number().int().safe().refine(n=>n!==0).parse(amount)
  return agenda.transaction('rw',[agenda.entries,agenda.bookings,agenda.bills,agenda.sales,agenda.audit],async()=>{
    const prior=await agenda.entries.get(id)
    if(prior) {
      if(prior.workspace!==workspace || prior.source!==source || prior.origin!==origin || prior.amount!==amount) throw Error('Operação conflitante.')
      return
    }
    const entries=await agenda.entries.where({workspace}).toArray()
    const paid=entries.filter(e=>e.origin===origin && e.source===source).reduce((n,e)=>n+e.amount,0)
    const item=source==='booking'?await agenda.bookings.get(Number(origin)):source==='sale'?await agenda.sales.get(String(origin)):await agenda.bills.get(String(origin))
    if(!item || item.workspace!==workspace) throw Error('Origem inválida.')
    const limit='price' in item ? (['Cancelado','Não compareceu','Arquivado'].includes(item.status)?0:item.price):'lines' in item?saleCharge(item):item.amount
    if(paid+amount<0 || (amount>0 && paid+amount>limit)) throw Error('Valor excede o saldo da operação.')
    await agenda.entries.add({id,workspace,source,origin,amount,date:today()})
    await audit(workspace,amount<0?'Estorno':'Pagamento',String(origin),{id,source,amount})
  })
}
export async function addBill(bill:Bill, count=1, mode:'installments'|'repeat'='installments') {
  z.object({workspace:z.string().min(1),id:z.uuid(),description:z.string().trim().min(1),category:z.string().trim().min(1),amount:z.number().int().positive(),due:z.iso.date()}).parse(bill)
  z.number().int().min(1).max(120).parse(count)
  if(mode==='installments' && bill.amount<count) throw Error('Cada parcela precisa valer pelo menos um centavo.')
  await agenda.transaction('rw',agenda.bills,agenda.audit,async()=>{
    if(await agenda.bills.get(bill.id)) return
    for(let index=0;index<count;index++){
      const [year,month,day]=bill.due.split('-').map(Number)
      const end=new Date(Date.UTC(year,month+index,0))
      end.setUTCDate(Math.min(day,end.getUTCDate()))
      const amount=mode==='repeat'?bill.amount:Math.floor(bill.amount/count)+(index<bill.amount%count?1:0)
      await agenda.bills.add({...bill,id:index===0?bill.id:bill.id+'-'+index,due:end.toISOString().slice(0,10),amount,
        description:count===1?bill.description:bill.description+' ('+(index+1)+'/'+count+')'})
    }
    await audit(bill.workspace,'Despesa',bill.id,bill)
  })
}
export function periodMetrics(rows:Booking[],bills:Bill[],entries:Entry[],from:string,to:string) {
  const included=(date:string)=>date>=from && date<=to
  const movements=entries.filter(e=>included(e.date))
  const earned=rows.filter(r=>r.status==='Concluído' && included(r.start.slice(0,10))).reduce((n,r)=>n+r.price,0)
  const costs=bills.filter(b=>!b.stockPurchase && included(b.date??b.due)).reduce((n,b)=>n+b.amount,0)
  return {'Recebimentos no período':movements.filter(e=>e.source==='sale'||e.source==='booking').reduce((n,e)=>n+e.amount,0),
    'Pagamentos no período':movements.filter(e=>e.source==='expense').reduce((n,e)=>n+e.amount,0),
    'Resultado de serviços após despesas cadastradas':earned-costs}
}
export function totals(rows:Booking[],bills:Bill[],entries:Entry[],sales:import('./inventory').Sale[]=[]) {
  const received=entries.filter(e=>e.source==='sale'||e.source==='booking').reduce((n,e)=>n+e.amount,0)
  const spent=entries.filter(e=>e.source==='expense').reduce((n,e)=>n+e.amount,0)
  const pending=bills.reduce((n,b)=>n+b.amount,0)-spent
  const balances=rows.map(r=>balance(r,entries))
  const balancesSales=sales.map(s=>saleCharge(s)-entries.filter(e=>e.source==='sale' && e.origin===s.id).reduce((n,e)=>n+e.amount,0))
  const saleDue=balancesSales.reduce((n,b)=>n+Math.max(0,b),0)
  const due=saleDue+balances.reduce((n,b)=>n+b.due,0), forecast=balances.reduce((n,b)=>n+b.forecast,0)
  const credits=balancesSales.reduce((n,b)=>n+Math.max(0,-b),0)+balances.reduce((n,b)=>n+b.credit,0)
  const capital=entries.reduce((n,e)=>n+(e.source==='aporte'?e.amount:e.source==='retirada'||e.source==='prolabore'?-e.amount:0),0)
  return {'Saldo disponível':capital+received-spent,'Recebido':received,'Despesas pagas':spent,'A receber':due,'Previsto':forecast,'A pagar':pending,'Créditos de clientes':credits,'Saldo projetado':capital+received-spent+due+forecast-pending-credits,'Faturamento de serviços':rows.filter(r=>r.status==='Concluído').reduce((n,r)=>n+r.price,0)}
}
