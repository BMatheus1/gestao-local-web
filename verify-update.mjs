import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { resolve, sep, extname } from "node:path";
import { once } from "node:events";
import { chromium, expect } from "@playwright/test";
const root = resolve("dist-demo");
let version = 1;
const types = {
  ".js": "text/javascript",
  ".html": "text/html",
  ".css": "text/css",
  ".svg": "image/svg+xml",
  ".webmanifest": "application/manifest+json",
};
const server = createServer(async (req, res) => {
  try {
    const path = new URL(req.url, "http://localhost").pathname;
    const name = resolve(root, "." + (extname(path) ? path : "/index.html"));
    if (!name.startsWith(root + sep)) {
      res.writeHead(403).end();
      return;
    }
    const data = await readFile(name);
    res.writeHead(200, {
      "Content-Type": types[extname(name)] ?? "application/octet-stream",
      "Cache-Control": "no-store",
    });
    res.end(
      path === "/sw.js"
        ? Buffer.concat([data, Buffer.from("\n// versão simulada " + version)])
        : data,
    );
  } catch {
    res.writeHead(404).end();
  }
});
server.listen(0, "127.0.0.1");
await once(server, "listening");
const browser = await chromium.launch({ channel: "msedge" });
try {
  const page = await browser.newPage();
  await page.goto(
    "http://127.0.0.1:" + server.address().port + "/configuracoes",
  );
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await page.reload();
  const input = page.getByLabel("Nome do estabelecimento");
  await input.fill("Estabelecimento sintético");
  await page.getByText("Salvar identidade", { exact: true }).click();
  await expect(
    page.getByText("Identidade salva neste dispositivo."),
  ).toBeVisible();
  await input.fill("Rascunho em aberto");
  version = 2;
  await page.evaluate(async () => {
    await (await navigator.serviceWorker.ready).update();
  });
  const update = page.getByRole("button", { name: "Aplicar atualização" });
  await expect(update).toBeVisible();
  await expect(input).toHaveValue("Rascunho em aberto");
  page.once("dialog", (d) => d.dismiss());
  await update.click();
  await expect(input).toHaveValue("Rascunho em aberto");
  page.once("dialog", (d) => d.accept());
  await Promise.all([page.waitForEvent("load"), update.click()]);
  await expect(input).toHaveValue("Estabelecimento sintético");
  console.log(
    "Atualização PWA no Edge: aviso, recusa, aplicação e persistência verificadas.",
  );
} finally {
  await browser.close();
  server.close();
}
