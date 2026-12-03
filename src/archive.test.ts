import 'fake-indexeddb/auto'
import {expect,it} from 'vitest'
import {identityRepository} from './identity'
import {archive,inspectArchive,newRecoveryKey} from './archive'
it('autentica a cópia completa e rejeita corrupção e estabelecimento diferente',async()=>{
 const w=await identityRepository.save({name:'Empresa',owner:'',segment:'',contact:'',theme:'light'})
 const key=newRecoveryKey(),contents=await archive(w.id,key)
 expect(await inspectArchive(contents,w.id,key)).toContain('bookings (0)')
 await expect(inspectArchive(contents,crypto.randomUUID(),key)).rejects.toThrow()
 const corrupt=JSON.parse(contents)
 corrupt.data=(corrupt.data.startsWith('A')?'B':'A')+corrupt.data.slice(1)
 await expect(inspectArchive(JSON.stringify(corrupt),w.id,key)).rejects.toThrow()
})
