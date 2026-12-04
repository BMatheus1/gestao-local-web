import {recordSchema} from './register'
import {z} from 'zod'
import {agenda} from './database'
import {snapshot,tables} from './archive'
import {openProtectedBackup,sealBackup} from './protected-backup'
import {identitySchema} from './identity'

const n=z.number().int().safe().nonnegative(), num=n.positive(), str=z.string().min(1), date=z.iso.date()
const shapes={
 register:recordSchema.shape,
 names:{id:num,kind:z.enum(['service','client']),name:str},
 bookings:{id:num,client_id:num,service_id:num,start:z.iso.datetime({local:true}),duration:num,price:n,status:str,revision:num},
 entries:{id:str,source:z.enum(['booking','sale','expense','aporte','retirada','prolabore']),origin:z.union([str,num]),amount:z.number().int().safe(),date},
 bills:{id:str,description:str,category:str,amount:num,due:date},
 audit:{id:num,at:str,action:str,origin:str,detail:z.string()},
 items:{id:str,name:str,quantity:n,value:n,price:n,minimum:n,unit:str,use:z.enum(['Consumo interno','Revenda','Uso misto'])},
 moves:{id:str,item:str,date,quantity:z.number().int().safe(),cost:n,origin:str},
 sales:{clientId:num.optional(),method:z.string().optional(),notes:z.string().optional(),cancelled:z.boolean().optional(),allowance:n.optional(),tokens:z.array(str).optional(),adjustments:z.array(z.object({date,revenue:z.number().int().safe().nonpositive(),cost:z.number().int().safe().nonpositive()})).optional(),parts:z.array(z.object({date,amount:n})).optional(),id:str,date,due:date,amount:n,discount:n,cost:n,lines:z.array(z.object({item:str,name:str,quantity:num,cost:n,price:n,returned:n.optional()})).nonempty()}
}
export function validateSnapshot(raw:unknown,workspace:string){
 const source=z.object({version:z.union([z.literal(1),z.literal(2)]),identity:identitySchema.extend({id:z.literal(workspace)}),data:z.record(str,z.array(z.record(str,z.unknown())))}).parse(raw)
 if(source.version===1)source.data.register??=[]
 for(const table of tables){
  const rows=source.data[table]
  if(!rows)throw Error('Tabela ausente: '+table)
  const ids=new Set()
  for(const row of rows){
   z.object({...shapes[table],workspace:z.literal(workspace)}).parse(row)
   if(ids.has(row.id))throw Error('Identificador duplicado.')
   ids.add(row.id)
  }
 }
 const maps=Object.fromEntries(tables.map(t=>[t,new Map(source.data[t].map(r=>[r.id,r]))]))
 const ref=(table:string,id:unknown)=>{const r=maps[table].get(id);if(!r)throw Error('Referência ausente em '+table);return r}
 for(const b of source.data.bookings){
  if(ref('names',b.client_id).kind!=='client'||ref('names',b.service_id).kind!=='service')throw Error('Vínculo de agenda inválido.')
 }
 for(const e of source.data.entries)if(["booking","expense","sale"].includes(String(e.source)))ref(e.source==='booking'?'bookings':e.source==='sale'?'sales':'bills',e.origin)
 for(const m of source.data.moves)ref('items',m.item)
 for(const s of source.data.sales)for(const l of s.lines as {item:string}[])ref('items',l.item)
 for(const r of source.data.names)if(r.pricing){
  const pricing=z.object({recipe:z.array(z.object({item:str,quantity:num})),hour:n,indirect:n,fee:n,margin:n,commission:n}).parse(r.pricing)
  for(const l of pricing.recipe)ref('items',l.item)
 }
 for(const sale of source.data.sales){
  if(sale.clientId!==undefined && ref("names",sale.clientId).kind!=="client")throw Error("Cliente da venda inválido.")
  if(Number(sale.allowance??0)>Number(sale.amount))throw Error('Abatimento inválido.')
  if(sale.parts && (sale.parts as {amount:number}[]).reduce((n,p)=>n+p.amount,0)!==sale.amount)throw Error('Parcelas inconsistentes.')
  for(const l of sale.lines as {returned?:number;quantity:number}[])if((l.returned??0)>l.quantity)throw Error('Devolução inconsistente.')
 }
 for(const bill of source.data.bills)if(bill.supplierId && ref('register',bill.supplierId).kind!=='supplier')throw Error('Fornecedor inválido.')
 return source
}

export async function restore(contents:string,workspace:string,key:string){
 const opened=await openProtectedBackup(contents,workspace,key)
 const target=validateSnapshot(opened.data,workspace)
 const before=await snapshot(workspace)
 const saved=await sealBackup(before,{version:1,businessId:workspace,revision:0,source:crypto.randomUUID()},key)
 await agenda.transaction('rw',agenda.tables,async()=>{
  if(JSON.stringify(await snapshot(workspace))!==JSON.stringify(before))throw Error('Dados alterados em outra janela. Repita a restauração.')
  await agenda.table('recovery').put({workspace,saved})
  for(const table of tables){
   const t=agenda.table(table)
   await t.where({workspace}).delete()
   await t.bulkAdd(target.data[table])
  }
  await agenda.establishments.put(target.identity)
 })
}
export async function undoRestore(workspace:string,key:string){
 const previous=await agenda.table('recovery').get(workspace)
 if(!previous)throw Error('Cópia anterior indisponível.')
 await restore(previous.saved,workspace,key)
}
