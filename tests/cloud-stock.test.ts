import { afterAll, beforeAll, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readdir, readFile } from "node:fs/promises";
import { stockTotal } from "../src/StockForm";

const id = () => crypto.randomUUID();
const db = new PGlite();
const owner=id(), reader=id(), stranger=id(), w=id(), foreign=id();
const day="2024-01-20", payDay="2024-01-23";
type StockCommand = Record<string, unknown>;
function stock(cmd:StockCommand, op=id(), workspace=w) {
  return db.query("select gl_stock($1,$2,$3)",[workspace,op,JSON.stringify(cmd)]);
}
function create(target=id(), fields:StockCommand={}) {
  return {action:"stockCreate",target,name:"Material",category:"Consumo",unit:"un",use:"Consumo interno",quantity:10000,cost:15000,date:day,...fields};
}
async function row(collection:string,id:string) {
  return (await db.query<{revision:number;body:Record<string,unknown>}>("select body,revision from gl_record where workspace=$1 and collection=$2 and id=$3",[w,collection,id])).rows[0];
}
async function related(collection:string,key:string) {
  return (await db.query<{id:string;body:Record<string,unknown>}>("select id,body from gl_record where workspace=$1 and collection=$2 and (body->>'item'=$3 or body->>'origin'=$3)",[w,collection,key])).rows;
}
async function login(user:string) { await db.query("select set_config('request.jwt.claim.sub',$1,false)",[user]); }

beforeAll(async()=>{
  await db.exec("create role anon; create role authenticated; create schema auth; create table auth.users(id uuid primary key); create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;grant usage on schema auth to authenticated;");
  for(const file of (await readdir("supabase/migrations")).filter(n=>n.endsWith(".sql")).sort())await db.exec(await readFile("supabase/migrations/"+file,"utf8"));
  await db.query("insert into auth.users values ($1),($2),($3)",[owner,reader,stranger]);
  await db.query("insert into gl_workspace(id,name) values($1,'A'),($2,'B')",[w,foreign]);
  await db.query("insert into gl_membership values($1,$2,'owner'),($1,$3,'reader'),($4,$5,'owner')",[w,owner,reader,foreign,stranger]);
  await db.exec("set role authenticated");await login(owner);
},90000);
afterAll(()=>db.close());

it("calcula custos em centavos para quantidades fracionárias",()=>{
  expect(stockTotal(10000,1500,"unit")).toBe(15000);
  expect(stockTotal(1250,1234,"unit")).toBe(1543);
  expect(stockTotal(1250,1234,"total")).toBe(1234);
});
it("abre estoque sem despesa, repõe, calcula a baixa pelo custo médio e mantém o histórico",async()=>{
  const product=id(), op=id(), cmd=create(product);
  const first=await stock(cmd,op);
  expect((await stock(cmd,op)).rows).toEqual(first.rows);
  await expect(stock({...cmd,name:"Outra operação"},op)).rejects.toThrow("divergente");
  expect((await row("items",product)).body).toMatchObject({quantity:10000,value:15000,stockManaged:true});
  expect(await related("bills",product)).toHaveLength(0);
  const restock={action:"stockRestock",target:product,expected:(await row("items",product)).revision,quantity:5000,cost:12000,date:day};
  await stock(restock);
  await expect(stock(restock)).rejects.toThrow("mudou");
  expect((await row("items",product)).body).toMatchObject({quantity:15000,value:27000});
  const withdraw={action:"stockWithdraw",target:product,expected:(await row("items",product)).revision,date:day,reason:"Uso no estúdio",quantity:2000};
  await expect(stock({...withdraw,quantity:20000})).rejects.toThrow("quantidade");
  await stock(withdraw);
  expect((await row("items",product)).body).toMatchObject({quantity:13000,value:23400});
  expect((await related("moves",product)).map(r=>r.body)).toEqual(expect.arrayContaining([
    expect.objectContaining({quantity:10000,cost:15000}),expect.objectContaining({quantity:5000,cost:12000}),expect.objectContaining({quantity:-2000,cost:3600,reason:"Uso no estúdio"}),
  ]));
  const expected=(await row("items",product)).revision;
  await expect(stock({...cmd,action:"stockEdit",unit:"ml",expected})).rejects.toThrow("unidade");
  await stock({...cmd,action:"stockEdit",name:"Sérum",expected});
  await stock({action:"stockDelete",target:product,expected:(await row("items",product)).revision});
  expect((await row("items",product)).body).toMatchObject({name:"Sérum",state:"archived",quantity:13000,value:23400});
  expect(await related("moves",product)).toHaveLength(3);
  await expect(stock({...cmd,action:"stockEdit",name:"Fila antiga",expected})).rejects.toThrow("indisponível");
  await expect(stock(restock)).rejects.toThrow("indisponível");
});
it.each([0,4000,15000])("registra a compra com pagamento de %i centavos uma única vez",async paid=>{
  const product=id(), op=id();
  const cmd=create(product,{expense:1,paid,supplier:"Fornecedor de teste",due:"2024-02-15",...(paid?{paymentDate:payDay,method:"Pix"}:{})});
  await stock(cmd,op);await stock(cmd,op);
  const bills=await related("bills",product);
  expect(bills).toHaveLength(1);
  expect(bills[0].body).toMatchObject({amount:15000,paid,date:day,due:"2024-02-15",supplierName:"Fornecedor de teste",stockPurchase:true});
  const payments=await related("entries",bills[0].id);
  expect(payments).toHaveLength(paid?1:0);
  if(paid)expect(payments[0].body).toMatchObject({amount:paid,date:payDay,method:"Pix",source:"bills"});
  expect((await row("items",product)).body).toMatchObject({quantity:10000,value:15000});
  expect(await related("moves",product)).toHaveLength(1);
  const rev=(await row("items",product)).revision;
  await stock({action:"stockRestock",target:product,quantity:5000,cost:7500,expense:1,date:day,paid:0,expected:rev});
  expect(await related("bills",product)).toHaveLength(2);
  const revision=(await row("bills",bills[0].id)).revision;
  await db.query("select gl_purchase_return($1,$2,$3)",[w,id(),JSON.stringify({action:"purchaseReturn",target:bills[0].id,expected:revision,quantity:1000,date:day,reason:"Avaria"})]);
  expect((await row("items",product)).body).toMatchObject({quantity:14000,value:21000});
});
it("rejeita uma compra inválida sem criar cadastro, movimentos ou obrigação",async()=>{
  const product=id();
  await expect(stock(create(product,{expense:1,paid:16000,paymentDate:day,method:"Pix"}))).rejects.toThrow();
  expect(await row("items",product)).toBeUndefined();
  expect(await related("moves",product)).toEqual([]);
  expect(await related("bills",product)).toEqual([]);
  await stock(create(product,{quantity:0,cost:0,use:"Equipamento"}));
  await stock({action:"stockDelete",target:product,expected:(await row("items",product)).revision});
  expect((await row("items",product)).body.state).toBe("archived");
});
it("bloqueia carrinhos antigos e vendas de materiais ou equipamentos sem baixar o estoque",async()=>{
  const target=id();
  await db.query("select gl_offer($1,$2,$3)",[w,id(),JSON.stringify({action:"features",target:"features",expected:0,resale:true})]);
  await stock(create(target,{use:"Equipamento",price:1000}));
  const cart={action:"cart",target:id(),lines:[{item:target,quantity:1000}],paid:0,due:day,date:day,count:1,discount:0};
  const sell={action:"sell",target,quantity:1000,paid:0,date:day};
  for(const cmd of [sell,cart]) await expect(db.query("select gl_finance($1,$2,$3)",[w,id(),JSON.stringify(cmd)])).rejects.toThrow("indisponível");
  expect((await row("items",target)).body).toMatchObject({quantity:10000,value:15000});
  expect(await related("moves",target)).toHaveLength(1);
});
it("mantém a classificação, preço e elegibilidade de mercadorias antigas ao editar o nome",async()=>{
  const target=id();
  await db.query("select gl_finance($1,$2,$3)",[w,id(),JSON.stringify({action:"item",target,name:"Mercadoria anterior",amount:800,date:day})]);
  await stock({...create(target),action:"stockEdit",expected:(await row("items",target)).revision,name:"Mercadoria revisada",use:"",price:800});
  const old=await row("items",target);
  expect(old.body).toMatchObject({price:800,name:"Mercadoria revisada"});
  expect(old.body).not.toHaveProperty("stockManaged");
  expect(old.body).not.toHaveProperty("use");
  await stock({action:"stockRestock",target,expected:old.revision,quantity:2000,cost:700,date:day});
  await db.query("select gl_finance($1,$2,$3)",[w,id(),JSON.stringify({action:"sell",target,quantity:1000,date:day,paid:0})]);
  expect((await row("items",target)).body.quantity).toBe(1000);
});

