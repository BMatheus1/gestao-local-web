import type {Booking} from './schedule'
import type {Bill,Entry} from './accounts'
import type {Item,Sale} from './inventory'

import {obligations} from './planning'
import type {LocalRecord} from './register'
import {money,today} from './domain'
export type ReportRow=[string,string]
export function closing(from:string,to:string,rows:Booking[],bills:Bill[],sales:Sale[],entries:Entry[],items:Item[],records:LocalRecord[]):ReportRow[]{
 const within=(d:string)=>d.slice(0,10)>=from && d.slice(0,10)<=to
 const service=rows.filter(r=>r.status==='Concluído'&&within(r.start))
 const products=sales.filter(s=>within(s.date))
 const earned=service.reduce((n,r)=>n+r.price,0)
 const adjustments=sales.flatMap(s=>s.adjustments??[]).filter(a=>within(a.date))
 const sold=products.reduce((n,s)=>n+s.amount,0)+adjustments.reduce((n,a)=>n+a.revenue,0)
 const cost=products.reduce((n,s)=>n+s.cost,0)+adjustments.reduce((n,a)=>n+a.cost,0)+service.reduce((n,r)=>n+(r.materialCost??0),0)
 const expense=bills.filter(b=>!b.stockPurchase&&within(b.date??b.due)).reduce((n,b)=>n+b.amount,0)
 const movement=(...types:Entry['source'][])=>entries.filter(e=>within(e.date)&&types.includes(e.source)).reduce((n,e)=>n+e.amount,0)
 const gross=earned+sold-cost,owner=movement('prolabore')
 const flows=obligations(rows,bills,sales,entries)
 const due=(kind:string,late=false)=>flows.filter(f=>f.kind===kind&&(!late||f.date<today())).reduce((n,f)=>n+Math.abs(f.amount),0)
 const goal=records.filter(r=>r.kind==='goal'&&r.state==='active'&&within(r.date)).reduce((n,r)=>n+r.amount,0)
 return [['Receitas de serviços',money(earned)],['Receitas de vendas',money(sold)],['Custo histórico dos produtos e materiais consumidos',money(cost)],['Lucro bruto estimado',money(gross)],['Margem bruta estimada',earned+sold?(100*gross/(earned+sold)).toFixed(2)+'%':'—'],['Despesas por competência',money(expense)],['Pró-labore',money(owner)],['Resultado gerencial estimado',money(gross-expense-owner)],['Recebimentos',money(movement('sale','booking'))],['Pagamentos',money(movement('expense'))],['Aportes',money(movement('aporte'))],['Retiradas pessoais',money(movement('retirada'))],['Movimentação líquida do período',money(movement('sale','booking','aporte')-movement('expense','retirada','prolabore'))],['Meta de faturamento no período',money(goal)],['Progresso da meta',goal?((earned+sold)*100/goal).toFixed(1)+'%':'—'],['A receber em aberto hoje',money(due('A receber'))],['A pagar em aberto hoje',money(due('A pagar'))],['Recebimentos vencidos hoje',money(due('A receber',true))],['Pagamentos vencidos hoje',money(due('A pagar',true))],['Valor do estoque hoje',money(items.reduce((n,i)=>n+i.value,0))]]
}
export async function exportRows(format:'CSV'|'PDF'|'Excel',identity:{name:string;accent?:string;logo?:string},period:string,rows:ReportRow[]){
 const title=identity.name+' · Fechamento gerencial',table=[['Indicador','Valor'],...rows]
 if(format==='PDF'){
  const {jsPDF}=await import('jspdf');const pdf=new jsPDF()
  pdf.setTextColor(identity.accent??'#173c36');pdf.setFontSize(13);pdf.text(title,12,18,{maxWidth:150});if(identity.logo)pdf.addImage(identity.logo,165,7,27,18);pdf.setFontSize(9);pdf.text(period,12,36)
  table.forEach(([k,v],i)=>{pdf.text(k,12,48+i*9);pdf.text(v,196,48+i*9,{align:'right'})})
  return pdf.output('blob')
 }
 if(format==='Excel'){
  const {default:Excel}=await import('exceljs');const book=new Excel.Workbook();book.creator=identity.name
  const sheet=book.addWorksheet('Fechamento');sheet.addRows([[title],[period],...table]);sheet.getColumn(1).width=54;sheet.getColumn(2).width=24
  if(identity.logo){
   const extension=identity.logo.startsWith('data:image/jpeg')?'jpeg':identity.logo.startsWith('data:image/png')?'png':undefined
   if(extension){const image=book.addImage({base64:identity.logo,extension});sheet.addImage(image,{tl:{col:3,row:0},ext:{width:90,height:60}})}
  }
  sheet.getRow(1).font={bold:true,color:{argb:'FF'+(identity.accent??'#173c36').slice(1)}}
  return new Blob([new Uint8Array(await book.xlsx.writeBuffer())],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'})
 }
 const quote=(s:string)=>'"'+(/^[=+@\t\r]/.test(s)?"'":'')+s.replaceAll('"','""')+'"'
 return new Blob(['\uFEFF'+[[title],[period],...table].map(r=>r.map(quote).join(';')).join('\r\n')],{type:'text/csv;charset=utf-8'})
}
