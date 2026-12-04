const measures:Record<string,[string,number]>={g:['massa',1],kg:['massa',1000],ml:['volume',1],l:['volume',1000]}
export function convert(value:number,from:string,to:string){
 const a=from.trim().toLowerCase(),b=to.trim().toLowerCase()
 if(!a || a===b)return value
 if(!measures[a]||!measures[b]||measures[a][0]!==measures[b][0])throw Error('Unidades incompatíveis.')
 const result=value*measures[a][1]/measures[b][1]
 if(!Number.isSafeInteger(result)||result<=0)throw Error('Quantidade abaixo da precisão suportada.')
 return result
}
