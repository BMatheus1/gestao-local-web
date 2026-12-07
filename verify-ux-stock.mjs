import { expect } from "@playwright/test";
import { join } from "node:path";

export async function reviewStock(page, base, shots) {
  const name="Sérum para cuidados faciais", bought="Máscara facial adquirida";
  const open=()=>page.locator(".work-panel[open]").last();
  const row=n=>page.locator("article.inventory-card").filter({has:page.getByRole("heading",{name:n,exact:true})});
  const capture=async label=>{
    if(shots)await page.screenshot({path:join(shots,label+".png"),animations:"disabled"});
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
  };
  const addName=async n=>{
    await page.getByRole("button",{name:"Novo produto ou material"}).click();
    await open().getByLabel("Nome do produto ou material").fill(n);
    await open().getByLabel("Categoria",{exact:true}).fill("Cuidados faciais");
    await open().getByLabel("Quantidade disponível").fill("10");
    await open().getByLabel("Custo unitário").fill("15,00");
    await expect(open().locator("output")).toContainText("150,00");
  };
  await page.setViewportSize({width:1366,height:768});
  await page.goto(base+"/estoque");
  await addName(name);
  await expect(open().getByLabel("Data da compra")).toHaveCount(0);
  await capture("estoque-cadastro-1366");
  await open().getByRole("button",{name:"Salvar produto"}).click();
  await expect(row(name)).toContainText("150,00",{timeout:15000});
  await addName(bought);
  await open().getByLabel("Registrar também como despesa").check();
  await open().getByLabel("Situação do pagamento").selectOption("paid");
  await open().getByLabel("Forma de pagamento").selectOption("Pix");
  await expect(open().getByLabel("Valor pago")).toHaveValue("150,00");
  await open().getByLabel("Data da compra").scrollIntoViewIfNeeded();
  await capture("estoque-compra-1366");
  await open().getByRole("button",{name:"Salvar produto"}).click();
  await expect(row(bought)).toBeVisible({timeout:15000});
  await page.goto(base+"/financeiro?visao=pagar");
  await expect(page.locator(".ledger-row").filter({hasText:bought})).toBeVisible({timeout:15000});
  await page.goto(base+"/estoque");
  await page.setViewportSize({width:390,height:844});
  await row(name).getByRole("button",{name:"Repor estoque"}).click();
  await open().getByLabel("Quantidade de entrada").fill("5");
  await open().getByLabel("Custo unitário").fill("18,00");
  await capture("estoque-reposicao-390");
  await open().getByRole("button",{name:"Confirmar reposição"}).click();
  await expect(row(name)).toContainText("240,00",{timeout:15000});
  await expect(row(name)).toContainText("16,00");
  await row(name).getByRole("button",{name:"Ações de "+name}).click();
  await open().getByRole("button",{name:"Registrar saída"}).click();
  await open().getByLabel("Quantidade de saída").fill("2");
  await open().getByLabel("Motivo da saída").fill("Uso no estúdio");
  await open().getByRole("button",{name:"Confirmar saída"}).click();
  await expect(row(name)).toContainText("208,00",{timeout:15000});
  for(const [width,height] of [[320,568],[360,800],[390,844],[430,932],[768,900],[1024,768],[1366,768],[1440,900],[1920,1080]]){
    await page.setViewportSize({width,height});
    await page.evaluate(()=>scrollTo(0,0));
    const clipped=await row(name).locator("button, dt, dd").evaluateAll(elements=>elements.filter(el=>el.scrollWidth>el.clientWidth+1).map(el=>el.textContent));
    expect(clipped).toEqual([]);
    await capture("estoque-"+width);
  }
  await page.setViewportSize({width:390,height:844});
  await row(name).getByRole("button",{name:"Ações de "+name}).click();
  await open().getByRole("button",{name:"Consultar histórico"}).click();
  await expect(open()).toContainText("Estoque inicial");
  await expect(open()).toContainText("Entrada sem despesa");
  await expect(open()).toContainText("Uso no estúdio");
  await capture("estoque-historico-390");
  await open().getByRole("button",{name:"Fechar formulário"}).click();
  await row(name).getByRole("button",{name:"Ações de "+name}).click();
  await open().getByRole("button",{name:"Excluir cadastro"}).click();
  await expect(open()).toContainText("208,00");
  await open().getByRole("button",{name:"Confirmar exclusão"}).click();
  await expect(row(name)).toHaveCount(0,{timeout:15000});
  await page.locator("summary").filter({hasText:"Histórico de movimentações"}).click();
  await expect(page.locator(".stock-move-list")).toContainText(name);
  console.log("Estoque: entrada sem despesa, compra paga, reposição, custo médio, saída, histórico e exclusão validados.");
}
