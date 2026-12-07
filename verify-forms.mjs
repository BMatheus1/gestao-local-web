import { expect } from "@playwright/test";
import { join } from "node:path";
import { writeFile } from "node:fs/promises";

const sizes = [
  [320, 568],
  [360, 800],
  [390, 844],
  [430, 932],
  [768, 900],
  [844, 390],
  [1024, 600],
  [1024, 768],
  [1280, 720],
  [1366, 768],
  [1440, 900],
  [1920, 1080],
];
function inspect(root) {
  const failures = [];
  const visible = (el) =>
    el.getClientRects().length &&
    el.getBoundingClientRect().width > 0 &&
    getComputedStyle(el).visibility !== "hidden";
  if (root.tagName === "DIALOG") {
    const b = root.getBoundingClientRect();
    if (b.height > innerHeight + 1 || b.width > innerWidth + 1)
      failures.push("Diálogo fora da tela");
  }
  for (const el of root.querySelectorAll(
    "input:not([type=hidden]),textarea,select,button",
  )) {
    if (!visible(el)) continue;
    const parent = el.closest("label") ?? el.parentElement;
    const a = el.getBoundingClientRect(),
      b = parent.getBoundingClientRect();
    if (a.left < b.left - 2 || a.right > b.right + 2)
      failures.push("Limites: " + (el.name || el.textContent || el.type));
    if (
      el.tagName === "BUTTON" &&
      (el.scrollWidth > el.clientWidth + 2 ||
        el.scrollHeight > el.clientHeight + 2)
    )
      failures.push("Conteúdo cortado: " + el.textContent);
    if (
      el.tagName === "TEXTAREA" &&
      ["both", "horizontal"].includes(getComputedStyle(el).resize)
    )
      failures.push("Textarea redimensionável horizontalmente");
    if (
      ["radio", "checkbox"].includes(el.type) &&
      (a.width > 45 || a.height > 32)
    )
      failures.push("Controle de seleção desproporcional");
  }
  for (const group of root.querySelectorAll(
    ".field-grid,.form-actions,.dialog-actions",
  )) {
    const nodes = [...group.children]
      .filter(visible)
      .map((n) =>
        group.matches(".field-grid")
          ? n.querySelector("input:not([type=hidden]),select,.picker-trigger")
          : n,
      )
      .filter(Boolean);
    for (let i = 1; i < nodes.length; i++) {
      const a = nodes[i - 1].getBoundingClientRect(),
        b = nodes[i].getBoundingClientRect();
      if (Math.min(a.bottom, b.bottom) > Math.max(a.top, b.top) + 2) {
        if (Math.min(a.right, b.right) > Math.max(a.left, b.left) + 2)
          failures.push("Controles sobrepostos");
        if (group.matches(".field-grid") && Math.abs(a.bottom - b.bottom) > 3)
          failures.push("Campos vizinhos desalinhados");
      }
    }
  }
  return [...new Set(failures)];
}

