import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { expect } from "@playwright/test";

const serviceName="Higienização facial de homologação";
const customerName="Íris Barbosa de homologação";
const stockName="Emulsão facial de homologação";
export function seedDirectory(rows,date) {
  const add=(collection,body)=>{const id=randomUUID();rows.push({id,collection,revision:rows.length+1,body});return id;};
  const customer=add("names",{kind:"client",name:customerName,phone:"(11) 2345-6789",birthday:date.slice(-5)});
  const cotton=add("items",{name:"Algodão",unit:"g",use:"Consumo interno",quantity:100000,value:1000});
  const gauze=add("items",{name:"Compressa de gaze",unit:"un",use:"Consumo interno",quantity:100000,value:2500});
  const service=add("names",{kind:"service",name:serviceName,category:"Facial",duration:45,price:8000,
    pricing:{recipe:[{item:gauze,quantity:2000},{item:cotton,quantity:5000}]}});
  add("items",{name:stockName,unit:"ml",use:"Consumo interno",quantity:500000,value:5000});
  add("bookings",{name:serviceName,service,client:customer,date,start:date+"T07:00",status:"Concluído",amount:8000,paid:8000,duration:45,materialCost:250});
}
export async function reviewDirectory(page,base,shots,rows) {
  const service=rows.find(r=>r.body?.name===serviceName && r.collection==="names");
  const customer=rows.find(r=>r.body?.name===customerName && r.collection==="names");
  const capture=async(name)=>{if(shots){await page.evaluate(()=>document.fonts.ready);await page.screenshot({path:join(shots,name+".png"),animations:"disabled"});}};
  const go=async(path)=>{await page.goto(base+path);};
  const directoryRow=page.locator("#cadastro-"+service.id);
  const sheet=()=>page.getByRole("dialog",{name:"Ficha técnica do serviço",exact:true});
  const line=()=>sheet().locator(".recipe-line").filter({hasText:stockName});
  const noOverflow=async()=>expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth && [...document.querySelectorAll("dialog[open]")].every(el=>el.scrollWidth<=el.clientWidth+1))).toBe(true);
  await page.setViewportSize({width:1366,height:768});
  await go("/clientes");
  await expect(page.getByText(customerName,{exact:true}).first()).toBeVisible();
  const birthday=page.getByRole("button",{name:"Aniversariantes do mês",exact:true});
  await capture("clientes-desktop");
  const searchBox=await page.locator(".catalogue-search").boundingBox(), filterBox=await birthday.boundingBox();
  expect(Math.abs(searchBox.y-filterBox.y)).toBeLessThanOrEqual(1);
  expect(Math.abs(searchBox.height-filterBox.height)).toBeLessThanOrEqual(1);
  const protectedClient=rows.find(r=>r.collection==="names" && r.body?.name==="Marina de teste" && rows.some(c=>c.body?.contract && c.body.client===r.id));
  if(protectedClient) {
    await page.locator("#cadastro-"+protectedClient.id).getByRole("button",{name:"Excluir Marina de teste"}).click();
    const blocked=page.getByRole("dialog",{name:"Excluir Marina de teste"});
    await expect(blocked).toContainText("sessões de pacote ou combo por utilizar");
    await expect(blocked.getByRole("button",{name:"Confirmar exclusão"})).toHaveCount(0);
    await blocked.getByRole("button",{name:"Voltar"}).click();
  }
  await birthday.click();
  await expect(birthday).toHaveAttribute("aria-pressed","true");
  await page.getByRole("searchbox",{name:"Buscar clientes"}).fill("iris bar");
  await expect(page.locator(".directory-row")).toHaveCount(1);
  await page.getByRole("searchbox",{name:"Buscar clientes"}).fill("1123456789");
  await expect(page.getByText(customerName,{exact:true}).first()).toBeVisible();
  await page.locator("#cadastro-"+customer.id).getByText("Histórico e contato",{exact:true}).click();
  await expect(page.locator("#cadastro-"+customer.id)).toContainText("Último atendimento");
  await page.locator("#cadastro-"+customer.id).getByText("Histórico e contato",{exact:true}).click();
  await page.getByRole("searchbox",{name:"Buscar clientes"}).fill("");
  await page.setViewportSize({width:390,height:844});await capture("clientes-mobile");
  await page.getByRole("button",{name:"Filtros",exact:true}).click();
  const filterSheet=page.getByRole("dialog",{name:"Filtrar clientes"});
  await expect(filterSheet).toBeVisible();await capture("clientes-filtros-mobile");await filterSheet.getByText("Ver resultados").click();
  await go("/servicos");await page.setViewportSize({width:1366,height:768});
  await directoryRow.getByRole("button",{name:"Ficha técnica",exact:true}).click();
  await expect(sheet()).toBeVisible();
  await sheet().getByText("Adicionar material",{exact:true}).click();
  await sheet().getByRole("button",{name:"Material do estoque",exact:true}).click();
  const picker=page.getByRole("dialog",{name:"Material do estoque",exact:true});
  await picker.getByRole("button",{name:stockName,exact:true}).click();
  await sheet().getByLabel("Quantidade utilizada").fill("0,02");
  await sheet().getByRole("combobox",{name:"Unidade de uso"}).selectOption("l");
  await sheet().getByText("Incluir na ficha").click();
  await expect(line().locator(".recipe-cost")).toHaveText(/2,00/);
  await expect(sheet().locator(".recipe-summary")).toContainText(/77,00/);
  await capture("ficha-tecnica-desktop");
  await sheet().getByText("Salvar ficha técnica").click();
  await expect(sheet()).toHaveCount(0);
  await directoryRow.getByText("Detalhes do serviço").click();
  await expect(async()=>{
    await directoryRow.getByRole("button",{name:"Abrir ficha técnica",exact:true}).click();
    const saved=await sheet().locator(".recipe-line").count();
    if(saved!==3)await sheet().getByRole("button",{name:"Cancelar",exact:true}).click();
    expect(saved).toBe(3);
  }).toPass({timeout:15000});
  for(const [width,height] of [[320,568],[360,800],[430,932],[768,900],[844,390],[390,844]]){
    await page.setViewportSize({width,height});await noOverflow();
  }
  await capture("ficha-tecnica-mobile");
  await sheet().getByRole("button",{name:"Editar material "+stockName}).click();
  await sheet().getByLabel("Quantidade utilizada").fill("30");await sheet().getByText("Atualizar material").click();
  await expect(line().locator(".recipe-cost")).toHaveText(/3,00/);
  await sheet().getByRole("button",{name:"Excluir material "+stockName}).click();
  await expect(line()).toHaveCount(0);
  await expect(sheet().locator(".recipe-line")).toHaveCount(2);
  await sheet().getByRole("button",{name:"Cancelar",exact:true}).click();
  await directoryRow.getByRole("button",{name:"Editar "+serviceName}).click();
  const edit=page.getByRole("dialog",{name:"Editar serviço"});
  await edit.getByRole("button",{name:"Ficha técnica",exact:true}).click();
  await expect(line().locator(".recipe-cost")).toHaveText(/2,00/);
  await sheet().getByRole("button",{name:"Cancelar",exact:true}).click();
  await expect(edit).toBeVisible();
  await go("/clientes");await page.setViewportSize({width:1366,height:768});
  const customerRow=page.locator("#cadastro-"+customer.id);
  await customerRow.getByRole("button",{name:"Excluir "+customerName}).click();
  const confirm=page.getByRole("dialog",{name:"Excluir "+customerName});
  await expect(confirm).toContainText("histórico");await capture("clientes-exclusao");
  await confirm.getByRole("button",{name:"Confirmar exclusão"}).click();
  await expect(customerRow).toHaveCount(0);
  await go("/clientes?cliente="+customer.id);
  const historical=page.getByRole("region",{name:"Histórico de cadastro excluído"});
  await expect(historical).toContainText(customerName);
  await expect(historical.getByText("Atendimentos",{exact:false}).first()).toBeVisible();
}
