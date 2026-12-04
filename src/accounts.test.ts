import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import {expect,it} from 'vitest'
import {agenda,saveBooking} from './schedule'
import {post,addBill,totals,balance} from './accounts'

it('preserva registros v1 e liquida um atendimento por etapas sem duplicidade',async()=>{
 const old=new Dexie('gestao-local-agenda')
 old.version(1).stores({ bookings:'++id, workspace',names:'++id, workspace, &[workspace+kind+name]' })
 await old.table('names').add({id:12,name:'Ana',kind:'client',workspace:'a'})
 old.close()
 const data={client:'Ana',service:'Consulta',price:15000,start:'2026-12-03T09:00',duration:60}
 await saveBooking('a',data)
 const get=async()=>(await agenda.bookings.toArray())[0]
 expect((await get()).client_id).toBe(12)
 expect((await agenda.names.get(12))?.globalId).toMatch(/^[0-9a-f-]{36}$/)
 const stable=(await get()).globalId
 expect(stable).toMatch(/^[0-9a-f-]{36}$/)
 await expect(saveBooking('a',data)).rejects.toThrow('intervalo')
 await saveBooking('a',{...data,status:'Confirmado'},await get())
 await saveBooking('a',{...data,status:'Confirmado'},await get())
 expect((await get()).globalId).toBe(stable)
 const snapshot=async()=>balance(await get(),await agenda.entries.toArray())
 expect((await snapshot()).forecast).toBe(15000)
 const id=(await get()).id
 await Promise.all([post('a','booking',id,5000,'signal'),post('a','booking',id,5000,'signal')])
 expect(await snapshot()).toMatchObject({received:5000,forecast:10000,due:0})
 await saveBooking('a',{...data,status:'Concluído'},await get())
 expect((await snapshot()).due).toBe(10000)
 await post('a','booking',id,10000,'rest')
 expect(await snapshot()).toMatchObject({received:15000,due:0})
 await expect(post('a','booking',id,1,'extra')).rejects.toThrow()
 await expect(post('b','booking',id,1,'foreign')).rejects.toThrow()
 await saveBooking('a',{...data,status:'Concluído',price:13000},await get())
 expect((await snapshot()).credit).toBe(2000)
 await post('a','booking',id,-2000,'refund')
 expect((await snapshot()).credit).toBe(0)
 await saveBooking('a',{...data,status:'Cancelado'},await get())
 expect((await snapshot()).credit).toBe(13000)
 const bill={id:crypto.randomUUID(),workspace:'a',description:'Reforma',category:'Investimento',amount:40000,due:'2026-12-05'}
 await addBill(bill);await addBill(bill)
 await post('a','expense',bill.id,20000,'partial')
 const summary=totals(await agenda.bookings.toArray(),await agenda.bills.toArray(),await agenda.entries.toArray())
 expect(summary['Saldo disponível']).toBe(-7000)
 expect(summary['A pagar']).toBe(20000)
 expect(await agenda.audit.count()).toBeGreaterThan(6)
})

it('divide centavos sem perda e respeita o fim de fevereiro em recorrências',async()=>{
 const base={workspace:'parcelas',description:'Equipamento',category:'Material',amount:10001,due:'2027-01-31'}
 const id=crypto.randomUUID()
 await Promise.all([addBill({...base,id},3),addBill({...base,id},3)])
 const bills=await agenda.bills.where({workspace:'parcelas'}).toArray()
 expect(bills.map(b=>b.amount)).toEqual([3334,3334,3333])
 expect(bills.map(b=>b.due)).toEqual(['2027-01-31','2027-02-28','2027-03-31'])
 await addBill({...base,id:crypto.randomUUID(),workspace:'recorrente'},2,'repeat')
 expect((await agenda.bills.where({workspace:'recorrente'}).toArray()).map(b=>b.amount)).toEqual([10001,10001])
})
