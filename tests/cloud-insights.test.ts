import { expect, it } from "vitest";
import { financeSeries } from "../src/CloudReport";
import type { Entity } from "../src/cloud-sync";

it("separa competência e caixa por mês e mantém estornos e devoluções", () => {
  const records: Entity[] = [
    {
      id: "s",
      revision: 1,
      collection: "sales",
      body: {
        date: "2026-10-12",
        historicalAmount: 10000,
        amount: 8000,
        cost: 3000,
        adjustments: [{ date: "2026-11-03", revenue: -2000, cost: -400 }],
      },
    },
    {
      id: "b",
      revision: 2,
      collection: "bills",
      body: { date: "2026-10-14", amount: 4000 },
    },
    {
      id: "e",
      revision: 3,
      collection: "entries",
      body: { date: "2026-11-04", source: "sales", amount: 5000 },
    },
    {
      id: "p",
      revision: 4,
      collection: "entries",
      body: { date: "2026-11-06", source: "bills", amount: 2000 },
    },
  ];
  const series = financeSeries(records, "2026-10-01", "2026-11-06");
  expect(series).toMatchObject([
    { revenue: 10000, expenses: 4000, flow: 0 },
    { revenue: -2000, expenses: 0, flow: 3000 },
  ]);
  expect(financeSeries(records, "2026-12-01", "2026-11-06")).toEqual([]);
});
