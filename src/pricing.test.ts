import 'fake-indexeddb/auto'
import {expect,it} from 'vitest'
import {agenda,saveBooking} from './schedule'
import {createItem,purchase} from './inventory'
import {savePricing,consume} from './pricing'
it('precifica materiais proporcionais e registra o consumo físico uma única vez',async()=>{
 const workspace='teste-ficha',item=crypto.randomUUID()
 await createItem(workspace,'Gel','ml','Consumo interno',0,0,item)
 await purchase(workspace,item,100000,5000,0,'2026-12-03',crypto.randomUUID())
 await saveBooking(workspace,{client:'Cliente',service:'Serviço',duration:30,price:5000,start:'2026-12-03T09:00',status:'Concluído'})
 const row=(await agenda.bookings.toArray())[0]
 await agenda.names.update(row.service_id,{duration:30,price:5000})
 const q=await savePricing(workspace,row.service_id,{recipe:[{item,quantity:2000}],hour:4000,indirect:400,fee:500,commission:0,margin:2000},0)
 expect(q).toMatchObject({materials:100,base:2500,suggested:3333,profit:2250})
 await Promise.all([consume(workspace,row.id),consume(workspace,row.id)])
 expect(await agenda.items.get(item)).toMatchObject({quantity:98000,value:4900})
 expect((await agenda.bookings.get(row.id))?.materialCost).toBe(100)
})
