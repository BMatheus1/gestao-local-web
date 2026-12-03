import {z} from 'zod'
export const discountSchema=z.object({mode:z.enum(['reais','percentual']),value:z.number().int().nonnegative().safe(),reason:z.string().trim().max(240)})
export type Discount=z.infer<typeof discountSchema>
export function discountAmount(original:number,discount?:Discount){
 if(!discount)return 0
 const d=discountSchema.parse(discount)
 if(d.mode==='percentual' && d.value>10000)throw Error('Percentual acima de 100%.')
 const amount=d.mode==='reais'?d.value:Number((BigInt(original)*BigInt(d.value)+5000n)/10000n)
 if(amount>original)throw Error('Desconto maior que o valor original.')
 return amount
}
