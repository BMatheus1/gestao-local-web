import {useEffect,useState} from 'react'
import {liveQuery} from 'dexie'
import {agenda} from './database'
import type {LocalRecord} from './register'
export function useRegister(workspace:string){
 const [records,setRecords]=useState<LocalRecord[]>([])
 useEffect(()=>{const sub=liveQuery(()=>agenda.table<LocalRecord>('register').where({workspace}).toArray()).subscribe(setRecords);return ()=>sub.unsubscribe()},[workspace])
 return records
}
