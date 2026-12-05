import { chromium, expect } from "@playwright/test";
import { spawn, execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { mkdtempSync, realpathSync, rmSync } from "node:fs";
import { join, dirname, basename } from "node:path";
import { once } from "node:events";
import { randomUUID } from "node:crypto";
const port = 46383,
  base = "http://127.0.0.1:" + port;
const temp = realpathSync(tmpdir()),
  output = mkdtempSync(join(temp, "gestao-local-cloud-test-"));
execFileSync(
  process.execPath,
  ["node_modules/vite/bin/vite.js", "build", "--outDir", output],
  {
    stdio: "pipe",
    windowsHide: true,
    env: {
      ...process.env,
      VITE_SUPABASE_URL: "https://glteste.supabase.co",
      VITE_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_teste",
      VITE_GOOGLE_DRIVE_CLIENT_ID: "",
    },
  },
);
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
  let active = 0;
  await ctx.routeWebSocket("**/realtime/**", (socket) => {
    socket.close();
  });
  await ctx.route("https://glteste.supabase.co/**", async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith("/token")) {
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
    if (url.pathname.endsWith("gl_membership"))
      return route.fulfill({
        json: [
          {
            workspace: workspaces[active],
            role: "reader",
            gl_workspace: { name: "Loja " + active },
          },
        ],
      });
    if (url.pathname.endsWith("gl_record")) return route.fulfill({ json: [] });
    if (url.pathname.endsWith("logout")) return route.fulfill({ status: 204 });
    return route.fulfill({
      status: 400,
      json: { error: "endpoint inesperado" },
    });
  });
  await page.goto(base);
  for (const [i, email] of ["a@example.test", "b@example.test"].entries()) {
    await page.getByLabel("E-mail").fill(email);
    await page.getByLabel("Senha", { exact: true }).fill("senha-ficticia");
    await page.getByRole("button", { name: "Entrar com senha" }).click();
    await expect(
      page.getByRole("heading", { name: "Loja " + i }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Registrar operação" }),
    ).toHaveCount(0);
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
    await page.getByText("Sair ou trocar de conta").click();
    await expect(page.getByRole("heading", { name: "Entrar" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Loja " + i })).toHaveCount(
      0,
    );
  }
  console.log(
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
