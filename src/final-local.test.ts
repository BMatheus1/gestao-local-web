import 'fake-indexeddb/auto'
import {it,expect} from 'vitest'
import {agenda} from './database'
import {createItem,purchase,sell} from './inventory'
import {convert} from './units'
import {totals,post} from './accounts'
import {adjustSale,saleCharge,unpaidParts} from './sale-adjustments'
import {saveRecord,ownerEntry,type LocalRecord} from './register'
import {closing,exportRows} from './report'
it('separa devolução física, cancelamento, crédito e reembolso, preservando parcelas históricas',async()=>{
 const w=crypto.randomUUID(),item=crypto.randomUUID(),id=crypto.randomUUID()
 expect(convert(1250,'kg','g')).toBe(1250000)
 expect(()=>convert(1000,'kg','ml')).toThrow()
 await createItem(w,'Kit','un','Revenda',1000,0,item)
 await purchase(w,item,10000,3000,3000,'2026-01-01',crypto.randomUUID())
 await sell(w,[{item,quantity:5000}],0,2000,'2026-01-31',id,3)
 const sale=async()=>(await agenda.sales.get(id))!
 expect((await sale()).parts?.map(p=>p.amount)).toEqual([1667,1667,1666])
 expect(unpaidParts(await sale(),2000)[0]).toEqual({date:'2026-02-28',amount:1334})
 const token=crypto.randomUUID(),ret=()=>adjustSale(w,id,'return',item,2000,2000,token)
 await Promise.all([ret(),ret()])
 expect(await agenda.items.get(item)).toMatchObject({quantity:7000,value:2100})
 expect(saleCharge(await sale())).toBe(3000)
 await adjustSale(w,id,'cancel','',0,0,crypto.randomUUID())
 expect((await agenda.items.get(item))?.quantity).toBe(7000)
 expect(totals([],await agenda.bills.toArray(),await agenda.entries.toArray(),[await sale()])['Créditos de clientes']).toBe(2000)
 await post(w,'sale',id,-2000,crypto.randomUUID())
 await adjustSale(w,id,'return',item,3000,0,crypto.randomUUID())
 expect((await agenda.items.get(item))?.value).toBe(3000)
 await expect(adjustSale(w,id,'return',item,1000,0,crypto.randomUUID())).rejects.toThrow()
})
it('mantém reserva, fornecedor, meta e plano, converte uma única vez e exporta fechamento',async()=>{
 const w=crypto.randomUUID(),id=crypto.randomUUID(),date='2026-12-01'
 const plan:LocalRecord={workspace:w,id,description:'Pintura',category:'Reforma',kind:'plan',date,amount:5000,revision:0,state:'active'}
 await saveRecord(plan)
 const original=await agenda.table('register').get(id)
 await saveRecord(original,true)
 await expect(saveRecord(original,true)).rejects.toThrow()
 expect(await agenda.bills.where({workspace:w}).count()).toBe(1)
 for(const kind of ['supplier','reserve','goal'] as const){
  const r={...plan,kind,id:crypto.randomUUID()};await saveRecord(r);await saveRecord({...r,revision:1,description:'Atualizado'})
 }
 await ownerEntry(w,'aporte',10000,date,crypto.randomUUID())
 await ownerEntry(w,'retirada',500,date,crypto.randomUUID())
 await ownerEntry(w,'prolabore',1000,date,crypto.randomUUID())
 const entries=await agenda.entries.where({workspace:w}).toArray(),bills=await agenda.bills.where({workspace:w}).toArray()
 expect(totals([],bills,entries)['Saldo disponível']).toBe(8500)
 const report=closing(date,'2026-12-31',[],bills,[],entries,[],await agenda.table('register').where({workspace:w}).toArray())
 expect(Object.fromEntries(report)['Resultado gerencial estimado']).toMatch(/-R\$\s60,00/)
 for(const format of ['CSV','PDF','Excel'] as const){
  const bytes=await (await exportRows(format,{name:'Teste'},date,report)).arrayBuffer()
  if(format==='CSV')expect(new TextDecoder().decode(bytes)).toContain('Resultado gerencial estimado')
  else expect(String.fromCharCode(...new Uint8Array(bytes).slice(0,2))).toBe(format==='PDF'?'%P':'PK')
 }
}, 30000)
