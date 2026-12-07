import ActionLink from "./components/ActionLink";
import {stockAdjustment} from './stock-adjust'
import {RegisterPanel} from './RegisterPanel'
import {useRegister} from './use-register'
import {SaleActions} from './SaleActions'
import {convert} from './units'
import {useEffect,useState,type FormEvent} from 'react'
import {liveQuery} from 'dexie'
import {Link} from 'react-router-dom'
import {agenda} from './schedule'
import {identityRepository} from './identity'
import {createItem,purchase,sell,type Item,type Sale,type StockMove} from './inventory'
import {cents,money,quantity,today} from './domain'
import {Payment} from './Management'

export default function Commerce({selling}:{selling:boolean}){
 const [workspace,setWorkspace]=useState('')
 const records=useRegister(workspace)
 const [items,setItems]=useState<Item[]>([]),[sales,setSales]=useState<Sale[]>([]),[moves,setMoves]=useState<StockMove[]>([])
 const [clients,setClients]=useState<import("./schedule").Contact[]>([]),[search,setSearch]=useState("")
 const [message,notify]=useState('')
 const [lines,setLines]=useState([crypto.randomUUID()])
 const [request,setRequest]=useState(()=>crypto.randomUUID())
 useEffect(()=>{
  const sub=liveQuery(async()=>{
   const workspace=(await identityRepository.read())?.id??''
   return {workspace,clients:(await agenda.names.where({workspace}).toArray()).filter(n=>n.kind==="client"),items:await agenda.items.where({workspace}).toArray(),sales:await agenda.sales.where({workspace}).toArray(),moves:await agenda.moves.where({workspace}).toArray()}
  }).subscribe({next:s=>{setWorkspace(s.workspace);setClients(s.clients);setItems(s.items);setSales(s.sales);setMoves(s.moves)},error:()=>notify('Falha ao ler estoque.')})
  return ()=>sub.unsubscribe()
 },[])
 async function submit(event:FormEvent<HTMLFormElement>){
  event.preventDefault()
  const form=event.currentTarget,data=new FormData(form),field=(name:string)=>String(data.get(name)??'')
  try{
   if(form.getAttribute('name')==='item') await createItem(workspace,field('name'),field('unit'),field('use') as Item['use'],cents(field('price')),/^0([,.]0{1,3})?$/.test(field('minimum'))?0:quantity(field('minimum')),request)
   else if(form.getAttribute('name')==='adjust')await stockAdjustment(workspace,field('item'),quantity(field('qty'))*(field('direction')==='out'?-1:1),cents(field('cost')),field('reason'),request)
   else if(form.getAttribute('name')==='purchase')await purchase(workspace,field('item'),convert(quantity(field('quantity')),field('purchaseUnit'),items.find(i=>i.id===field('item'))?.unit??''),cents(field('cost')),cents(field('paid')),field('due'),request,field('supplier')||undefined)
   else await sell(workspace,lines.map(key=>({item:field('item'+key),quantity:quantity(field('quantity'+key))})),{mode:field('discountMode')==='percentual'?'percentual':'reais',value:cents(field('discount')),reason:field('discountReason')},cents(field('paid')),field('due'),request,Number(field('parts')),{clientId:field('client')?Number(field('client')):undefined,method:field('method'),notes:field('notes')})
   form.reset();setLines([crypto.randomUUID()]);setRequest(crypto.randomUUID());notify('Operação registrada.')
  }catch(error){notify(error instanceof Error?error.message:'Falha na operação.')}
 }
 if(!workspace)return <ActionLink to="/configuracoes">Configurar estabelecimento</ActionLink>
 const options=(list:Item[])=>list.map(item=><option key={item.id} value={item.id}>{item.name}</option>)
 return <><h1>{selling?'Vendas':'Estoque'}</h1>
 {!selling && <><section><h2>Novo item</h2><form name="item" onSubmit={submit}><fieldset>
 <label>Nome<input name="name" required/></label><label>Unidade<input name="unit" required defaultValue="un"/></label>
 <label>Finalidade<select name="use"><option>Revenda</option><option>Consumo interno</option><option>Uso misto</option></select></label>
 <label>Preço por unidade<input name="price" defaultValue="0,00" required/></label><label>Estoque mínimo<input name="minimum" defaultValue="0" required/></label>
 <button>Cadastrar item</button></fieldset></form></section>
 <section><h2>Itens em estoque</h2>{items.map(i=><article key={i.id}><strong>{i.name}</strong> · {i.quantity/1000} {i.unit} · {money(i.value)} em estoque {i.quantity<=i.minimum?'· Repor':''}</article>)}</section></>}
 <section><h2>{selling?'Registrar venda':'Registrar compra'}</h2><form name={selling?'sale':'purchase'} onSubmit={submit}><fieldset>
 {selling?<>{lines.map(key=><div key={key}><label>Produto<select name={'item'+key} required>{options(items.filter(i=>i.use!=='Consumo interno'))}</select></label><label>Quantidade<input name={'quantity'+key} required defaultValue="1"/></label></div>)}
 <button type="button" onClick={()=>setLines([...lines,crypto.randomUUID()])}>Adicionar produto</button>
 <label>Cliente da venda<select name="client"><option value="">Sem identificação</option>{clients.filter(c=>!c.inactive).map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label><label>Forma de pagamento<input name="method" maxLength={80}/></label><label>Observações da venda<input name="notes" maxLength={500}/></label><label>Parcelas mensais<input name="parts" type="number" min="1" max="120" defaultValue="1" required/></label><label>Tipo de desconto<select name="discountMode"><option value="reais">Reais</option><option value="percentual">Percentual</option></select></label><label>Motivo do desconto<input name="discountReason" maxLength={240}/></label><label>Desconto<input name="discount" required defaultValue="0"/></label></>:<>
 <label>Produto<select name="item" required>{options(items)}</select></label><label>Quantidade<input name="quantity" required/></label>
 <label>Fornecedor<select name="supplier"><option value="">Sem fornecedor</option>{records.filter(r=>r.kind==="supplier" && r.state==="active").map(r=><option key={r.id} value={r.id}>{r.description}</option>)}</select></label><label>Unidade da compra (vazio usa a do item)<input name="purchaseUnit" placeholder="kg, g, L ou ml"/></label><label>Custo total da compra<input name="cost" required/></label></>}
 <label>{selling?'Recebido agora':'Pago agora'}<input name="paid" required defaultValue="0"/></label>
 <label>Vencimento<input name="due" type="date" required defaultValue={today()}/></label><button>{selling?'Efetivar venda':'Efetivar compra'}</button>
 </fieldset></form></section>
 {selling?<section><h2>Histórico de vendas</h2><label>Pesquisar vendas<input type="search" value={search} onChange={e=>setSearch(e.target.value)}/></label>{sales.filter(s=>[s.date,s.method,s.notes,s.cancelled?"Cancelada":"Ativa",clients.find(c=>c.id===s.clientId)?.name,...s.lines.map(l=>l.name)].join(" ").toLocaleLowerCase().includes(search.toLocaleLowerCase())).map(s=><article key={s.id}><strong>{s.date} · {money(s.amount)}</strong>
 <p>{s.lines.map(l=>l.name+' × '+l.quantity/1000).join(', ')}</p><p>Na venda original · Custo {money(s.cost)} · Lucro bruto {money(s.amount-s.cost)} · Margem {s.amount?((s.amount-s.cost)*100/s.amount).toFixed(1):'0'}%</p>
 <SaleActions sale={s} notify={notify}/><Payment workspace={workspace} origin={s.id} source="sale" notify={notify}/></article>)}</section>:<section><h2>Movimentações</h2>{moves.map(m=><p key={m.id}>{m.date} · {m.origin} · {items.find(i=>i.id===m.item)?.name} · {m.quantity/1000}</p>)}</section>}
 {!selling && <details><summary>Ajustar inventário</summary><form name="adjust" onSubmit={submit}><fieldset><label>Item do ajuste<select name="item" required>{options(items)}</select></label><label>Direção<select name="direction"><option value="out">Saída por perda ou descarte</option><option value="in">Entrada por ajuste</option></select></label><label>Quantidade do ajuste<input name="qty" required/></label><label>Custo total da entrada<input name="cost" defaultValue="0"/></label><label>Motivo do ajuste<input name="reason" required/></label><button>Registrar ajuste</button></fieldset></form></details>}
 {!selling && <RegisterPanel workspace={workspace} records={records} suppliers/>}
 <p role="status">{message}</p></>
}
