import FinanceTrends from "./FinanceTrends";
import { useState } from "react";
import { money, today } from "./domain";
import { project, type Flow } from "./planning";
import type { Entity } from "./cloud-sync";
import type { ReportRow } from "./report";
export function cloudReport(
  records: Entity[],
  from: string,
  to: string,
  cash: number,
) {
  const within = (d?: string) =>
    Boolean(d && d.slice(0, 10) >= from && d.slice(0, 10) <= to);
  let revenue = 0,
    cost = 0,
    expenses = 0,
    goal = 0,
    reserve = 0,
    flow = 0,
    overdue = 0;
  const obligations: Flow[] = [];
  for (const { collection, body: b, id } of records) {
    if (!b) continue;
    if (collection === "sales") {
      if (within(b.date)) {
        revenue += b.historicalAmount ?? b.amount ?? 0;
        cost += b.cost ?? 0;
      }
      for (const a of b.adjustments ?? [])
        if (within(a.date)) {
          revenue += a.revenue;
          cost += a.cost;
        }
    }
    if (
      collection === "bookings" &&
      b.status === "Concluído" &&
      within(b.start ?? b.date)
    ) {
      revenue += b.amount ?? 0;
      cost += b.materialCost ?? 0;
    }
    if (
      collection === "bills" &&
      !b.stockPurchase &&
      !b.item &&
      within(b.date ?? b.due)
    )
      expenses += b.amount ?? 0;
    if (collection === "entries" && within(b.date))
      flow +=
        (["bills", "prolabore", "retirada"].includes(b.source ?? "") ? -1 : 1) *
        (b.amount ?? 0);
    if (collection === "register" && b.state === "active") {
      if (b.kind === "goal" && within(b.date)) goal += b.amount ?? 0;
      if (b.kind === "reserve") reserve = b.amount ?? 0;
      if (b.kind === "plan" && b.date)
        obligations.push({
          date: b.date,
          label: b.description ?? id,
          kind: "Simulação",
          amount: -(b.amount ?? 0),
        });
    }
    if (["bills", "sales", "bookings"].includes(collection)) {
      const date = (b.due ?? b.start ?? b.date ?? today()).slice(0, 10);
      const amount =
        ((["Cancelado", "Arquivado", "Não compareceu"].includes(b.status ?? "")
          ? 0
          : (b.amount ?? 0)) -
          (b.paid ?? 0)) *
        (collection === "bills" ? -1 : 1);
      if (collection === "sales" && b.parts?.length && amount > 0) {
        let received = b.paid ?? 0,
          remaining = amount;
        for (const p of b.parts) {
          const used = Math.min(received, p.amount);
          received -= used;
          const open = Math.min(remaining, p.amount - used);
          if (open > 0)
            obligations.push({
              date: p.date,
              label: b.name ?? id,
              kind: "A receber",
              amount: open,
            });
          remaining -= open;
        }
        if (remaining > 0)
          obligations.push({
            date,
            label: b.name ?? id,
            kind: "A receber",
            amount: remaining,
          });
      } else if (amount) {
        obligations.push({
          date,
          label: b.name ?? id,
          kind:
            collection === "bills"
              ? "A pagar"
              : amount < 0
                ? "Crédito"
                : "A receber",
          amount,
        });
        if (collection === "bills" && date < today() && amount < 0)
          overdue -= amount;
      }
    }
  }
  const gross = revenue - cost;
  const rows: ReportRow[] = [
    ["Receita no período", money(revenue)],
    ["Custo histórico no período", money(cost)],
    ["Lucro bruto", money(gross)],
    [
      "Margem bruta",
      revenue ? ((100 * gross) / revenue).toFixed(2) + "%" : "—",
    ],
    ["Despesas por competência", money(expenses)],
    ["Resultado antes de pró-labore", money(gross - expenses)],
    ["Movimentação líquida de caixa no período", money(flow)],
    ["Meta no período", money(goal)],
    ["Contas a pagar vencidas hoje", money(overdue)],
    ["Caixa confirmado hoje", money(cash)],
  ];
  return {
    rows,
    revenue,
    expenses,
    flow,
    obligations,
    projection: project(cash, today(), to, reserve, obligations),
  };
}
export function financeSeries(records: Entity[], from: string, to: string) {
  if (!from || !to || from > to) return [];
  const start = new Date(from.slice(0, 7) + "-01T12:00:00Z"),
    end = new Date(to.slice(0, 7) + "-01T12:00:00Z");
  const monthCount =
    (end.getUTCFullYear() - start.getUTCFullYear()) * 12 +
    end.getUTCMonth() -
    start.getUTCMonth() +
    1;
  if (!Number.isFinite(monthCount) || monthCount < 1) return [];
  if (monthCount > 12) {
    const { revenue, expenses, flow } = cloudReport(records, from, to, 0);
    return [{ label: "Período completo", revenue, expenses, flow }];
  }
  return Array.from({ length: monthCount }, (_, i) => {
    const current = new Date(
      Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + i, 1),
    );
    const last = new Date(
      Date.UTC(current.getUTCFullYear(), current.getUTCMonth() + 1, 0),
    );
    const monthStart = current.toISOString().slice(0, 10),
      monthEnd = last.toISOString().slice(0, 10);
    const { revenue, expenses, flow } = cloudReport(
      records,
      from > monthStart ? from : monthStart,
      to < monthEnd ? to : monthEnd,
      0,
    );
    return {
      label: current.toLocaleDateString("pt-BR", {
        month: "short",
        year: "numeric",
        timeZone: "UTC",
      }),
      revenue,
      expenses,
      flow,
    };
  });
}
export default function CloudReport({
  records,
  cash,
}: {
  records: Entity[];
  cash: number;
}) {
  const now = today(),
    [from, start] = useState(now.slice(0, 7) + "-01"),
    [to, end] = useState(now),
    [error, notify] = useState("");
  const valid = Boolean(from && to && from <= to);
  const { rows, projection, obligations } = cloudReport(
    records,
    from,
    to,
    cash,
  );
  async function download(fmt: "PDF" | "CSV" | "Excel") {
    try {
      const identity = records.find((r) => r.collection === "identity")?.body;
      const { exportRows } = await import("./report");
      const blob = await exportRows(
        fmt,
        {
          name: identity?.name ?? "Gestão Local",
          accent: identity?.accent,
          logo: identity?.logo ?? undefined,
        },
        from + " a " + to,
        rows,
      );
      const url = URL.createObjectURL(blob),
        a = document.createElement("a");
      a.href = url;
      a.download =
        "gestao-local-financeiro." +
        { Excel: "xlsx", PDF: "pdf", CSV: "csv" }[fmt];
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 3000);
    } catch (err) {
      notify(String(err));
    }
  }
  return (
    <details open>
      <summary>Indicadores, fechamento e projeção</summary>
      <div className="report-filters">
        <label>
          Início do período
          <input
            type="date"
            value={from}
            onChange={(e) => start(e.target.value)}
          />
        </label>
        <label>
          Fim do período
          <input type="date" value={to} onChange={(e) => end(e.target.value)} />
        </label>
      </div>
      <div className="segmented report-period">
        <button
          type="button"
          className="secondary"
          onClick={() => {
            start(now.slice(0, 7) + "-01");
            end(now);
          }}
        >
          Este mês
        </button>
        <button
          type="button"
          className="secondary"
          onClick={() => {
            const date = new Date(now + "T12:00:00Z");
            date.setUTCDate(1);
            date.setUTCMonth(date.getUTCMonth() - 2);
            start(date.toISOString().slice(0, 10));
            end(now);
          }}
        >
          Últimos 3 meses
        </button>
      </div>
      {valid ? (
        <>
          <FinanceTrends
            series={financeSeries(records, from, to)}
            receivable={obligations
              .filter(
                (o) => o.kind === "A receber" && o.date >= from && o.date <= to,
              )
              .reduce((s, o) => s + o.amount, 0)}
            payable={
              -obligations
                .filter(
                  (o) => o.kind === "A pagar" && o.date >= from && o.date <= to,
                )
                .reduce((s, o) => s + o.amount, 0)
            }
          />
          <details className="report-table">
            <summary>Detalhes e exportação</summary>
            <table>
              <tbody>
                {rows.map(([label, value]) => (
                  <tr key={label}>
                    <th>{label}</th>
                    <td>{value}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {to >= now && (
              <>
                <h3>Projeção a partir de hoje</h3>
                {projection.map((p) => (
                  <p key={p.date}>
                    {p.date} · {money(p.projected)} · Cenário conservador{" "}
                    {money(p.conservative)} · {p.level}
                  </p>
                ))}
              </>
            )}
            {(["CSV", "Excel", "PDF"] as const).map((fmt) => (
              <button key={fmt} onClick={() => download(fmt)}>
                Exportar {fmt}
              </button>
            ))}
          </details>
        </>
      ) : (
        <p>Revise o intervalo de datas.</p>
      )}
      <p role="status">{error}</p>
    </details>
  );
}
