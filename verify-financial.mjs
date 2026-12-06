import { expect } from "@playwright/test";
import { join } from "node:path";

export async function reviewFinance(page,base,shots,id) {
  await page.getByLabel("E-mail").fill("b@example.test");
  await page.getByLabel("Senha",{exact:true}).fill("senha-ficticia");
  await page.getByRole("button",{name:"Entrar com senha"}).click();
  await expect(page.locator(".app-shell")).toBeVisible();
  await page.goto(base+"/agenda?atendimento="+id);
  const booking=page.getByRole("dialog",{name:"Detalhes do atendimento"});
  await booking.locator("summary").filter({hasText:"Registrar pagamento"}).click();
  const payment=booking.locator("form").filter({has:page.locator("[name=paymentDate]")});
  await payment.getByLabel("Valor",{exact:true}).fill("150");
  await payment.getByLabel("Data do pagamento").fill("2020-12-02");
  await payment.getByLabel("Forma de pagamento").fill("Pix");
  await page.context().setOffline(true);
  await payment.getByRole("button",{name:"Salvar movimentação"}).click();
  await expect(booking.getByRole("status").last()).toContainText("fila");
  await page.context().setOffline(false);
  await page.evaluate(()=>window.dispatchEvent(new Event("online")));
  await expect(booking).toContainText("Quitado",{timeout:30000});
  await page.goto(base+"/financeiro?visao=contas");
  const history=page.locator("details").filter({has:page.locator(":scope > summary",{hasText:"Histórico de caixa"})});
  await history.locator(":scope > summary").click();
  const row=history.locator(".cash-history-row").filter({hasText:"Hidratação de teste"});
  await expect(row).toContainText("02/12/2020");
  await row.getByRole("button",{name:"Editar movimentação"}).click();
  const panel=page.getByRole("dialog",{name:"Editar movimentação"});
  for(const [width,height] of [[1366,768],[390,844],[320,568]]) {
    await page.setViewportSize({width,height});
    await expect(panel).toBeVisible();
    expect(await panel.evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(1);
    if(shots)await page.screenshot({path:join(shots,"correcao-"+width+".png"),animations:"disabled"});
  }
  await panel.getByLabel("Data financeira").fill("2020-11-30");
  await panel.getByLabel("Novo valor").fill("120");
  await panel.getByRole("button",{name:"Salvar correção"}).click();
  await expect(row).toContainText("30/11/2020");
  await expect(row).toContainText("120,00");
  await row.getByRole("button",{name:"Excluir registro incorreto"}).click();
  await page.getByRole("button",{name:"Confirmar exclusão"}).click();
  await expect(row).toHaveCount(0);
  await page.reload();
  await history.locator(":scope > summary").click();
  await expect(row).toHaveCount(0);
  await history.locator("summary",{hasText:"Histórico de correções"}).click();
  await expect(history).toContainText("Excluído");
  console.log("Pagamento offline, correção entre meses, exclusão, auditoria e três larguras aprovados.");
}