it("exige a troca na ficha técnica e reverte toda conclusão de pacote com material excluído",async()=>{
  const target=id(),service=id(),booking=id(),contract=id();
  await stock(create(target));
  const recipe={recipe:[{item:target,quantity:1000}]};
  async function fixture(collection:string,key:string,body:Record<string,unknown>){
    await db.exec("reset role");
    try { await db.query("select gl_private.write_record($1,$2,$3,$4)",[w,collection,key,JSON.stringify(body)]); }
    finally { await db.exec("set role authenticated"); }
  }
  await fixture("names",service,{kind:"service",name:"Limpeza",pricing:recipe});
  const deletion={action:"stockDelete",target,expected:(await row("items",target)).revision};
  await expect(stock(deletion)).rejects.toThrow("fichas técnicas ativas");
  await db.query("select gl_finance($1,$2,$3)",[w,id(),JSON.stringify({action:"recipe",target:service,expected:(await row("names",service)).revision,lines:[]})]);
  await stock(deletion);
  // A historical package can reference a snapshot or a recipe restored from a previous release.
  await fixture("names",service,{kind:"service",name:"Limpeza",pricing:recipe});
  await fixture("sales",contract,{contract:{type:"package",together:false,lines:[{item:service,quantity:1}]}});
  await fixture("bookings",booking,{service,contractId:contract,status:"Confirmado",amount:0,paid:0,start:day+"T10:00",duration:30});
  const op=id(),complete={action:"status",target:booking,collection:"bookings",expected:(await row("bookings",booking)).revision,status:"Concluído",date:day};
  await expect(db.query("select gl_finance($1,$2,$3)",[w,op,JSON.stringify(complete)])).rejects.toThrow("Este produto está indisponível para a operação");
  expect((await row("bookings",booking)).body.status).toBe("Confirmado");
  expect((await row("items",target)).body).toMatchObject({state:"archived",quantity:10000,value:15000});
  expect(await related("moves",target)).toHaveLength(1);
});
it("isola o estoque por estabelecimento e bloqueia leitores",async()=>{
  await login(reader);
  try { await expect(stock(create())).rejects.toThrow("Acesso negado"); }
  finally { await login(owner); }
  await expect(stock(create(),id(),foreign)).rejects.toThrow("Acesso negado");
});
