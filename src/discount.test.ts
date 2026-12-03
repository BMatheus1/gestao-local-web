import {it,expect} from 'vitest'
import {discountAmount} from './discount'
it('arredonda percentuais em centavos e impede descontos excessivos',()=>{
 expect(discountAmount(10005,{mode:'percentual',value:1000,reason:''})).toBe(1001)
 expect(()=>discountAmount(500,{mode:'reais',value:501,reason:''})).toThrow()
 expect(()=>discountAmount(500,{mode:'percentual',value:10001,reason:''})).toThrow()
})
