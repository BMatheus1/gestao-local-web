import 'fake-indexeddb/auto'
import {it,expect} from 'vitest'
import {agenda} from './database'
import {identityRepository} from './identity'
import {archive,newRecoveryKey,snapshot} from './archive'
import {restore,undoRestore} from './restore'
import {purchase,createItem,sell} from './inventory'
it('restaura os dados financeiros completos, desfaz e reverte falha após a exclusão',async()=>{
 const w=(await identityRepository.save({name:'Teste',owner:'',segment:'',contact:'',theme:'light'})).id
 const key=newRecoveryKey(),item=crypto.randomUUID()
 await createItem(w,'Produto','un','Revenda',1000,0,item)
 await purchase(w,item,20000,6000,6000,'2026-12-03',crypto.randomUUID())
 const original=await snapshot(w),file=await archive(w,key)
 await sell(w,[{item,quantity:5000}],0,5000,'2026-12-04',crypto.randomUUID())
 const latest=await snapshot(w)
 await expect(restore(file,w,newRecoveryKey())).rejects.toThrow()
 const interrupt=()=>{throw Error('Interrupção de gravação')}
 agenda.items.hook('creating',interrupt)
 await expect(restore(file,w,key)).rejects.toThrow()
 agenda.items.hook('creating').unsubscribe(interrupt)
 expect(await snapshot(w)).toEqual(latest)
 await restore(file,w,key)
 expect(await snapshot(w)).toEqual(original)
 await undoRestore(w,key)
 expect(await snapshot(w)).toEqual(latest)
})
