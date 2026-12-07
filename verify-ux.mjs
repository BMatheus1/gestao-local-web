import { expect } from "@playwright/test";
import { join } from "node:path";

export async function reviewUx(page, base, shots, rows, scope) {
  await page.getByLabel("E-mail").fill("b@example.test");
  await page.getByLabel("Senha", {exact:true}).fill("senha-ficticia");
  await page.getByRole("button",{name:"Entrar com senha"}).click();
  await expect(page.getByRole("button",{name:"Tudo atualizado"})).toBeVisible();
  const go = async path => {
    await page.goto(base + path);
    await expect(page.locator(".app-shell")).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
  };
  const capture = async name => {
    if (shots) await page.screenshot({path:join(shots,name+".png"),animations:"disabled"});
  };
  if (scope === "interactions") return (await import("./verify-interactions.mjs")).reviewInteractions(page, go, capture);
  if (scope === "base") {
    for (const [width,height] of [[1366,768],[390,844]]) {
      await page.setViewportSize({width,height});
      for (const [label,path] of [["clientes","/clientes"],["estoque","/estoque"],["servicos","/servicos"],["agenda","/agenda"],["preferencias","/configuracoes?secao=features"]]) {
        await go(path);
        if(label==="agenda" && width>768) await page.getByRole("button",{name:/^(Semana|Semanal)$/}).first().click();
        await capture(label+"-"+width);
      }
    }
    return;
  }
  if(["global","all"].includes(scope)) {
    await go("/configuracoes?secao=features");
    const resale = page.getByRole("checkbox",{name:/Revenda de produtos/});
    await expect(resale).toBeChecked();
    const navigation = page.getByRole("navigation",{name:"Navegação principal"});
    const saleLink = navigation.getByRole("link",{name:"Vendas de produtos"});
    await expect(saleLink).toBeVisible();
    const save = () => page.getByRole("button",{name:"Salvar funcionalidades"}).click();
    await page.context().setOffline(true);
    await resale.uncheck();
    await save();
    await expect(saleLink).toHaveCount(0);
    await expect(resale).toBeDisabled();
    await page.context().setOffline(false);
    await expect(resale).toBeEnabled({timeout:15000});
    await go("/vendas?novo=1");
    await expect(page.getByRole("heading",{name:"Revenda de produtos desativada"})).toBeVisible();
    await expect(page.locator("dialog[open]")).toHaveCount(0);
    await go("/");
    await expect(page.getByRole("heading",{name:"Vendas recentes"})).toHaveCount(0);
    await page.setViewportSize({width:390,height:844});
    await page.getByRole("button",{name:"Mais",exact:true}).click();
    await expect(page.locator("dialog[open]")).toBeVisible();
    await expect(page.locator("dialog[open]").getByRole("link",{name:"Vendas de produtos"})).toHaveCount(0);
    await capture("menu-mobile-sem-revenda");
    await go("/servicos?oferta=package");
    await expect(page.getByRole("button",{name:"Contratar",exact:true}).first()).toBeVisible();
    await go("/financeiro?visao=contas");
    await expect(page.getByRole("heading",{name:"Financeiro",exact:true})).toBeVisible();
    await go("/configuracoes?secao=features");
    await resale.check();
    await save();
    await page.setViewportSize({width:1366,height:768});
    await expect(saleLink).toBeVisible();
    await capture("preferencias-1366");
    await go("/vendas?novo=1");
    await expect(page.getByRole("dialog",{name:"Nova venda"})).toBeVisible();
    await go("/configuracoes?secao=appearance");
    await page.getByLabel("Tema", {exact:true}).selectOption("dark");
    await page.getByRole("button",{name:"Salvar identidade"}).click();
    await expect(page.locator(".app-shell")).toHaveAttribute("data-theme","dark");
    await go("/clientes");
    await expect(page.locator(".app-shell")).toHaveAttribute("data-theme","dark");
    await page.setViewportSize({width:1280,height:600});
    await page.evaluate(()=>{document.documentElement.style.zoom="1.25";});
    const over = await page.evaluate(()=>document.documentElement.scrollWidth > innerWidth+1);
    expect(over,"Clientes em tema escuro, zoom 125% e janela baixa").toBe(false);
    await capture("clientes-escuro-zoom");
    await page.evaluate(()=>{document.documentElement.style.zoom="";});
    await go("/configuracoes?secao=appearance");
    await page.getByLabel("Tema",{exact:true}).selectOption("light");
    await page.getByRole("button",{name:"Salvar identidade"}).click();
    await expect(page.locator(".app-shell")).toHaveAttribute("data-theme","light");
    console.log("Revenda desligada e ligada, rotas, pacotes e menus verificados.");
  }
  if(["week","all"].includes(scope)) await (await import("./verify-ux-agenda.mjs")).reviewWeek(page,base,shots,rows);
  if(["stock","all"].includes(scope)) await (await import("./verify-ux-stock.mjs")).reviewStock(page,base,shots,rows);
  if(["directory","all"].includes(scope)) await (await import("./verify-ux-directory.mjs")).reviewDirectory(page,base,shots,rows);
}
