import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { expect } from "@playwright/test";
export function commercialFixtures(rows, date, workspace) {
  const add = (collection, id, body) =>
    rows.push({ collection, id, body, revision: rows.length + 1 });
  const service = randomUUID(),
    client = randomUUID(),
    name = "Marina de teste";
  add("identity", workspace, {
    name: "Estúdio de homologação",
    displayName: "Estúdio de homologação",
    theme: "light",
    palette: "golden-white",
  });
  add("names", service, {
    kind: "service",
    name: "Drenagem linfática",
    duration: 50,
    price: 6500,
    cost: 2000,
  });
  add("names", client, {
    kind: "client",
    name,
    phone: "5511999990000",
    birthday: date.slice(-5),
    contactAllowed: true,
  });
  add("register", "features", {
    kind: "features",
    combo: true,
    package: true,
    loyalty: true,
  });
  add("register", "loyalty-rules", {
    kind: "loyaltyRules",
    name: "Cuidado contínuo",
    threshold: 5,
    reward: "Spa labial",
    model: "visits",
  });
  add("register", "lote", { kind: "pointLot", client, points: 2, spent: 0 });
  add("register", "pontos", {
    kind: "pointEvent",
    client,
    points: 2,
    date,
    name: "Visitas concluídas",
  });
  for (const type of ["combo", "package"]) {
    const id = randomUUID(),
      offer = {
        kind: "offer",
        type,
        name:
          type === "combo" ? "Ritual de cuidado" : "Drenagem em quatro sessões",
        lines: [
          {
            item: service,
            name: "Drenagem linfática",
            quantity: type === "combo" ? 2 : 4,
            price: 6500,
          },
        ],
        state: "active",
        amount: type === "combo" ? 11900 : 22000,
      };
    add("register", id, offer);
    if (type === "package") {
      const contract = randomUUID();
      add("sales", contract, {
        offer: id,
        contract: offer,
        client,
        name: offer.name,
        amount: 22000,
        paid: 11000,
        date,
        status: "Ativo",
      });
      add("bookings", randomUUID(), {
        client,
        service,
        contractId: contract,
        name: "Sessão de drenagem",
        amount: 0,
        paid: 0,
        date,
        start: date + "T09:00",
        duration: 50,
        status: "Concluído",
      });
    }
  }
  return client;
}
export async function reviewCommercial(page, base, shots, client) {
  await page.getByLabel("E-mail").fill("b@example.test");
  await page.getByLabel("Senha", { exact: true }).fill("senha-ficticia");
  await page.getByRole("button", { name: "Entrar com senha" }).click();
  const go = async (path) => {
    await page.goto(base + path);
    await expect(page.locator(".app-shell")).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
  };
  const capture = async (name) => {
    if (shots)
      await page.screenshot({
        path: join(shots, name + ".png"),
        animations: "disabled",
      });
  };
  const matrix = [
    [320, 568],
    [360, 800],
    [390, 844],
    [430, 932],
    [768, 900],
    [1024, 768],
    [1366, 768],
    [1440, 900],
    [1920, 1080],
  ];
  await expect(
    page.getByRole("button", { name: "Tudo atualizado" }),
  ).toBeVisible();
  for (const [w, h] of matrix) {
    await page.setViewportSize({ width: w, height: h });
    for (const path of [
      "/",
      "/servicos?oferta=package",
      "/clientes?cliente=" + client,
      "/configuracoes?secao=appearance",
      "/configuracoes?secao=about",
    ]) {
      await go(path);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - innerWidth,
      );
      expect(overflow, path + " a " + w).toBeLessThanOrEqual(1);
    }
  }
  await page.setViewportSize({ width: 1366, height: 768 });
  await go("/");
  await capture("cabecalho");
  await page.getByRole("button", { name: /Notificações ·/ }).click();
  await capture("notificacoes-desktop");
  await page.getByLabel("Fechar notificações").click();
  await go("/configuracoes?secao=appearance");
  await page.getByLabel("Buscar tema").fill("Rose");
  await page
    .getByRole("button", { name: "Rose Elegance", exact: true })
    .click();
  await page.locator(".palette-gallery").scrollIntoViewIfNeeded();
  await capture("previa-tema");
  await page.getByLabel("Buscar tema").fill("");
  await page
    .locator(".palette-gallery")
    .evaluate((e) => e.scrollIntoView({ block: "start" }));
  await capture("galeria");
  await go("/servicos?oferta=combo");
  await capture("combos");
  await go("/servicos?oferta=package");
  await capture("pacotes");
  await page.getByText("Histórico de sessões", { exact: true }).click();
  await page.locator(".offer-card").last().scrollIntoViewIfNeeded();
  await capture("sessoes");
  await go("/clientes?cliente=" + client);
  await page.locator(".customer-profile").scrollIntoViewIfNeeded();
  await capture("ficha");
  await page.locator("details.profile-section").filter({has:page.getByText("Extrato e validade",{exact:true})}).locator(":scope > summary").click();
  await page.getByText("Extrato e validade").click();
  await page.getByText("Extrato e validade").scrollIntoViewIfNeeded();
  await capture("fidelidade");
  await go("/servicos");
  await page.getByText("Calculadora de preços", { exact: true }).click();
  await page.getByLabel("Custo dos materiais").fill("50");
  await expect(page.locator(".estimate>strong")).toContainText("83,33");
  await capture("calculadora-simples");
  await page.getByRole("button", { name: "Avançado", exact: true }).click();
  await page.locator(".estimate").scrollIntoViewIfNeeded();
  await capture("calculadora-avancada");
  await go("/configuracoes?secao=about");
  await page.getByLabel("Pesquisar dúvida").fill("saldo");
  await capture("ajuda");
  await page
    .getByRole("button", { name: "Sobre o aplicativo", exact: true })
    .click();
  await capture("sobre");
  await page.setViewportSize({ width: 390, height: 844 });
  await go("/");
  await page.getByRole("button", { name: /Notificações ·/ }).click();
  await capture("notificacoes-mobile");
  await page.getByLabel("Fechar notificações").click();
  await go("/agenda");
  await expect(page.locator(".ma-heading")).toBeVisible();
  await capture("agenda-mobile");
  await page.setViewportSize({width:1366,height:768});
  await go("/servicos?oferta=package");
  await page.getByRole("button",{name:"Criar pacote",exact:true}).click();
  await page.getByRole("textbox",{name:"Nome",exact:true}).fill("Protocolo de homologação");
  await page.getByLabel("Quantidade de Drenagem linfática").fill("4");
  await page.getByLabel("Desconto",{exact:true}).fill("40");
  await page.getByRole("button",{name:"Salvar pacote"}).click();
  const offer=page.locator(".offer-card").filter({hasText:"Protocolo de homologação"}).first();
  await offer.getByRole("button",{name:"Contratar"}).click();
  await page.getByRole("button",{name:"Cliente do contrato"}).click();
  await page.getByRole("button",{name:"Marina de teste"}).click();
  await page.getByLabel("Sinal recebido").fill("110");await page.getByLabel("Parcelas mensais").fill("2");
  await page.getByRole("button",{name:"Confirmar contratação"}).click();
  const contract=page.locator(".offer-card").filter({hasText:"Protocolo de homologação"}).filter({hasText:"Saldo"});
  await expect(contract).toContainText("110,00");await contract.getByRole("link",{name:"Agendar sessão"}).click();
  const form=page.locator("form").filter({has:page.locator("#cloud-start")});
  await form.getByRole("button",{name:"Serviço",exact:true}).click();await page.getByRole("button",{name:"Drenagem linfática",exact:true}).click();
  await form.getByLabel("Início").fill("2032-12-10T15:00");await form.getByRole("button",{name:"Registrar operação"}).click();
  await expect(form).not.toBeVisible();
  await go("/servicos?oferta=package");await expect(contract).toContainText("1 reservadas");
  await go("/");await page.getByRole("button",{name:/Notificações ·/}).click();await page.getByRole("button",{name:"Marcar todas como lidas"}).click();await expect(page.getByRole("button",{name:"Marcar todas como lidas"})).toHaveCount(0);
  await page.getByLabel("Fechar notificações").click();await page.reload();await expect(page.getByRole("button",{name:"Notificações · 0 não lidas"})).toBeVisible();
  console.log("Homologação visual comercial em nove larguras.");
}
