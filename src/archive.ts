import {z} from 'zod'
import {agenda} from './database'
import {sealBackup,openProtectedBackup} from './protected-backup'
export {newRecoveryKey} from './protected-backup'
export const tables=['names','bookings','entries','bills','audit','items','moves','sales','register'] as const
export async function snapshot(workspace:string){
 return agenda.transaction('r',agenda.tables,async()=>{
  const identity=await agenda.establishments.get(workspace)
  if(!identity)throw Error('Estabelecimento indisponível.')
  const data=Object.fromEntries(await Promise.all(tables.map(async name=>[name,await agenda.table(name).where({workspace}).toArray()])))
  return {version:2,identity,data}
 })
}
export async function archive(workspace:string,key:string){
 return sealBackup(await snapshot(workspace),{version:1,businessId:workspace,revision:0,source:crypto.randomUUID()},key)
}
export async function inspectArchive(contents:string,workspace:string,key:string){
 const {data}=await openProtectedBackup(contents,workspace,key)
 const snapshot=z.object({version:z.union([z.literal(1),z.literal(2)]),identity:z.object({id:z.literal(workspace)}),data:z.record(z.string(),z.array(z.object({workspace:z.literal(workspace)})))}).parse(data)
 return tables.map(name=>{if(name==="register" && snapshot.version===1)return "register (0)";if(!snapshot.data[name])throw Error('Tabela ausente: '+name);return name+' ('+snapshot.data[name].length+')'}).join(', ')
}
