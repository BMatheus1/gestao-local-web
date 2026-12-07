import { mkdir } from "node:fs/promises";
import { chromium, expect } from "@playwright/test";
import { spawn, execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { mkdtempSync, realpathSync, rmSync } from "node:fs";
import { join, dirname, basename } from "node:path";
import { once } from "node:events";
import { randomUUID } from "node:crypto";
const port = process.env.GL_UX_REVIEW ? ({ base:46388, global:46389, directory:46390, stock:46391, week:46392, interactions:46394 }[process.env.GL_UX_REVIEW] ?? 46393) : process.env.GL_FORMS_REVIEW ? 46387 : process.env.GL_COMMERCIAL_REVIEW ? 46386 : process.env.GL_ACCESS_REVIEW ? 46385 : process.env.GL_MOBILE_AGENDA_REVIEW ? 46384 : 46383,
  base = "http://127.0.0.1:" + port;
const temp = realpathSync(tmpdir()),
  output = mkdtempSync(join(temp, "gestao-local-cloud-test-"));
const build = (version) => execFileSync(
  process.execPath,
  ["node_modules/vite/bin/vite.js", "build", "--outDir", output],
  {
    stdio: "pipe",
    windowsHide: true,
    env: {
      ...process.env,
      CF_PAGES_COMMIT_SHA:version,
      VITE_SUPABASE_URL: "https://glteste.supabase.co",
      VITE_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_teste",
      VITE_GOOGLE_DRIVE_CLIENT_ID: "",
    },
  },
);
build("review-1");
const server = spawn(
  process.execPath,
  [
    "node_modules/vite/bin/vite.js",
    "preview",
    "--outDir",
    output,
    "--host",
    "127.0.0.1",
    "--strictPort",
    "--port",
    String(port),
  ],
  { windowsHide: true },
);
let browser;
try {
  await Promise.race([
    once(server.stdout, "data"),
    once(server, "exit").then(() => {
      throw Error("Vite indisponível");
    }),
  ]);
  browser = await chromium.launch({ channel: "msedge" });
  const ctx = await browser.newContext(),
    page = await ctx.newPage();
  const ids = [randomUUID(), randomUUID()],
    workspaces = [randomUUID(), randomUUID()];
  let active = 0,
    noAccess = false;
  const rows = [[], []];
  const receipts = new Map();
  const openAccount=async()=>{
    const profile=page.getByRole("button",{name:"Abrir perfil do estabelecimento"});
    if(await profile.isVisible())await profile.click();
    else {await page.getByRole("button",{name:"Abrir navegação"}).click();await page.getByRole("button",{name:"Minha conta",exact:true}).click();}
  };
  const heights = { 320: 568, 360: 800, 390: 844, 430: 932, 768: 900, 1024: 768, 1366: 768, 1440: 900, 1920: 1080 };
  const date = new Date().toLocaleDateString("en-CA");
  const data = [
    [
      "bookings",
      {
        name: "Hidratação de teste",
        start: date + "T13:30",
        duration: 45,
        status: "Confirmado",
        amount: 15000,
        paid: 0,
      },
    ],
    [
      "sales",
      { name: "Venda de teste", date, amount: 9000, paid: 9000, cost: 2500 },
    ],
    [
      "bills",
      { name: "Despesa de teste", date, due: date, amount: 1200, paid: 0 },
    ],
    ["entries", { source: "sales", date, amount: 9000 }],
  ];
  if (process.env.GL_OVERVIEW_FIXTURES) {
    const addDays = (n) => {
      const d = new Date(date + "T12:00:00");
      d.setDate(d.getDate() + n);
      return d.toLocaleDateString("en-CA");
    };
    for (const [day, amount] of [
      [-28, 185000],
      [-23, 272000],
      [-18, 231000],
      [-13, 345000],
      [-8, 292000],
      [-2, 415000],
    ]) {
      data.push(
        ["entries", { source: "sales", date: addDays(day), amount }],
        [
          "entries",
          {
            source: "bills",
            date: addDays(day),
            amount: Math.round(amount * 0.35),
          },
        ],
      );
    }
    data.push(
      [
        "bookings",
        {
          name: "Design de sobrancelhas",
          start: date + "T09:30",
          duration: 45,
          status: "Confirmado",
          amount: 16000,
          paid: 0,
        },
      ],
      [
        "bookings",
        {
          name: "Extensão de cílios",
          start: date + "T11:00",
          duration: 90,
          status: "Confirmado",
          amount: 32000,
          paid: 12000,
        },
      ],
      [
        "bookings",
        {
          name: "Spa labial",
          start: date + "T16:30",
          duration: 30,
          status: "Confirmado",
          amount: 18000,
          paid: 0,
        },
      ],
      [
        "bookings",
        {
          name: "Limpeza de pele",
          start: addDays(1) + "T10:00",
          duration: 60,
          status: "Confirmado",
          amount: 26000,
          paid: 0,
        },
      ],
      [
        "sales",
        {
          name: "Kit de cuidados faciais",
          date,
          amount: 24800,
          paid: 24800,
          cost: 6500,
        },
      ],
      [
        "sales",
        {
          name: "Sérum hidratante",
          date: addDays(-1),
          amount: 12800,
          paid: 12800,
          cost: 3700,
        },
      ],
      ["items", { name: "Máscara facial", quantity: 0, value: 0 }],
      ["items", { name: "Óleo de teste", unit: "un", quantity: 10000, price: 2590, value: 2000 }],
    );
  }
  data.forEach(([collection, body], index) =>
    rows[1].push({ collection, body, id: randomUUID(), revision: index + 1 }),
  );
  if (process.env.GL_EXPANSION_REVIEW) {
    const client = randomUUID(), service = randomUUID();
    Object.assign(data[0][1], { client, service });
    rows[1].push(
      { collection: "names", id: client, revision: data.length + 1, body: { kind: "client", name: "Marina de teste" } },
      { collection: "names", id: service, revision: data.length + 2, body: { kind: "service", name: "Hidratação" } },
    );
  }
  const commercialClient=process.env.GL_COMMERCIAL_REVIEW?(await import("./verify-commercial.mjs")).commercialFixtures(rows[1],date,workspaces[1]):undefined;
  if (process.env.GL_UX_REVIEW) {
    const scope = process.env.GL_UX_REVIEW;
    if (["week","all","interactions"].includes(scope)) (await import("./verify-ux-agenda.mjs")).seedWeek(rows[1]);
    if(scope==="interactions") {
      const source=rows[1].find(r=>r.collection==="bookings" && r.body.start==="2027-02-08T09:00");
      rows[1].push({...source,id:randomUUID(),revision:rows[1].length+1,body:{...source.body,start:"2027-02-15T09:00"}});
    }
    if (["directory","all","interactions"].includes(scope)) (await import("./verify-ux-directory.mjs")).seedDirectory(rows[1],date);
  }
  if (process.env.GL_MOBILE_AGENDA_REVIEW) {
    const { seedAgenda } = await import("./verify-mobile-agenda.mjs");
    seedAgenda(rows[1]);
  }
  if(process.env.GL_FORMS_REVIEW){
    const id=randomUUID(),item=randomUUID();
    const add=(collection,key,body)=>rows[1].push({collection,id:key,body,revision:rows[1].length+1});
    add("bookings",id,{name:"Atendimento com sinal",client:commercialClient,date,start:date+"T14:30",duration:30,status:"Concluído",amount:6500,paid:3000,materialCost:400});
    add("entries",randomUUID(),{source:"bookings",origin:id,date,amount:3000,method:"Pix"});
    add("items",item,{name:"Material de teste",quantity:4000,value:1600});
    add("moves",randomUUID(),{origin:id,item,date,quantity:-1000,cost:400});
    add("bookings",randomUUID(),{name:"Saldo legado de teste",client:commercialClient,date,status:"Concluído",amount:1800,paid:800});
  }
  const commercialDb=commercialClient?await (await import("./verify-commercial-db.mjs")).commercialDatabase(ids,workspaces,rows):undefined;
  await ctx.routeWebSocket("**/realtime/**", (socket) => {
    socket.close();
  });
  await ctx.route("https://glteste.supabase.co/**", async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith("/token")) {
      if (route.request().postDataJSON().password === "incorreta")
        return route.fulfill({
          status: 400,
          json: {
            error_code: "invalid_credentials",
            msg: "Invalid login credentials",
          },
        });
      active =
        route.request().postDataJSON().email === "a@example.test" ? 0 : 1;
      const user = {
        id: ids[active],
        email: active ? "b@example.test" : "a@example.test",
        aud: "authenticated",
        role: "authenticated",
        email_confirmed_at: new Date().toISOString(),
        app_metadata: { provider: "email" },
        user_metadata: {},
        created_at: new Date().toISOString(),
      };
      const jwt =
        [
          { alg: "HS256", typ: "JWT" },
          {
            sub: user.id,
            session_id: ids[active],
            exp: Math.floor(Date.now() / 1000) + 3600,
            role: "authenticated",
          },
        ]
          .map((b) => Buffer.from(JSON.stringify(b)).toString("base64url"))
          .join(".") + ".c2lt";
      return route.fulfill({
        json: {
          access_token: jwt,
          refresh_token: "teste",
          token_type: "bearer",
          expires_in: 3600,
          user,
        },
      });
    }
    if(commercialDb && await commercialDb(route,url,active))return;
    if(url.pathname.endsWith("gl_notification_state"))return route.fulfill({json:{seen:{},preferences:{}}});
    if (url.pathname.endsWith("gl_membership"))
      return route.fulfill({
        json: noAccess
          ? []
          : [
              {
                workspace: workspaces[active],
                role: active ? (commercialDb?"owner":"editor") : "reader",
                gl_workspace: { name: "Loja " + active },
              },
            ],
      });
    if (url.pathname.endsWith("/rpc/gl_finance") || url.pathname.endsWith("/rpc/gl_booking_record")) {
      const { w, cmd, op } = route.request().postDataJSON();
      if (w !== workspaces[active] || active !== 1)
        return route.fulfill({ status: 403, json: { code: "42501" } });
      if (receipts.has(w + op)) return route.fulfill({json: receipts.get(w + op)});
      const revision = rows[active].length + 1;
      if (cmd.action === "register" && cmd.kind === "professional") {
        rows[active].push({ collection: "register", id: cmd.target, revision, body: cmd });
      } else if (cmd.action === "openingHours") {
        const old=rows[active].findLast(r=>r.collection==="register" && r.id==="opening-hours");
        if((old?.revision ?? 0)!==cmd.expected) return route.fulfill({status:409,json:{code:"40001",message:"Conflito de revisão"}});
        rows[active].push({collection:"register",id:"opening-hours",revision,body:{kind:"openingHours",hours:JSON.parse(cmd.settings)}});
      } else if (cmd.action === "booking") {
        rows[active].push({collection:"bookings", id:cmd.target, revision, body:{...cmd, status:"Confirmado", paid:0}});
      } else if (["bookingEdit","payment"].includes(cmd.action)) {
        const booking = rows[active].findLast(r => r.collection === "bookings" && r.id === cmd.target);
        if (!booking?.body || booking.revision !== cmd.expected) return route.fulfill({status:409,json:{code:"40001"}});
        const patch = cmd.action === "payment" ? {paid:booking.body.paid + cmd.amount} : {name:cmd.name,notes:cmd.notes};
        rows[active].push({...booking,revision,body:{...booking.body,...patch}});
        if (cmd.action === "payment") rows[active].push({collection:"entries",id:op,revision:revision+1,body:{source:"bookings",origin:cmd.target,date:cmd.date,amount:cmd.amount}});
      } else if (cmd.action === "status" || cmd.action === "bookingDelete") {
        const booking = rows[active].filter(r => r.collection === "bookings" && r.id === cmd.target).at(-1);
        if (!booking || booking.revision !== cmd.expected) return route.fulfill({status:409,json:{code:"40001",message:"Conflito de revisão"}});
        rows[active].push({...booking, revision, body: cmd.action === "bookingDelete" ? null : {...booking.body, status: cmd.status}});
      } else if (cmd.action === "saleCancel" || cmd.action === "saleCredit") {
        const sale = rows[active].find((r) => r.collection === "sales" && r.id === cmd.target);
        if (!sale || sale.revision !== cmd.expected) throw Error("Venda inválida");
        rows[active].push({ ...sale, revision, body: { ...sale.body, status: "Cancelado", cancelled: true, paid: cmd.action==="saleCredit"?sale.body.paid:0, amount: 0 } });
      } else {
        return route.fulfill({ status: 400, json: { message: "Operação de teste ausente" } });
      }
      receipts.set(w + op, revision);
      return route.fulfill({ json: revision });
    }
    if (url.pathname.endsWith("/rpc/gl_reschedule")) {
      const args = route.request().postDataJSON();
      const current = rows[active]
        .filter((r) => r.collection === "bookings" && r.id === args.cmd.target)
        .at(-1);
      if (
        args.w !== workspaces[active] ||
        !current ||
        current.revision !== args.cmd.expected
      )
        return route.fulfill({
          status: 409,
          json: { code: "40001", message: "Revisão divergente" },
        });
      const revision = rows[active].length + 1;
      rows[active].push({
        ...current,
        revision,
        body: {
          ...current.body,
          start: args.cmd.start,
          duration: args.cmd.duration,
          professional: args.cmd.professional || undefined,
        },
      });
      rows[active].push({collection:"audit",id:args.op,revision:revision+1,body:{action:"reschedule",origin:args.cmd.target}});
      return route.fulfill({ json: revision+1 });
    }
    if (url.pathname.endsWith("/rpc/gl_edit")) {
      const a = route.request().postDataJSON();
      if (a.p_workspace !== workspaces[active] || active !== 1)
        return route.fulfill({
          status: 403,
          json: { code: "42501", message: "Acesso negado" },
        });
      const revision = rows[active].length + 1;
      rows[active].push({
        collection: a.p_collection,
        id: a.p_key,
        revision,
        body:
          a.p_body === null
            ? null
            : {
                ...rows[active]
                  .filter(
                    (r) => r.collection === a.p_collection && r.id === a.p_key,
                  )
                  .at(-1)?.body,
                ...a.p_body,
              },
      });
      return route.fulfill({ json: revision });
    }
    if (url.pathname.endsWith("gl_record") && url.searchParams.get("collection")==="eq.identity")
      return route.fulfill({json:rows[active].filter(r=>r.collection==="identity" && r.id===workspaces[active]).slice(-1)});
    if (url.pathname.endsWith("gl_record")) {
      const after = Number(
        (url.searchParams.get("revision") ?? "gt.0").split(".")[1],
      );
      return route.fulfill({
        json: rows[active].filter((r) => r.revision > after),
      });
    }
    if (url.pathname.endsWith("logout")) return route.fulfill({ status: 204 });
    return route.fulfill({
      status: 400,
      json: { error: "endpoint inesperado" },
    });
  });
  const shots = process.env.GL_SCREENSHOTS;
  if (shots) await mkdir(shots, { recursive: true });
  await page.setViewportSize({ width: 1280, height: 844 });
  await page.goto(base + "/financeiro");
  await expect(page.getByRole("heading", { name: "Entrar" })).toBeVisible();
  await expect(page.getByRole("navigation")).toHaveCount(0);
  if (shots)
    await page.screenshot({
      path: join(shots, "login-desktop.png"),
      fullPage: true,
      animations: "disabled",
    });
  for (const [width,height] of Object.entries(heights)) {
    await page.setViewportSize({width:Number(width),height});
    const bad = await page.locator(".auth-card button").evaluateAll(buttons => buttons.some(button => {
      const box=button.getBoundingClientRect(), parent=button.closest("fieldset").getBoundingClientRect();
      return box.left < parent.left-1 || box.right > parent.right+1 || button.scrollWidth > button.clientWidth+1;
    }));
    if (bad) throw Error("Contorno ou conteúdo fora do formulário de login a "+width+" px");
    const fieldGaps = await page.locator(".auth-card").evaluate(card => {
      const email = card.querySelector('input[name="email"]');
      const passwordLabel = card.querySelector('label[for="auth-pass"]');
      const passwordField = card.querySelector(".pass-field");
      const emailLabel = document.createRange();
      emailLabel.selectNode(email.parentElement.firstChild);
      return [
        email.getBoundingClientRect().top - emailLabel.getBoundingClientRect().bottom,
        passwordField.getBoundingClientRect().top - (() => {
          const text = document.createRange();
          text.selectNodeContents(passwordLabel);
          return text.getBoundingClientRect().bottom;
        })(),
      ];
    });
    expect(fieldGaps[0], "Espaço dos rótulos a " + width + " px").toBeCloseTo(fieldGaps[1], 1);
    if (shots && width === "390") await page.screenshot({path:join(shots,"login-mobile.png")});
  }
  await page.setViewportSize({width:1280,height:844});
  await page.getByRole("button", { name: "Entrar com senha" }).click();
  await expect(page.getByText("Informe um e-mail válido.")).toBeVisible();
  await page.getByLabel("E-mail").fill("a@example.test");
  await page.getByLabel("Senha", { exact: true }).fill("incorreta");
  await page.getByRole("button", { name: "Entrar com senha" }).click();
  await expect(page.getByText("Confira seu e-mail e sua senha.")).toBeVisible();
  noAccess = true;
  await page.getByLabel("Senha", { exact: true }).fill("senha-ficticia");
  await page.getByRole("button", { name: "Entrar com senha" }).click();
  await expect(
    page.getByText("Sua conta precisa de uma associação autorizada."),
  ).toBeVisible();
  await expect(page.getByRole("navigation")).toHaveCount(0);
  await page.getByText("Sair da conta").click();
  noAccess = false;
  await page.goto(base);
  if (commercialClient && process.env.GL_UX_REVIEW) {
    await (await import("./verify-ux.mjs")).reviewUx(page,base,shots,rows[1],process.env.GL_UX_REVIEW);
  } else if(commercialClient && process.env.GL_FORMS_REVIEW){await (await import("./verify-forms.mjs")).reviewForms(page,base,shots,rows[1]);} else if(commercialClient && process.env.GL_CASH_REVIEW){await (await import("./verify-financial.mjs")).reviewFinance(page,base,shots,rows[1][0].id);} else if(commercialClient){await (await import("./verify-commercial.mjs")).reviewCommercial(page,base,shots,commercialClient);} else if (process.env.GL_ACCESS_REVIEW) {
    const {reviewAccess}=await import("./verify-access-hours.mjs");
    await reviewAccess({page,ctx,base,shots,build,rows:rows[1],workspace:workspaces[1],user:ids[1]});
  } else for (const [i, email] of ["a@example.test", "b@example.test"].entries()) {
    await page.goto(base);
    await page.getByLabel("E-mail").fill(email);
    await page.getByLabel("Senha", { exact: true }).fill("senha-ficticia");
    await page.getByRole("button", { name: "Entrar com senha" }).click();
    await expect(
      page.getByRole("heading", { name: "Loja " + i }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Registrar operação" }),
    ).toHaveCount(0);
    if (process.env.GL_MOBILE_AGENDA_REVIEW && !i) {
      await page.setViewportSize({width:360,height:800});
      await page.goto(base + "/agenda");
      await expect(page.locator(".ma-empty")).toContainText("Nenhum atendimento");
      await expect(page.locator(".ma-date i[data-event=true]")).toHaveCount(0);
      await expect(page.getByRole("button",{name:"Novo atendimento"})).toHaveCount(0);
      if (shots) await page.screenshot({path:join(shots,"agenda-sem-registros.png")});
      await openAccount();
      await page.getByRole("dialog",{name:"Minha conta"}).getByText("Sair da conta").click();
      await expect(page.getByRole("heading",{name:"Entrar"})).toBeVisible();
      continue;
    }
    if (process.env.GL_MOBILE_AGENDA_REVIEW) {
      await (await import("./verify-mobile-agenda.mjs")).reviewAgenda(page,base,shots);
      break;
    }
    await page.setViewportSize({ width: i ? 390 : 1280, height: 844 });
    await page.getByRole("link", { name: "Clientes", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Clientes" })).toBeVisible();
    if (i) {
      await expect(page.getByLabel("Nome", { exact: true })).toBeHidden();
      await page.getByRole("button", { name: "Novo cliente" }).click();
      await expect(page.getByRole("dialog", { name: "Novo cliente" })).toBeVisible();
      if (shots) await page.screenshot({ path: join(shots, "cadastro-cliente-mobile.png"), animations: "disabled" });
      await page.getByLabel("Nome", { exact: true }).fill("Cliente de teste");
      await page.getByRole("button", { name: "Salvar cadastro" }).click();
      await expect(
        page.getByText("Cliente de teste", { exact: true }),
      ).toBeVisible();
    }
    await page.getByRole("link", { name: "Visão geral", exact: true }).click();
    for (const width of [320, 360, 390, 430, 768, 1024, 1366, 1440, 1920]) {
      await page.setViewportSize({ width, height: heights[width] ?? 844 });
      await expect(
        page.getByRole("heading", { name: "Loja " + i }),
      ).toBeVisible();
      if (
        await page.evaluate(
          () => document.documentElement.scrollWidth > innerWidth + 1,
        )
      )
        throw Error("Rolagem horizontal a " + width + "px: " + JSON.stringify(await page.evaluate(() => [...document.querySelectorAll("main *")].filter((el) => el.getBoundingClientRect().right > innerWidth + 1).slice(0,10).map(el => [el.tagName,el.getAttribute("class"),el.textContent?.trim().slice(0,35)]))));
    }
    await page.setViewportSize({ width: i ? 390 : 1366, height: 844 });
    if (shots)
      await page.screenshot({
        path: join(shots, i ? "painel-mobile.png" : "painel-desktop.png"),
        fullPage: true,
        animations: "disabled",
      });
    if (i) {
      await page.locator(".overview-preferences summary").click();
      await page.getByRole("checkbox", { name: "Caixa disponível" }).uncheck();
      await expect(
        page.getByRole("link", { name: /Caixa disponível/ }),
      ).toHaveCount(0);
      await page.reload();
      await expect(
        page.getByRole("link", { name: /Caixa disponível/ }),
      ).toHaveCount(0);
      await page.getByRole("button", { name: "Mais", exact: true }).click();
      if (shots)
        await page.screenshot({
          path: join(shots, "menu-mobile.png"),
          fullPage: false,
          animations: "disabled",
        });
      await page.getByRole("link", { name: "Estoque", exact: true }).click();
      await expect(
        page.getByRole("heading", { name: "Estoque", exact: true }),
      ).toBeVisible();
      await page
        .getByRole("link", { name: "Visão geral", exact: true })
        .click();
    } else {
      await page.getByRole("button", { name: "Recolher menu" }).click();
      await page.reload();
      const sidebarToggle = page.locator(".desktop-nav .nav-toggle");
      await expect(sidebarToggle).toHaveAccessibleName("Abrir menu");
      if (shots) await page.screenshot({ path: join(shots, "menu-recolhido.png"), animations: "disabled" });
      await openAccount();
      const account = page.getByRole("dialog", { name: "Minha conta" });
      if (shots) await account.screenshot({path: join(shots,"perfil-sair.png")});
      await expect(account.getByText("Sair da conta")).toBeVisible();
      await account.getByRole("button", { name: "Abrir menu", exact: true }).click();
      await expect(account).not.toBeVisible();
      await expect(sidebarToggle).toHaveAccessibleName("Recolher menu");
      await page.reload();
      await expect(sidebarToggle).toHaveAttribute("aria-expanded", "true");
      const settingsLink = page.locator(".desktop-nav").getByRole("link", { name: "Configurações" });
      await expect(settingsLink.locator("span")).toHaveCSS("white-space", "nowrap");
      if (shots) await page.screenshot({ path: join(shots, "menu-expandido.png"), animations: "disabled" });
    }
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready;
    });
    await page.reload();
    await expect(
      page.getByRole("heading", { name: "Loja " + i }),
    ).toBeVisible();
    await ctx.setOffline(true);
    await page.reload();
    await expect(
      page.getByRole("heading", { name: "Loja " + i }),
    ).toBeVisible();
    await ctx.setOffline(false);
    await expect(
      page.getByRole("heading", { name: "Loja " + i }),
    ).toBeVisible();
    if (i) {
      await expect(page.getByRole("button",{name:"Tudo atualizado"})).toBeVisible();
      await page.getByLabel("Nome do estabelecimento").fill("Estúdio Aurea");
      await page
        .getByRole("button", { name: "Continuar", exact: true })
        .click();
      await page
        .getByRole("checkbox", { name: "Lash design e extensão de cílios" })
        .check();
      await page
        .getByRole("checkbox", { name: "Estética facial e limpeza de pele" })
        .check();
      await page.getByRole("checkbox", { name: "Outros", exact: true }).check();
      await page.getByLabel("Outra área de atuação").fill("Bem-estar");
      if (shots)
        await page.screenshot({
          path: join(shots, "areas-mobile.png"),
          animations: "disabled",
        });
      await page
        .getByRole("button", { name: "Continuar", exact: true })
        .click();
      await page.getByRole("button", { name: "Selecionar imagem" }).click();
      const png = await page.evaluate(() => {
        const c = document.createElement("canvas");
        c.width = 700;
        c.height = 260;
        const ctx = c.getContext("2d");
        ctx.fillStyle = "#ccae78";
        ctx.fillRect(0, 0, 700, 260);
        ctx.fillStyle = "#4c3326";
        ctx.fillRect(270, 65, 150, 130);
        return c.toDataURL().split(",")[1];
      });
      await page.getByLabel("Arquivo da imagem").setInputFiles({
        name: "logo.png",
        mimeType: "image/png",
        buffer: Buffer.from(png, "base64"),
      });
      await expect(page.getByAltText("Prévia do enquadramento")).toBeVisible();
      await page.getByLabel("Zoom", { exact: true }).fill("1.25");
      if (shots)
        await page.screenshot({
          path: join(shots, "enquadramento-mobile.png"),
          animations: "disabled",
        });
      await page.getByRole("button", { name: "Usar enquadramento" }).click();
      await expect(page.getByAltText("Prévia do logo")).toHaveAttribute(
        "src",
        /^data:image\/jpeg/,
      );
      await page.getByRole("button", { name: "Salvar identidade" }).click();
      await expect(
        page.getByRole("heading", { name: "Estúdio Aurea" }),
      ).toBeVisible();
      expect(
        await page
          .locator(".shell-header img")
          .evaluate((img) => [img.naturalWidth, img.naturalHeight]),
      ).toEqual([384, 384]);
      await page.reload();
      await expect(
        page.getByRole("heading", { name: "Estúdio Aurea" }),
      ).toBeVisible();
      if (shots && process.env.GL_OVERVIEW_FIXTURES) {
        await page.locator(".overview-preferences summary").click();
        await page
          .getByRole("button", { name: "Restaurar painel padrão" })
          .click();
        await page.locator(".overview-preferences summary").click();
        for (const [width, height, file] of [
          [1440, 900, "proposta-desktop.png"],
          [390, 844, "proposta-mobile.png"],
        ]) {
          await page.setViewportSize({ width, height });
          await expect(
            page.getByRole("heading", { name: "Movimento de caixa" }),
          ).toBeVisible();
          await page.screenshot({
            path: join(shots, file),
            fullPage: width >= 768,
            animations: "disabled",
          });
        }
        await page.getByLabel("Período do caixa").selectOption("7");
        await expect(page.locator(".chart-days button")).toHaveCount(7);
        await page.locator(".chart-days button").first().click();
        await expect(
          page.locator(".chart-days button").first(),
        ).toHaveAttribute("aria-pressed", "true");
        await page.getByRole("button", { name: "Próxima semana" }).click();
        await expect(
          page.getByText("Nenhum atendimento neste dia"),
        ).toBeVisible();
        await page.getByRole("button", { name: "Voltar para hoje" }).click();
        await expect(
          page.locator(".overview-appointments summary"),
        ).toHaveCount(4);
      }
      await page.getByRole("button", { name: "Mais", exact: true }).click();
      await page.getByRole("link", { name: "Serviços", exact: true }).click();
      await page.getByRole("button", { name: "Novo serviço" }).click();
      await expect(page.getByLabel("Duração em minutos")).toBeVisible();
      await page
        .getByRole("button", { name: "Nome do serviço", exact: true })
        .click();
      await page
        .getByRole("searchbox", { name: "Pesquisar nome do serviço" })
        .fill("lifting");
      await expect(
        page.getByRole("button", { name: "Lash lifting", exact: true }),
      ).toBeVisible();
      if (shots)
        await page.screenshot({
          path: join(shots, "seletor-mobile.png"),
          animations: "disabled",
        });
      await page
        .getByRole("button", { name: "Outros · Escrever opção" })
        .click();
      await page
        .getByRole("textbox", { name: "Nome do serviço", exact: true })
        .fill("Atendimento personalizado");
      await page.getByRole("button", { name: "Salvar cadastro" }).click();
      await expect(
        page.getByText("Atendimento personalizado", { exact: true }),
      ).toBeVisible();
      await page.getByRole("button", { name: "Mais", exact: true }).click();
      await page.getByRole("link", { name: "Estoque", exact: true }).click();
      await page.getByRole("button", { name: "Novo produto ou material", exact: true }).click();
      await page.getByLabel("Nome do produto ou material").fill("sérum");
      await expect(page.locator('#stock-name-options option[value="Sérum"]')).toHaveCount(1);
      await page.getByRole("button", { name: "Fechar formulário" }).click();
      await page.getByRole("link", { name: "Clientes", exact: true }).click();
      await page
        .getByRole("button", { name: "Editar Cliente de teste", exact: true })
        .click();
      await page
        .getByRole("textbox", { name: "Nome", exact: true })
        .fill("Cliente revisado");
      await page.getByRole("button", { name: "Salvar cadastro" }).click();
      await expect(
        page.getByText("Cliente revisado", { exact: true }),
      ).toBeVisible();
      await page
        .getByRole("button", { name: "Excluir Cliente revisado", exact: true })
        .click();
      await page
        .getByRole("dialog")
        .getByRole("button", { name: "Voltar", exact: true })
        .click();
      await expect(
        page.getByText("Cliente revisado", { exact: true }),
      ).toBeVisible();
      await page
        .getByRole("button", { name: "Excluir Cliente revisado", exact: true })
        .click();
      await page
        .getByRole("dialog")
        .getByRole("button", { name: "Confirmar exclusão", exact: true })
        .click();
      await expect(
        page.getByText("Cliente revisado", { exact: true }),
      ).toHaveCount(0);
      await page.getByRole("button", { name: "Mais", exact: true }).click();
      await page.getByRole("link", { name: "Serviços", exact: true }).click();
      await page
        .getByRole("button", {
          name: "Excluir Atendimento personalizado",
          exact: true,
        })
        .click();
      await page
        .getByRole("dialog")
        .getByRole("button", { name: "Confirmar exclusão", exact: true })
        .click();
      await expect(page.getByText("Atendimento personalizado", { exact: true })).toHaveCount(0);
      await page.getByRole("link", { name: "Agenda", exact: true }).click();
      await expect(page.locator(".mobile-agenda")).toBeVisible();
      const sample = process.env.GL_EXPANSION_REVIEW ? page.locator(".ma-event").filter({hasText:"Marina de teste"}) : page.locator(".ma-event");
      await sample.first().click();
      await expect(
        page.getByRole("dialog", { name: "Detalhes do atendimento" }),
      ).toBeVisible();
      await expect(
        page.getByRole("dialog").getByText("Sem recebimento", { exact: true }),
      ).toBeVisible();
      if (shots)
        await page.screenshot({
          path: join(shots, "agenda-mobile.png"),
          animations: "disabled",
        });
      await page
        .getByRole("button", { name: "Fechar atendimento", exact: true })
        .click();
      await page.getByRole("link", { name: "Financeiro", exact: true }).click();
      await expect(
        page.getByRole("heading", { name: "Evolução do período" }),
      ).toBeVisible();
      await expect(page.locator(".trend-fill.revenue")).toHaveCount(1);
      if (shots)
        await page.screenshot({
          path: join(shots, "financeiro-mobile.png"),
          animations: "disabled",
        });
      await page.setViewportSize({ width: 1366, height: 900 });
      if (shots)
        await page.screenshot({
          path: join(shots, "financeiro-desktop.png"),
          animations: "disabled",
        });
    }
    if (i && process.env.GL_EXPANSION_REVIEW) {
      await page.goto(base + "/agenda");
      await page.getByRole("button", { name: "Mensal", exact: true }).click();
      if (shots)
        await page.screenshot({
          path: join(shots, "agenda-mensal-desktop.png"),
          animations: "disabled",
        });
      await page.getByRole("button", { name: "Semanal", exact: true }).click();
      if (shots)
        await page.screenshot({
          path: join(shots, "agenda-semanal-desktop.png"),
          animations: "disabled",
        });
      await page.locator(".week-event").filter({hasText:"Marina de teste"}).first().click();
      const appointment = page.getByRole("dialog", {
        name: "Detalhes do atendimento",
      });
      await appointment
        .getByText("Remarcar atendimento", { exact: true })
        .click();
      const newStart = date + "T15:00";
      await appointment.getByLabel("Novo horário").fill(newStart);
      await appointment
        .getByRole("button", { name: "Salvar novo horário" })
        .click();
      await expect(appointment.getByText(/15:00–/)).toBeVisible();
      await appointment
        .getByRole("button", { name: "Fechar atendimento" })
        .click();
      await page.getByText("Gerenciar profissionais", { exact: true }).click();
      await page.getByLabel("Nome do profissional").fill("Ana de teste");
      await page.getByRole("button", { name: "Cadastrar profissional" }).click();
      await expect(page.getByLabel("Filtrar por profissional").locator("option").filter({ hasText: "Ana de teste" })).toHaveCount(1);
      await page.getByRole("button", { name: "Mensal", exact: true }).click();
      const moved = page.locator(".calendar-event").filter({ hasText: "15:00" }).first();
      const targetDay = page.locator(".calendar-cell:not(.outside):not(.calendar-closed):not(:has(.calendar-event))").first();
      const dateLabel = await targetDay.getByRole("button", { name: /^Selecionar / }).getAttribute("aria-label");
      await moved.dragTo(targetDay.getByRole("button", { name: /^Selecionar / }));
      await targetDay.locator(".calendar-event").filter({hasText:"15:00"}).click();
      await appointment.getByText("Remarcar atendimento",{exact:true}).click();
      await appointment.getByLabel("Profissional").selectOption({ label: "Ana de teste" });
      await appointment.getByRole("button", { name: "Salvar novo horário" }).click();
      await expect(appointment.getByText(/15:00–/)).toBeVisible();
      await appointment.getByRole("button", { name: "Fechar atendimento" }).click();
      await page.getByLabel("Filtrar por profissional").selectOption({ label: "Ana de teste" });
      const destination = page.locator(".calendar-cell").filter({ has: page.getByRole("button", { name: dateLabel, exact: true }) });
      await expect(destination.locator(".calendar-event").filter({ hasText: "Ana de teste" })).toHaveCount(1);
      if (shots) await page.screenshot({ path: join(shots, "agenda-profissionais.png"), animations: "disabled" });
      await destination.locator(".calendar-event").filter({hasText:"Ana de teste"}).click();
      await appointment.evaluate(panel => { panel.scrollTop = 0; });
      if (shots) await appointment.screenshot({path: join(shots, "atendimento-detalhes.png")});
      await appointment.getByRole("button",{name:"Desmarcar atendimento"}).click();
      const confirmCancel = page.getByRole("dialog",{name:"Desmarcar atendimento",exact:true});
      if (shots) await confirmCancel.screenshot({path: join(shots, "confirmar-desmarcacao.png")});
      await confirmCancel.getByRole("button",{name:"Confirmar desmarcação"}).click();
      await expect(appointment.locator(".badge-line")).toContainText("Cancelado");
      await appointment.getByRole("button",{name:"Excluir registro incorreto"}).click();
      await page.getByRole("button",{name:"Confirmar exclusão",exact:true}).click();
      await expect(destination.locator(".calendar-event").filter({hasText:"Ana de teste"})).toHaveCount(0);
      await page.goto(base + "/financeiro");
      await page.getByRole("button", { name: "Saldo acumulado", exact: true }).click();
      await expect(page.getByRole("img", { name: "Gráfico do saldo acumulado" })).toBeVisible();
      await page.getByText("Distribuição de recebíveis", { exact: true }).click();
      await expect(page.getByText("Vencem hoje", { exact: true })).toBeVisible();
      if (shots) await page.locator(".finance-module-grid").screenshot({ path: join(shots, "saldo-acumulado.png"), animations: "disabled" });
      await page.locator(".view-tabs").getByRole("link", { name: "Planejamento", exact: true }).click();
      await expect(page.getByRole("heading", { name: "Projeção financeira" })).toBeVisible();
      if (shots) await page.screenshot({ path: join(shots, "planejamento.png"), animations: "disabled" });
      await page.goto(base + "/vendas");
      if (process.env.GL_OVERVIEW_FIXTURES) {
        await page.getByRole("button", { name: "Nova venda", exact: true }).click();
        const saleForm = page.getByRole("dialog", { name: "Nova venda" });
        await saleForm.getByRole("button", { name: "Produto", exact: true }).click();
        await page.getByRole("button", { name: "Óleo de teste (un)", exact: true }).click();
        await saleForm.getByLabel("Quantidade", { exact: true }).fill("2");
        await expect(saleForm.locator(".cart-totals strong")).toContainText(/51,80/);
        await saleForm.getByLabel("Desconto em reais").fill("5,00");
        await expect(saleForm.locator(".cart-totals strong")).toContainText(/46,80/);
        if (shots) await page.screenshot({ path: join(shots, "nova-venda.png"), animations: "disabled" });
        await saleForm.getByRole("button", { name: "Fechar formulário" }).click();
      }
      await page.locator(".ledger-row").filter({ hasText: "Venda de teste" }).first().click();
      await page.locator("summary").filter({hasText:"Cancelar venda completa"}).click();
      if (shots) await page.screenshot({ path: join(shots, "cancelamento-venda.png"), animations: "disabled" });
      await page.getByRole("button", { name: "Confirmar cancelamento" }).click();
      await expect(page.locator(".finance-record").getByText(/· Cancelada/).first()).toBeVisible();
      await page.getByRole("button", { name: "Fechar formulário" }).click();
      for (const [path, title] of [
        ["clientes", "Clientes"],
        ["servicos", "Serviços"],
        ["estoque", "Estoque"],
        ["vendas", "Vendas de produtos"],
        ["configuracoes", "Configurações"],
      ]) {
        await page.goto(base + "/" + path);
        await expect(
          page.getByRole("heading", { name: title, exact: true }),
        ).toBeVisible();
        if (path === "estoque") {
          const history = page.locator("details").filter({has: page.locator("summary").filter({hasText:"Histórico de movimentações"})}).last();
          await history.locator("summary").click();
          await expect(history).toHaveAttribute("open", "");
          if (shots) await history.screenshot({path:join(shots,"estoque-historico-aberto.png")});
          await history.locator("summary").press("Enter");
          await expect(history).not.toHaveAttribute("open", "");
          if (shots) await history.screenshot({path:join(shots,"estoque-historico-fechado.png")});
        }
        for (const width of [320, 360, 390, 430, 768, 1024, 1366, 1440, 1920]) {
          await page.setViewportSize({ width, height: heights[width] ?? 900 });
          if (
            await page.evaluate(
              () => document.documentElement.scrollWidth > innerWidth + 1,
            )
          )
            throw Error(title + " excedeu " + width + " px");
          const clipped = await page.locator("main button:visible").evaluateAll(buttons => buttons.filter(b =>
            !b.closest(".calendar") && (b.scrollWidth > b.clientWidth + 2 || b.scrollHeight > b.clientHeight + 2)
          ).map(b => b.getAttribute("aria-label") || b.innerText));
          if (clipped.length) throw Error(title + " a " + width + " px: conteúdo cortado em " + clipped.join(", "));
          if (path === "estoque" && width === 390) {
            await page.getByRole("button",{name:"Filtros",exact:true}).click();
            const filters = page.getByRole("dialog",{name:"Filtrar produtos"});
            await filters.getByLabel("Situação").selectOption("Sem estoque");
            await filters.getByRole("button",{name:"Ver produtos"}).click();
            await expect(page.locator(".inventory-card")).toHaveCount(1);
            await page.getByRole("button",{name:/Filtros/}).click();
            await filters.getByLabel("Situação").selectOption("");
            await filters.getByRole("button",{name:"Ver produtos"}).click();
          }
          if (shots && [390, 1366].includes(width))
            await page.screenshot({
              path: join(
                shots,
                path + (width === 390 ? "-mobile.png" : "-desktop.png"),
              ),
              animations: "disabled",
            });
        }
      }
      if (shots) {
        await page.setViewportSize({ width: 390, height: 844 });
        await page.getByRole("link", { name: /^Aparência/ }).click();
        await expect(page.getByRole("heading", { name: "Aparência", exact: true })).toBeVisible();
        await expect(page.getByRole("region", { name: "Galeria de temas" })).toBeVisible();
        await page.screenshot({ path: join(shots, "identidade-mobile.png"), animations: "disabled" });
        await page.getByRole("link", { name: "Todas as configurações" }).click();
      }
      await page.getByRole("link", { name: /Cadastros e sugestões/ }).click();
      await page
        .getByText("Categorias compartilhadas", { exact: true })
        .click();
      await page
        .getByLabel("Nome da categoria", { exact: true })
        .fill("Cuidados faciais");
      await page.getByRole("button", { name: "Adicionar categoria" }).click();
      await expect(
        page.getByText("Cuidados faciais", { exact: true }),
      ).toBeVisible();
      await page.reload();
      await page
        .getByText("Categorias compartilhadas", { exact: true })
        .click();
      await expect(
        page.getByText("Cuidados faciais", { exact: true }),
      ).toBeVisible();
    }
    await openAccount();
    if (await page.evaluate(() => innerWidth < 768))
      await expect(page.locator(".account-nav-toggle")).toBeHidden();
    await page.getByRole("dialog", { name: "Minha conta" }).getByText("Sair da conta").click();
    await expect(page.getByRole("heading", { name: "Entrar" })).toBeVisible();
    await page.goto(base + "/agenda");
    await expect(page.getByRole("heading", {name:"Entrar",exact:true})).toBeVisible();
    await expect(page.locator(".desktop-nav")).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "Loja " + i })).toHaveCount(
      0,
    );
  }
  if (!commercialClient && !process.env.GL_MOBILE_AGENDA_REVIEW && !process.env.GL_ACCESS_REVIEW) console.log(
    "Edge · autenticação simulada, sessão persistente, logout, leitor, recarga offline e troca de conta aprovados.",
  );
} finally {
  await browser?.close();
  server.kill();
  const path = realpathSync(output);
  if (
    dirname(path) === temp &&
    basename(path).startsWith("gestao-local-cloud-test-")
  )
    rmSync(path, { recursive: true, force: true });
}
