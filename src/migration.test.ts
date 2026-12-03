import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import {expect,it} from 'vitest'
import {identityRepository} from './identity'
import {agenda} from './database'
it('transfere identidade v1 com o mesmo UUID e mantém alterações posteriores',async()=>{
 const old=new Dexie('gestao-local-web')
 old.version(1).stores({establishments:'id'})
 const row={id:crypto.randomUUID(),name:'Estúdio',theme:'light' as const,contact:'',owner:'',segment:''}
 await old.table('establishments').add(row)
 expect(await identityRepository.read()).toEqual(row)
 await identityRepository.save({...row,name:'Novo nome'})
 expect(await identityRepository.read()).toMatchObject({id:row.id,name:'Novo nome'})
 expect(await agenda.establishments.count()).toBe(1)
 expect(await old.table('establishments').get(row.id)).toEqual(row)
 old.close()
})
