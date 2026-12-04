import {useState} from 'react'
import {closing,exportRows} from './report'
import {identityRepository} from './identity'
import {useRegister} from './use-register'
type Args=Parameters<typeof closing>
export function ReportPanel({workspace,from,to,rows,bills,sales,entries,items}:{workspace:string;from:string;to:string;rows:Args[2];bills:Args[3];sales:Args[4];entries:Args[5];items:Args[6]}){
 const records=useRegister(workspace),[error,notify]=useState('')
 const report=closing(from,to,rows,bills,sales,entries,items,records)
 async function download(format:'CSV'|'PDF'|'Excel'){
  try{
   const identity=await identityRepository.read();if(!identity)throw Error('Identidade indisponível.')
   const blob=await exportRows(format,identity,from+' a '+to,report),url=URL.createObjectURL(blob),link=document.createElement('a')
   link.href=url;link.download='fechamento-'+from+'-'+to+'.'+({CSV:'csv',PDF:'pdf',Excel:'xlsx'}[format]);link.click();setTimeout(()=>URL.revokeObjectURL(url),1000)
  }catch(err){notify(String(err))}
 }
 return <details><summary>Fechamento e relatórios gerenciais</summary><section><h2>Fechamento de {from} a {to}</h2><dl>{report.map(([key,value])=><div key={key}><dt>{key}</dt><dd>{value}</dd></div>)}</dl>
 {(['CSV','PDF','Excel'] as const).map(f=><button key={f} onClick={()=>download(f)}>Exportar {f}</button>)}<p role="status">{error}</p></section></details>
}
