import PriImportPanel from './PriImportPanel'
import DrivePanel from './DrivePanel'
import {restore,undoRestore} from './restore'
import {useState} from 'react'
import {archive,inspectArchive,newRecoveryKey} from './archive'
import {identityRepository} from './identity'
export default function BackupPanel(){
 const [key,setKey]=useState(''),[message,notify]=useState('')
 const [selected,select]=useState<File>()
 async function recover(previous:boolean){
  try{
   const identity=await identityRepository.read()
   if(!identity)throw Error('Estabelecimento ausente.')
   if(!window.confirm('Substituir os dados deste estabelecimento? A cópia anterior ficará protegida pela chave informada.'))return
   if(previous)await undoRestore(identity.id,key)
   else {
    if(!selected || selected.size>68*1024*1024)throw Error('Selecione um arquivo válido.')
    await restore(await selected.text(),identity.id,key)
   }
   window.location.reload()
  }catch(error){notify('Restauração interrompida. '+String(error))}
 }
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
 <label>Verificar arquivo de backup<input type="file" accept=".json" onChange={e=>{const file=e.target.files?.[0];select(file);if(file)void work(file)}}/></label>
 <button disabled={!selected} onClick={()=>recover(false)}>Restaurar arquivo selecionado</button><button onClick={()=>recover(true)}>Recuperar cópia anterior</button>
 <p role="status">{message}</p><PriImportPanel recoveryKey={key}/>{import.meta.env.VITE_GOOGLE_DRIVE_CLIENT_ID && <DrivePanel recoveryKey={key}/>}</section>
}
