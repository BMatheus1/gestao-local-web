import 'fake-indexeddb/auto'
import {it,expect} from 'vitest'
import {agenda} from './schedule'
import {totals} from './accounts'
import {createItem,purchase,sell} from './inventory'
it('mantém custo histórico, caixa e saldo físico em transações concorrentes',async()=>{
 const w='loja',item=crypto.randomUUID(),buy=crypto.randomUUID(),sale=crypto.randomUUID()
 await createItem(w,'Produto','un','Revenda',1000,0,item)
 await purchase(w,item,20000,6000,6000,'2026-12-03',buy)
 await purchase(w,item,20000,6000,6000,'2026-12-03',buy)
 const basket=[{item,quantity:5000}]
 await Promise.all([sell(w,basket,0,5000,'2026-12-03',sale),sell(w,basket,0,5000,'2026-12-03',sale)])
 await expect(sell(w,basket,0,0,'2026-12-03',sale)).rejects.toThrow('outra venda')
 expect(await agenda.items.get(item)).toMatchObject({quantity:15000,value:4500})
 expect(await agenda.sales.get(sale)).toMatchObject({amount:5000,cost:1500})
 expect(totals([],await agenda.bills.toArray(),await agenda.entries.toArray(),await agenda.sales.toArray())['Saldo disponível']).toBe(-1000)
 await expect(sell(w,[{item,quantity:16000}],0,0,'2026-12-03',crypto.randomUUID())).rejects.toThrow()
 await purchase(w,item,1000,900,0,'2026-12-04',crypto.randomUUID())
 expect((await agenda.sales.get(sale))?.cost).toBe(1500)
 const later=crypto.randomUUID()
 await sell(w,[{item,quantity:1000}],{mode:'percentual',value:1000,reason:'Campanha'},200,'2026-12-05',later)
 expect(await agenda.sales.get(later)).toMatchObject({amount:900,cost:338})
 expect(totals([],await agenda.bills.toArray(),await agenda.entries.toArray(),await agenda.sales.toArray())['A receber']).toBe(700)
})
