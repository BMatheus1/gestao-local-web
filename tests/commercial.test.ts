import { expect, it } from "vitest";
import { priceEstimate } from "../src/price-estimate";
import { notices } from "../src/notifications";
import { sessionAvailability } from "../src/CloudOffers";
import type { Entity } from "../src/cloud-sync";
import { themes, contrast, themeTokens } from "../src/themes";
it("separa markup, margem, taxas e arredondamento em centavos", () => {
  expect(priceEstimate(5000, 0, 0, 4000)).toMatchObject({
    suggested: 8333,
    profit: 3333,
    minimum: 5000,
  });
  expect(priceEstimate(5000, 500, 500, 4000)).toMatchObject({
    suggested: 10000,
    fees: 500,
    commissions: 500,
    profit: 4000,
    markup: 1,
    margin: 0.4,
  });
  expect(() => priceEstimate(5000, 1000, 1000, 8000)).toThrow("100%");
});
it("recalcula alertas sem duplicar aniversário sem ano nem cobrar conta paga", () => {
  const now = new Date("2028-02-29T12:00:00Z");
  const rows: Entity[] = [
    {
      collection: "names",
      revision: 1,
      id: "cli",
      body: { kind: "client", name: "Teste", birthday: "02-29" },
    },
    {
      collection: "bills",
      revision: 2,
      id: "conta",
      body: { amount: 8000, paid: 2000, due: "2028-02-28" },
    },
  ];
  const list = notices(rows, { birthdays: true }, 0, false, now);
  expect(list.map((x) => x.title)).toContain("Aniversário");
  expect(list.map((x) => x.title)).toContain("Conta a pagar vencida");
  expect(new Set(list.map((n) => n.id)).size).toBe(list.length);
  rows[1].body!.paid = 8000;
  expect(
    notices(rows, { birthdays: true }, 0, false, now).map((n) => n.id),
  ).toEqual(["birthday/cli/2028-02-29"]);
  expect(notices(rows, { birthdays: false }, 0, false, now)).toEqual([]);
});
it("deduz reservas e conclusões e libera desmarcações", () => {
  const sale: Entity = {
    collection: "sales",
    id: "pkg",
    revision: 1,
    body: {
      contract: {
        type: "package",
        name: "Pacote",
        lines: [{ item: "s", price: 3000, name: "Serviço", quantity: 4 }],
      },
    },
  };
  const bookings: Entity[] = ["Confirmado", "Cancelado", "Concluído"].map(
    (status, i) => ({
      collection: "bookings",
      id: String(i),
      revision: i,
      body: { contractId: "pkg", service: "s", status },
    }),
  );
  expect(sessionAvailability(sale, bookings)[0].free).toBe(2);
  sale.body!.contract!.together = true;
  expect(sessionAvailability(sale, bookings)[0].free).toBe(0);
});
it("mantém contraste no texto e nas ações de cada miniatura", () => {
  for (const p of themes) {
    const t = themeTokens({
      theme_id: p.id,
      primary: p.primary,
      secondary: p.secondary,
    });
    expect(contrast(t.text, t.surface)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(t.primary, t.surface)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(t.onAccent, t.primary)).toBeGreaterThanOrEqual(4.5);
  }
});
