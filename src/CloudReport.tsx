import { FileDown } from "lucide-react";
import { WalletCards } from "lucide-react";
import OverviewCashChart, { cashDirection, offsetDate } from "./OverviewCashChart";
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
    }
    if (
      collection === "bills" &&
      b.status !== "Cancelado" &&
      !b.stockPurchase &&
      !b.item &&
      within(b.date ?? b.due)
    )
      expenses += b.amount ?? 0;
    if (collection === "bookings" && within(b.materialDate ?? b.start ?? b.date)) cost += b.materialCost ?? 0;
    if (collection === "register" && b.kind === "materialCorrection" && within(b.date)) cost += b.cost ?? 0;
    if (collection === "moves" && within(b.date)) cost += b.purchaseVariance ?? 0;
    if (collection === "entries" && within(b.date))
      flow += cashDirection(b.source) * (b.amount ?? 0);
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
              ? (amount > 0 ? "A receber" : "A pagar")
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
  range,
  onRange,
}: {
  records: Entity[];
  cash: number;
  range: { from: string; to: string };
  onRange: (range: { from: string; to: string }) => void;
}) {
  const { from, to } = range;
  const now = today(),
    [error, notify] = useState(""),
    [cumulative, showCumulative] = useState(false);
  const monthStart = now.slice(0, 7) + "-01";
  const lastMonthEnd = offsetDate(monthStart, -1);
  const threeMonthsStart = new Date(Date.UTC(Number(now.slice(0, 4)), Number(now.slice(5, 7)) - 3, 1))
    .toISOString().slice(0, 10);
  const presets = [
    ["Hoje", now, now],
    ["Últimos 7 dias", offsetDate(now, -6), now],
    ["Este mês", monthStart, now],
    ["Mês anterior", lastMonthEnd.slice(0, 7) + "-01", lastMonthEnd],
    ["Últimos 3 meses", threeMonthsStart, now],
    ["Este ano", now.slice(0, 4) + "-01-01", now],
  ] as const;
  const valid = Boolean(from && to && from <= to);
  const { rows, projection, obligations } = cloudReport(
    records,
    from,
    to,
    cash,
  );
  const receivables = obligations.filter((o) =>
    o.kind === "A receber" && o.date >= from && o.date <= to);
  const receivableTotals = receivables.reduce((totals, entry) => {
    totals[entry.date < now ? "overdue" : entry.date === now ? "today" : "upcoming"] += entry.amount;
    return totals;
  }, { overdue: 0, today: 0, upcoming: 0 });
  const byCategory = new Map<string, number>();
  for (const record of records) {
    const b = record.body,
      d = b?.date ?? b?.due;
    if (
      record.collection !== "bills" ||
      !b ||
      b.status === "Cancelado" ||
      b.stockPurchase ||
      b.item ||
      !d ||
      d < from ||
      d > to
    )
      continue;
    const label = b.category || "Sem categoria";
    byCategory.set(label, (byCategory.get(label) ?? 0) + (b.amount ?? 0));
  }
  const expensesByCategory = [...byCategory].sort((a, b) => b[1] - a[1]);
  const maxExpense = Math.max(
    1,
    ...expensesByCategory.map(([, value]) => value),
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
    <section className="finance-report" aria-label="Indicadores, fechamento e projeção">
      <div className="report-toolbar">
        <label>
          Período
          <select
            value={presets.find(([_, begin, finish]) => begin === from && finish === to)?.[0] ?? ""}
            onChange={(event) => {
              const choice = presets.find(([label]) => label === event.target.value);
              if (choice) onRange({ from: choice[1], to: choice[2] });
            }}
          >
            <option value="" disabled>Personalizado</option>
            {presets.map(([label]) => <option key={label}>{label}</option>)}
          </select>
        </label>
        <div className="report-filters">
        <label>
          Início do período
          <input
            type="date"
            value={from}
            onChange={(e) => onRange({ from: e.target.value, to })}
          />
        </label>
        <label>
          Fim do período
          <input type="date" value={to} onChange={(e) => onRange({ from, to: e.target.value })} />
        </label>
        </div>
      </div>
      {valid ? (
        <>
          <div className="segmented report-period" role="group" aria-label="Gráfico de caixa">
            <button className="secondary" aria-pressed={!cumulative} onClick={() => showCumulative(false)}>Entradas e saídas</button>
            <button className="secondary" aria-pressed={cumulative} onClick={() => showCumulative(true)}>Saldo acumulado</button>
          </div>
          <div className="finance-module-grid">
            <OverviewCashChart
              key={from + to + cumulative}
              cumulative={cumulative}
              records={records}
              range={{ from, to }}
            />
            <FinanceTrends
              series={financeSeries(records, from, to)}
              receivable={receivableTotals.overdue + receivableTotals.today + receivableTotals.upcoming}
              payable={
                -obligations
                  .filter(
                    (o) =>
                      o.kind === "A pagar" && o.date >= from && o.date <= to,
                  )
                  .reduce((s, o) => s + o.amount, 0)
              }
            />
          </div>
          <section className="overview-card report-categories">
            <div className="overview-card-head">
              <div>
                <h2>Despesas por categoria</h2>
                <p>Competência no período</p>
              </div>
            </div>
            {expensesByCategory.length ? (
              expensesByCategory.map(([label, value]) => (
                <div className="trend-row category-trend" key={label}>
                  <span>{label}</span>
                  <span className="trend-track">
                    <span
                      className="trend-fill expenses"
                      style={{ width: (value / maxExpense) * 100 + "%" }}
                    />
                  </span>
                  <strong>{money(value)}</strong>
                </div>
              ))
            ) : (
              <p className="empty-state">Nenhuma despesa nesse período.</p>
            )}
          </section>
          <details className="report-table">
            <summary><WalletCards size={17}/>Distribuição de recebíveis</summary>
            <dl className="module-facts">
              <div><dt>Vencidos</dt><dd>{money(receivableTotals.overdue)}</dd></div>
              <div><dt>Vencem hoje</dt><dd>{money(receivableTotals.today)}</dd></div>
              <div><dt>A vencer</dt><dd>{money(receivableTotals.upcoming)}</dd></div>
            </dl>
            {receivables.length === 0 ? <p>Sem recebíveis no período.</p> : (
              <ul>
                {[...receivables].sort((a, b) => a.date.localeCompare(b.date)).map((entry, i) => (
                  <li key={i}>{entry.date.split("-").reverse().join("/")} · {entry.label} · {money(entry.amount)}</li>
                ))}
              </ul>
            )}
          </details>
          <details className="report-table">
            <summary><FileDown size={17}/>Detalhes e exportação</summary>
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
                  <p
                    className={"forecast-status " + p.level.toLowerCase()}
                    key={p.date}
                  >
                    {p.date} · {money(p.projected)} · Cenário conservador{" "}
                    {money(p.conservative)} ·{" "}
                    {p.level === "Verde"
                      ? "Saldo dentro da reserva"
                      : p.level === "Amarelo"
                        ? "Atenção à reserva"
                        : "Risco de falta de caixa"}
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
    </section>
  );
}
