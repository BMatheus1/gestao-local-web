import {expect,it} from 'vitest'
import {project} from './planning'
it('sinaliza insuficiência antes de um recebimento posterior',()=>{
 const days=project(10000,'2026-12-01','2026-12-31',1000,[
 {date:'2026-12-05',label:'Compra',amount:-12000,kind:'A pagar'},
 {date:'2026-12-08',label:'Serviço',amount:8000,kind:'Previsto'}])
 expect(days.map(d=>d.level)).toEqual(['Verde','Vermelho','Amarelo'])
 expect(days[1].projected).toBe(-2000)
 expect(days[2].projected).toBe(6000)
 expect(days[2].conservative).toBe(-2000)
})
