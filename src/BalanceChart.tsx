import type {project} from './planning'
import {money} from './domain'
export function BalanceChart({days}:{days:ReturnType<typeof project>}){
 if(days.length<2)return null
 const values=days.flatMap(d=>[d.projected,d.conservative]),low=Math.min(0,...values),high=Math.max(0,...values)
 const first=Date.parse(days[0].date),span=Date.parse(days.at(-1)!.date)-first
 const x=(date:string)=>8+284*(Date.parse(date)-first)/(span||1)
 const y=(value:number)=>92-84*(value-low)/(high-low||1)
 const points=(field:'projected'|'conservative')=>days.map(d=>x(d.date)+','+y(d[field])).join(' ')
 return <figure><figcaption>Saldo projetado e cenário conservador</figcaption><svg role="img" aria-label={'Projeção até '+days.at(-1)!.date+'; saldo final '+money(days.at(-1)!.projected)} viewBox="0 0 300 100">
 <line x1="8" x2="292" y1={y(0)} y2={y(0)} stroke="currentColor" opacity=".25"/>
 <polyline points={points('projected')} stroke="var(--theme-primary)" fill="none" strokeWidth="3"/>
 <polyline points={points('conservative')} stroke="currentColor" fill="none" strokeDasharray="4 3" strokeWidth="2"/></svg>
 <small>Linha contínua · projetado. Linha tracejada · conservador.</small></figure>
}
