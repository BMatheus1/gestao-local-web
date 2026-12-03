import {useState} from 'react'
import {archive,inspectArchive,newRecoveryKey} from './archive'
import {identityRepository} from './identity'
export default function BackupPanel(){
 const [key,setKey]=useState(''),[message,notify]=useState('')
 async function work(file?:File){
  try{
   const identity=await identityRepository.read()
   if(!identity)throw Error('Salve a identidade do estabelecimento.')
   if(file){if(file.size>68*1024*1024)throw Error('Arquivo muito grande.');notify('Conteúdo verificado: '+await inspectArchive(await file.text(),identity.id,key));return}
   const contents=await archive(identity.id,key)
   const url=URL.createObjectURL(new Blob([contents],{type:'application/json'}))
   const link=document.createElement('a');link.href=url;link.download='gestao-local-'+new Date().toISOString().slice(0,10)+'.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000)
   notify('Cópia criptografada gerada. Guarde a chave de recuperação separadamente.')
  }catch{notify('Confira o cadastro, o arquivo e a chave de recuperação.')}
 }
 return <section><h2>Backup local</h2><button onClick={()=>setKey(newRecoveryKey())}>Gerar chave de recuperação</button>
 <label>Chave de recuperação<input autoComplete="off" value={key} onChange={e=>setKey(e.target.value)}/></label>
 <button onClick={()=>work()}>Exportar cópia criptografada</button>
 <label>Verificar arquivo de backup<input type="file" accept=".json" onChange={e=>{const file=e.target.files?.[0];if(file)void work(file)}}/></label>
 <p role="status">{message}</p></section>
}
