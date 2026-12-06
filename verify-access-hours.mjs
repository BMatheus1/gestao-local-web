import { expect } from "@playwright/test";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
export async function reviewAccess({
  page,
  ctx,
  base,
  shots,
  build,
  rows,
  workspace,
  user,
}) {
  const sizes = [
    [320, 568],
    [360, 800],
    [390, 844],
    [430, 932],
    [768, 1024],
    [1024, 768],
    [1366, 900],
    [1920, 1080],
  ];
  const primaryName = "Estúdio de validação";
  const hours = {
    zone: "America/Sao_Paulo",
    gap: 15,
    week: Array.from({ length: 7 }, () => [
      { from: "09:00", to: "12:00" },
      { from: "13:00", to: "18:00" },
    ]),
    exceptions: [],
  };
  rows.push({
    collection: "identity",
    id: workspace,
    revision: rows.length + 1,
    body: {
      name: primaryName,
      displayName: primaryName,
      theme: "dark",
      palette: "dark",
      accent: "#bfa271",
    },
  });
  rows.push({
    collection: "register",
    id: "opening-hours",
    revision: rows.length + 1,
    body: { kind: "openingHours", hours },
  });
  async function screenshot(name) {
    if (shots)
      await page.screenshot({
        path: join(shots, name + ".png"),
        animations: "disabled",
      });
  }
  async function matrix(name, selector) {
    for (const [width, height] of sizes) {
      await page.setViewportSize({ width, height });
      const bad = await page.locator(selector).evaluate((el) => {
        return [...el.querySelectorAll("button,input,select,summary")]
          .filter((e) => {
            const rect = e.getBoundingClientRect();
            return (
              rect.width > 0 &&
              (rect.left < -1 ||
                rect.right > innerWidth + 1 ||
                e.scrollWidth > e.clientWidth + 2)
            );
          })
          .map((e) => e.textContent.trim() || e.name);
      });
      expect(bad, name + " @ " + width).toEqual([]);
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth + 1,
        ),
      ).toBe(true);
      if (name === "horarios")
        await page
          .locator(".hours-editor")
          .evaluate((el) => el.scrollIntoView({ block: "start" }));
      if ([390, 1366].includes(width)) await screenshot(name + "-" + width);
    }
  }
  const button = (name) => page.getByRole("button", { name, exact: true });
  await matrix("login", ".auth-card");
  await page.setViewportSize({ width: 1366, height: 900 });
  await page.route("**/auth/v1/authorize?**", (r) =>
    r.fulfill({
      status: 200,
      contentType: "text/html",
      body: "OAuth route test",
    }),
  );
  await button("Entrar com Google").click();
  await expect(page).toHaveURL(/[?&]provider=google/);
  await page.goto(base);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await expect
    .poll(() =>
      page.evaluate(() => Boolean(navigator.serviceWorker.controller)),
    )
    .toBe(true);
  let allowAccess, allowIdentity;
  const access = new Promise((r) => {
      allowAccess = r;
    }),
    identity = new Promise((r) => {
      allowIdentity = r;
    });
  await page.route("**/rest/v1/gl_membership?**", async (r) => {
    await access;
    await r.fallback();
  });
  await page.route("**/rest/v1/gl_record?**", async (r) => {
    if (new URL(r.request().url()).searchParams.has("collection"))
      await identity;
    await r.fallback();
  });
  const observe = () => {
    window.glFrames = [];
    window.glShifts = [];
    new PerformanceObserver((list) => {
      for (const e of list.getEntries())
        window.glShifts.push({
          value: e.value,
          recent: e.hadRecentInput,
          ms: e.startTime,
          sources: e.sources?.map((s) => ({
            element: s.node?.nodeName,
            parent: s.node?.parentElement?.className,
            from: s.previousRect?.toJSON?.(),
            to: s.currentRect?.toJSON?.(),
          })),
        });
    }).observe({ type: "layout-shift", buffered: true });
    function frame() {
      const shell = document.querySelector(".app-shell");
      const state = shell
        ? {
            phase: "private",
            name: shell.querySelector(".establishment strong")?.textContent,
            theme: shell.dataset.theme,
            nav: shell.querySelector(".desktop-nav")?.getBoundingClientRect()
              .width,
          }
        : {
            phase:
              document.querySelector(".preparation")?.innerText || "public",
          };
      if (
        JSON.stringify(window.glFrames.at(-1)?.state) !== JSON.stringify(state)
      )
        window.glFrames.push({ ms: Math.round(performance.now()), state });
      requestAnimationFrame(frame);
    }
    frame();
  };
  await page.evaluate(observe);
  await page.getByLabel("E-mail").fill("b@example.test");
  await page.getByLabel("Senha", { exact: true }).fill("senha-ficticia");
  await screenshot("sequencia-01-login");
  await button("Entrar com senha").click();
  await expect(page.locator(".preparation")).toContainText(
    "Verificando seu acesso",
  );
  await screenshot("sequencia-02-autorizacao");
  allowAccess();
  await expect(page.locator(".preparation")).toContainText(
    "Preparando seu estabelecimento",
  );
  await screenshot("sequencia-03-identidade");
  allowIdentity();
  await expect(page.getByRole("heading", { name: primaryName })).toBeVisible();
  await expect(page.locator(".app-shell")).toHaveAttribute(
    "data-theme",
    "dark",
  );
  await screenshot("sequencia-04-painel");
  const cold = await page.evaluate(() => ({
    frames: window.glFrames,
    shifts: window.glShifts,
  }));
  expect(cold.frames.some((f) => f.state.phase === "private")).toBe(true);
  expect(
    cold.frames
      .filter((f) => f.state.phase === "private")
      .every((f) => f.state.name === primaryName && f.state.theme === "dark"),
  ).toBe(true);
  await page.addInitScript(observe);
  await page.reload();
  await expect(page.getByRole("heading", { name: primaryName })).toBeVisible();
  await screenshot("sessao-restaurada");
  const warm = await page.evaluate(() => ({
    frames: window.glFrames,
    shifts: window.glShifts,
  }));
  expect(
    warm.frames
      .filter((f) => f.state.phase === "private")
      .every((f) => f.state.name === primaryName && f.state.theme === "dark"),
  ).toBe(true);
  if (shots)
    await writeFile(
      join(shots, "transicao.json"),
      JSON.stringify({ cold, warm }, null, 2),
    );

  const alternate = "d51654cf-1da3-4f24-90a1-d67dbc81ef45";
  await page.route("**/rest/v1/gl_membership?**", (route) =>
    route.fulfill({
      json: [
        { workspace, role: "editor", gl_workspace: { name: primaryName } },
        {
          workspace: alternate,
          role: "reader",
          gl_workspace: { name: "Espaço alternativo" },
        },
      ],
    }),
  );
  let failIdentity = true;
  await page.route("**/rest/v1/gl_record?**", (route) => {
    const params = new URL(route.request().url()).searchParams;
    if (params.get("workspace") !== "eq." + alternate) return route.fallback();
    if (params.has("collection") && failIdentity) {
      failIdentity = false;
      return route.fulfill({
        status: 403,
        json: { code: "42501", message: "Teste de falha recuperável" },
      });
    }
    return route.fulfill({ json: [] });
  });
  await page.goto(base);
  const switcher = page.getByRole("combobox", {
    name: "Estabelecimento",
    exact: true,
  });
  await expect(
    page.getByRole("heading", { name: "Acesso ao estabelecimento" }),
  ).toBeVisible();
  await switcher.selectOption(workspace);
  await expect(page.getByRole("heading", { name: primaryName })).toBeVisible();
  await page.setViewportSize({width:1366,height:768});
  await button("Abrir perfil do estabelecimento").click();
  await button("Trocar estabelecimento").click();
  await switcher.selectOption(alternate);
  await expect(page.locator(".preparation")).toContainText(
    "Não foi possível preparar",
  );
  await button("Tentar novamente").click();
  await expect(
    page.getByRole("heading", { name: "Espaço alternativo" }),
  ).toBeVisible();
  await expect(page.locator(".app-shell")).not.toContainText(primaryName);
  await page.setViewportSize({width:1366,height:768});
  await button("Abrir perfil do estabelecimento").click();
  await button("Trocar estabelecimento").click();
  await switcher.selectOption(workspace);
  await expect(page.getByRole("heading", { name: primaryName })).toBeVisible();
  await page.unroute("**/rest/v1/gl_membership?**");
  await page.goto(base + "/configuracoes?secao=business#horarios");
  const editor = page.locator(".hours-editor");
  await expect(editor.getByLabel("Dia da semana")).toBeVisible();
  await matrix("horarios", ".hours-editor");
  await editor.getByLabel("Dia da semana").selectOption("1");
  await editor.getByRole("checkbox", { name: "Aberto", exact: true }).uncheck();
  await editor.getByText("Copiar para outros dias", { exact: true }).click();
  await editor.getByLabel("Quarta-feira", { exact: true }).check();
  await editor.getByRole("button", { name: "Copiar horários" }).click();
  await editor.getByRole("button", { name: "Adicionar exceção" }).click();
  await editor.getByLabel("Motivo").fill("Férias");
  await editor.getByLabel("Primeira data").fill("2042-07-01");
  await editor.getByLabel("Última data").fill("2042-07-07");
  await editor.getByRole("button", { name: "Salvar horários" }).click();
  await expect
    .poll(
      () =>
        rows.findLast((r) => r.id === "opening-hours").body.hours.exceptions
          .length,
    )
    .toBe(1);
  await page.reload();
  await editor.getByLabel("Dia da semana").selectOption("2");
  await expect(
    editor.getByRole("checkbox", { name: "Fechado", exact: true }),
  ).not.toBeChecked();
  await expect(editor.getByLabel("Motivo")).toHaveValue("Férias");
  await page.goto(base + "/agenda");
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator(".ma-group .day-hours")).toHaveText(
    /09:00–12:00|Fechado/,
  );
  await screenshot("agenda-expediente");
  await matrix("agenda", ".module-workspace");
  await page.goto(base + "/configuracoes?secao=sync");
  const check = button("Verificar atualização do aplicativo"),
    toast = page.locator(".version-dialog");
  await check.click();
  await expect(toast).toContainText("Você está na versão atual");
  await button("Fechar aviso").click();
  build("review-2");
  await page.evaluate(async () => {
    await (await navigator.serviceWorker.ready).update();
  });
  await expect(page.getByRole("button",{name:/Nova versão disponível/})).toBeVisible({timeout:15000});
  await expect(toast).not.toBeVisible();
  await screenshot("indicador-nova-versao");
  await check.click();
  await expect(toast).toContainText("Uma nova versão", { timeout: 15000 });
  await matrix("atualizacao", ".version-dialog");
  await button("Mais tarde").click();
  await expect(toast).not.toBeVisible();
  await page.reload();
  await expect(check).toBeVisible();
  await expect(toast).not.toBeVisible();
  await check.click();
  await expect(toast).toContainText("Uma nova versão");
  await button("Fechar aviso").click();
  await expect(toast).not.toBeVisible();
  // Edit a real form, then open the waiting version via the compact indicator.
  await page
    .locator(".settings-nav")
    .getByRole("link", { name: /Estabelecimento/ })
    .click();
  await page.locator(".hours-editor summary").first().click();
  await page
    .locator(".hours-editor")
    .getByLabel("Intervalo entre atendimentos (minutos)")
    .fill("20");
  await page.getByRole("button",{name:/Nova versão disponível/}).click();
  await button("Ver atualização").click();
  await button("Atualizar agora").click();
  await expect(toast).toContainText("formulário");
  await page.goto(base + "/configuracoes?secao=sync");
  await check.click();
  const cacheName =
    "gestao-cloud:https://glteste.supabase.co:" + user + ":" + workspace;
  async function queue(add) {
    await page.evaluate(
      async ({ cacheName, add }) => {
        const db = await new Promise((resolve, reject) => {
          const request = indexedDB.open(cacheName);
          request.onsuccess = () => resolve(request.result);
          request.onerror = () => reject(request.error);
        });
        const tx = db.transaction("queue", "readwrite"),
          table = tx.objectStore("queue");
        if (add)
          table.put({
            op: "review",
            time: 1,
            conflict: "Conflito de teste",
            entity: {
              collection: "entries",
              id: "review",
              revision: 0,
              body: {},
            },
          });
        else table.delete("review");
        await new Promise((resolve, reject) => {
          tx.oncomplete = resolve;
          tx.onerror = () => reject(tx.error);
        });
        db.close();
      },
      { cacheName, add },
    );
  }
  await queue(true);
  await button("Atualizar agora").click();
  await expect(toast).toContainText("sincronização");
  await queue(false);
  let navigations = 0;
  page.on("framenavigated", (frame) => {
    if (frame === page.mainFrame()) navigations++;
  });
  await Promise.all([
    page.waitForNavigation(),
    button("Atualizar agora").click(),
  ]);
  if (await switcher.count()) await switcher.selectOption(workspace);
  await expect(check).toBeVisible();
  expect(navigations).toBe(1);
  await expect(toast).not.toBeVisible();
  build("review-3");
  await page.evaluate(async () => {
    await (await navigator.serviceWorker.ready).update();
  });
  await expect(page.getByRole("button",{name:/Nova versão disponível/})).toBeVisible({timeout:15000});
  await expect(toast).not.toBeVisible();
  await screenshot("indicador-nova-versao");
  await check.click();
  await expect(toast).toContainText("Uma nova versão", { timeout: 15000 });
  await button("Fechar aviso").click();
  await page.clock.install();
  await ctx.setOffline(true);
  try {
    await page.clock.fastForward(3700000);
    await page.evaluate(() => window.dispatchEvent(new Event("online")));
    await expect(page.locator(".app-shell")).toHaveCount(0);
  } finally {
    await ctx.setOffline(false);
  }
  console.log(
    "Troca de estabelecimento e expiração da sessão offline verificadas.",
  );
  console.log(
    "Entrada fria e restaurada, tema escuro, quatro capturas sequenciais, Google simulado, 8 larguras e atualização real entre builds aprovados.",
  );
}