export async function reviewForms(page, base, shots, rows) {
  const results = [],
    issues = [];
  const go = async (path) => {
    await page.setViewportSize({ width: 1366, height: 768 });
    await page.goto(base + path);
  };
  const dialog = () => page.locator("dialog[open]").last();
  async function capture(name, area) {
    await expect(area).toBeVisible();
    for (const [width, height] of sizes) {
      await page.setViewportSize({ width, height });
      await page.evaluate(
        () =>
          new Promise((r) =>
            requestAnimationFrame(() => requestAnimationFrame(r)),
          ),
      );
      await expect(area).toBeVisible();
      const problems = await area.evaluate(inspect);
      if (await area.evaluate((el) => el.tagName === "DIALOG")) {
        const action = area.locator("button:visible:enabled").last();
        if (await action.count()) {
          await action.scrollIntoViewIfNeeded();
          const accessible = await action.evaluate((el) => {
            const b = el.getBoundingClientRect();
            const hit = document.elementFromPoint(
              b.x + b.width / 2,
              b.y + b.height / 2,
            );
            return el === hit || el.contains(hit);
          });
          if (!accessible) problems.push("Ação final encoberta");
        }
      }
      for (const problem of problems)
        issues.push(name + " " + width + " · " + problem);
      if (shots) {
        await area.evaluate((el) => {
          if (el.tagName === "DIALOG") el.scrollTop = 0;
          else el.scrollIntoView({ block: "start" });
        });
        const file = name + "-" + width + (height === 600 ? "-600" : "") + ".png";
        await page.screenshot({
          path: join(shots, file),
          animations: "disabled",
        });
        results.push({ name, width, file });
      }
    }
    console.log("Formulário verificado:", name);
  }
  await capture("login", page.locator(".auth-card"));
  await page.route("**/auth/v1/recover**", (route) =>
    route.fulfill({ json: {} }),
  );
  await page.getByLabel("E-mail").fill("b@example.test");
  await page.getByRole("button", { name: "Recuperar senha" }).click();
  await expect(
    page.getByText("Confira o e-mail de recuperação."),
  ).toBeVisible();
  await capture("solicitar-recuperacao", page.locator(".auth-card"));
  await go("/");
  await page.getByLabel("E-mail").fill("b@example.test");
  await page.getByLabel("Senha", { exact: true }).fill("senha-ficticia");
  await page.getByRole("button", { name: "Entrar com senha" }).click();
  await expect(page.locator(".app-shell")).toBeVisible();
  // Only the isolated authentication adapter issues these fixture credentials.
  const session = await page.evaluate(() =>
    JSON.parse(localStorage.getItem("gestao-local-glteste.supabase.co")),
  );
  await page.route("**/auth/v1/user", (route) =>
    route.fulfill({ json: session.user }),
  );
  const hash = new URLSearchParams({
    type: "recovery",
    access_token: session.access_token,
    refresh_token: session.refresh_token,
    expires_in: "3600",
    token_type: "bearer",
  });
  await page.goto("about:blank");
  await go("/#" + hash);
  await expect(
    page.getByRole("heading", { name: "Alterar senha" }),
  ).toBeVisible();
  await capture("recuperacao", page.locator(".auth-card"));
  await go("/");
  const form = async (name, path, prepare) => {
    await go(path);
    if (prepare) await prepare();
    await capture(name, dialog());
  };
  await form("novo-atendimento", "/agenda?novo=1");
  await form("cliente", "/clientes?novo=1");
  await form("servico", "/servicos?novo=1");
  await form("despesa", "/financeiro?novo=1");
  await form("compra", "/estoque?novo=1", () =>
    page.getByLabel("Registrar também como despesa").check(),
  );
  await form("venda", "/vendas?novo=1");
  for (const [type, label] of [
    ["package", "pacote"],
    ["combo", "combo"],
  ]) {
    await go("/servicos?oferta=" + type);
    await page
      .getByRole("button", { name: "Criar " + label, exact: true })
      .click();
    await capture(
      label,
      page
        .locator("form")
        .filter({ has: page.getByRole("button", { name: "Salvar " + label }) }),
    );
  }
  const bill = rows.find((r) => r.collection === "bills"),
    sale = rows.find((r) => r.collection === "sales");
  for (const [name, row] of [
    ["conta-a-pagar", bill],
    ["conta-a-receber", sale],
  ]) {
    await go(
      "/financeiro?visao=contas&registro=" + row.collection + ":" + row.id,
    );
    await capture(name, dialog());
  }
  await go("/vendas?registro=sales:" + sale.id);
  await capture(
    "devolucao",
    dialog()
      .locator("form")
      .filter({
        has: page.getByRole("button", { name: "Registrar devolução física" }),
      }),
  );
  const booking = rows.find(
    (r) => r.collection === "bookings" && r.body.status === "Concluído",
  );
  await go("/agenda?atendimento=" + booking.id);
  await dialog()
    .getByRole("button", { name: "Editar atendimento", exact: true })
    .click();
  await capture("editar-atendimento", dialog());
  await dialog().getByRole("button", { name: "Voltar" }).click();
  await dialog()
    .getByRole("button", { name: "Excluir atendimento registrado por engano" })
    .click();
  await capture("excluir-atendimento", dialog());
  await dialog().getByRole("button", { name: "Confirmar exclusão" }).click();
  await expect(
    page.getByRole("dialog", { name: "Detalhes do atendimento" }),
  ).not.toBeVisible({ timeout: 20000 });
  const linked = rows.find(
    (r) =>
      r.collection === "bookings" && r.body.name === "Atendimento com sinal",
  );
  const legacy = rows.find(
    (r) =>
      r.collection === "bookings" && r.body.name === "Saldo legado de teste",
  );
  await go("/agenda?atendimento=" + legacy.id);
  await dialog()
    .getByRole("button", { name: "Conferir saldo dos recebimentos" })
    .click();
  await capture("conciliar-recebimentos", dialog());
  await dialog().getByLabel("Conferi os lançamentos", { exact: false }).check();
  await dialog().getByRole("button", { name: "Conciliar total pago" }).click();
  await expect(
    page
      .getByRole("dialog", { name: "Detalhes do atendimento" })
      .getByRole("button", { name: "Conferir saldo dos recebimentos" }),
  ).toHaveCount(0);
  await go("/agenda?atendimento=" + linked.id);
  await dialog()
    .getByRole("button", { name: "Reabrir atendimento", exact: true })
    .click();
  await capture("reabrir-atendimento", dialog());
  await dialog().getByRole("button", { name: "Voltar" }).click();
  await dialog()
    .getByRole("button", { name: "Excluir atendimento registrado por engano" })
    .click();
  await dialog().getByLabel("Preservar o histórico", { exact: false }).check();
  await dialog().getByLabel("Manter o consumo real", { exact: false }).check();
  await capture("excluir-com-vinculos", dialog());
  await page.context().setOffline(true);
  await dialog().getByRole("button", { name: "Confirmar exclusão" }).click();
  await expect(
    page.getByRole("dialog", { name: "Detalhes do atendimento" }),
  ).toContainText("fila");
  await page.context().setOffline(false);
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await expect(
    page.getByRole("dialog", { name: "Detalhes do atendimento" }),
  ).not.toBeVisible({ timeout: 30000 });
  await go("/financeiro?visao=pagar");
  await page
    .getByRole("button", { name: /Crédito · Atendimento com sinal/ })
    .click();
  await expect(dialog()).toContainText("Crédito disponível para devolução");
  await capture(
    "estorno-de-credito",
    dialog()
      .locator("form")
      .filter({
        has: page.getByRole("button", { name: "Salvar movimentação" }),
      }),
  );
  await go("/agenda?atendimento=" + linked.id);
  await expect(
    page.getByRole("heading", { name: "Agenda", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("dialog", { name: "Detalhes do atendimento" }),
  ).toHaveCount(0);
  for (const [name, path, selector, open] of [
    ["calculadora", "/servicos", "details.commercial-panel", true],
    [
      "configuracoes",
      "/configuracoes?secao=business",
      ".identity-editor",
      false,
    ],
    ["horarios", "/configuracoes?secao=business", ".hours-editor", true],
    ["aparencia", "/configuracoes?secao=appearance", ".identity-editor", false],
    [
      "notificacoes",
      "/configuracoes?secao=notifications",
      ".settings-content",
      false,
    ],
    [
      "fidelidade",
      "/configuracoes?secao=features",
      "details:has(> summary:text-is('Regras de fidelidade'))",
      true,
    ],
    [
      "backup",
      "/configuracoes?secao=backup",
      "details:has(> summary:has-text('Backup do estabelecimento online'))",
      true,
    ],
    ["projecao", "/financeiro?visao=planejamento", ".cash-projection", false],
    [
      "planejamento",
      "/financeiro?visao=planejamento",
      "details:has(> summary:has-text('Fornecedores, planejamento e metas'))",
      true,
    ],
    [
      "preferencias",
      "/?painel=personalizar",
      ".overview-preferences-popover",
      false,
    ],
  ]) {
    await go(path);
    const area = page.locator(selector).first();
    if (open && !(await area.evaluate((el) => el.open)))
      await area.locator(":scope > summary").click();
    await capture(name, area);
  }
  if (shots) {
    const names = [...new Set(results.map(r=>r.name))];
    const list = names.map(name=>{
      const captures = results.filter(r=>r.name===name);
      const links = captures.map(r=>`<a href="${r.file}">${r.width} px</a>`).join(" · ");
      const previews = captures.filter(r=>[390,1366].includes(r.width)).map(r=>`<a href="${r.file}"><img loading="lazy" src="${r.file}" alt="${name}, ${r.width} pixels"></a>`).join("");
      return `<section><h2>${name.replaceAll("-"," ")}</h2><div>${previews}</div><p>${links}</p></section>`;
    }).join("");
    await writeFile(join(shots,"index.html"),'<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Formulários do Gestão Local</title><style>body{font:16px system-ui;background:#f8f7f5;color:#30291e;max-width:1000px;margin:auto;padding:1rem}section{padding:1rem;background:white;margin:1rem 0}section div{display:flex;gap:1rem}img{max-width:100%;height:220px;object-fit:contain}h2{font-size:1.15rem;text-transform:capitalize}a{color:#71522a}p{line-height:1.8}</style><h1>Formulários do Gestão Local</h1>'+list+'</html>');
    await writeFile(
      join(shots, "medicoes.json"),
      JSON.stringify({ sizes, captures: results.length, issues }, null, 2),
    );
  }
  expect(issues).toEqual([]);
}
