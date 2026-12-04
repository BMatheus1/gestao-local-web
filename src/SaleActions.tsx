import {useState,type FormEvent} from 'react'
import {adjustSale,saleCharge} from './sale-adjustments'
import {quantity,cents,money} from './domain'
import type {Sale} from './inventory'
export function SaleActions({sale,notify}:{sale:Sale;notify:(s:string)=>void}){
 const [token,renew]=useState(()=>crypto.randomUUID())
 async function submit(e:FormEvent<HTMLFormElement>){
  e.preventDefault()
  const form=e.currentTarget,d=new FormData(form)
  try{
   await adjustSale(sale.workspace,sale.id,'return',String(d.get('item')),quantity(String(d.get('qty'))),cents(String(d.get('credit'))),token)
   renew(crypto.randomUUID());form.reset();notify('Devolução registrada.')
  }catch(err){notify(String(err))}
 }
 return <details><summary>Ajustes da venda</summary><p>{sale.cancelled?'Cancelada':'Ativa'} · Total exigível {money(saleCharge(sale))}</p>
 {!sale.cancelled && <button onClick={async()=>{if(confirm('Cancelar cobrança e preservar pagamentos e estoque?'))try{await adjustSale(sale.workspace,sale.id,'cancel','',0,0,crypto.randomUUID());notify('Venda cancelada.')}catch(err){notify(String(err))}}}>Cancelar venda</button>}
 <form onSubmit={submit}><label>Produto devolvido<select name="item">{sale.lines.map(l=><option key={l.item} value={l.item}>{l.name} · disponível {(l.quantity-(l.returned??0))/1000}</option>)}</select></label><label>Quantidade devolvida<input name="qty" required/></label><label>Abatimento financeiro em reais<input name="credit" defaultValue="0" required/></label><button>Registrar devolução física</button></form></details>
}
