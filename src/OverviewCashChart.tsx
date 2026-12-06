import { useId, useMemo, useState } from "react";
import { ArrowUpRight, ChartNoAxesCombined } from "lucide-react";
import { NavLink } from "react-router-dom";
import { money, today } from "./domain";
import type { Entity } from "./cloud-sync";

function utc(date: string) {
  return new Date(date + "T12:00:00Z");
}
export function offsetDate(date: string, days: number) {
  const d = utc(date);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
const dayLabel = (date: string) =>
  utc(date).toLocaleDateString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    timeZone: "UTC",
  });
const monthLabel = (date: string) =>
  utc(date).toLocaleDateString("pt-BR", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
const outflows = ["bills", "retirada", "prolabore"];
export const cashDirection = (source?: string) => outflows.includes(source ?? "") ? -1 : 1;
export function cashBuckets(records: Entity[], end: string, days: number) {
  const from = offsetDate(end, 1 - days),
    count = days <= 7 ? days : 6;
  const boundaries = Array.from({ length: count + 1 }, (_, i) =>
    offsetDate(from, Math.floor((i * days) / count)),
  );
  const points = boundaries.slice(0, -1).map((start, i) => ({
    start,
    end: offsetDate(boundaries[i + 1], -1),
    income: 0,
    outcome: 0,
  }));
  for (const { collection, body } of records) {
    if (collection !== "entries" || !body?.date) continue;
    const date = body.date.slice(0, 10);
    const point = points.find((p) => date >= p.start && date <= p.end);
    if (point)
      point[outflows.includes(body.source ?? "") ? "outcome" : "income"] +=
        body.amount ?? 0;
  }
  return points;
}
const width = 616,
  height = 191;
const chartX = (index: number, count: number) =>
  ((index + 0.5) * width) / count;
function line(values: number[], min: number, max: number) {
  const coords = values.map((val, i) => [
    chartX(i, values.length),
    (height * (max - val)) / (max - min),
  ]);
  return coords
    .map(([x, y], i) => {
      if (i === 0) return "M" + x + "," + y;
      return "L" + x + "," + y;
    })
    .join(" ");
}
export default function OverviewCashChart({
  records,
  range,
  overviewRange,
  cumulative = false,
}: {
  records: Entity[];
  range?: { from: string; to: string };
  overviewRange?: { from: string; to: string };
  cumulative?: boolean;
}) {
  const todayDate = today(),
    [days, setDays] = useState<number>(),
    [selected, setSelected] = useState<number>();
  const gradient = useId();
  const selectedRange = range ?? (days === undefined ? overviewRange : undefined);
  const end = selectedRange?.to ?? todayDate;
  const period = selectedRange
    ? Math.round(
        (utc(selectedRange.to).getTime() - utc(selectedRange.from).getTime()) / 86400000,
      ) + 1
    : (days ?? 30);
  const series = useMemo(
    () => cashBuckets(records, end, period),
    [records, end, period],
  );
  const totals = series.reduce(
    (acc, p) => ({
      income: acc.income + p.income,
      outcome: acc.outcome + p.outcome,
    }),
    { income: 0, outcome: 0 },
  );
  const current = selected === undefined ? undefined : series[selected];
  const opening = cumulative && range
    ? records.reduce((sum, { collection, body }) => {
        if (collection !== "entries" || !body?.date || body.date.slice(0, 10) >= range.from) return sum;
        return sum + cashDirection(body.source) * (body.amount ?? 0);
      }, 0)
    : 0;
  let balance = opening;
  const balances = cumulative ? series.map((p) => (balance += p.income - p.outcome)) : [];
  const values = cumulative ? [opening, ...balances] : series.flatMap((p) => [p.income, p.outcome]);
  const hasData = values.some(Boolean) || (cumulative && series.some((p) => p.income || p.outcome));
  const raw = Math.max(1, ...values.map(Math.abs));
  const step = 10 ** Math.floor(Math.log10(raw / 3));
  const max = Math.ceil(raw / (step * 3)) * step * 3,
    min = values.some((n) => n < 0) ? -max : 0;
  const income = line(
      cumulative ? balances : series.map((p) => p.income),
      min,
      max,
    ),
    outcome = line(
      series.map((p) => p.outcome),
      min,
      max,
    );
  const zero = (height * max) / (max - min);
  const axis = Intl.NumberFormat("pt-BR", {
    notation: "compact",
    maximumFractionDigits: 1,
  });
  return (
    <section className="overview-card overview-chart">
      <div className="overview-card-head">
        <div>
          <h2>{cumulative ? "Saldo acumulado de caixa" : "Movimento de caixa"}</h2>
          <p>{cumulative ? "Saldo anterior e movimentações confirmadas" : "Entradas e saídas registradas"}</p>
        </div>
        {!range && (
          <NavLink
            className="overview-icon-link"
            to="/financeiro"
            aria-label="Abrir Financeiro"
          >
            <ArrowUpRight size={17} />
          </NavLink>
        )}
      </div>
      <div className="overview-chart-summary">
        <div>
          <span>
            {current
              ? monthLabel(current.start) +
                (current.start !== current.end
                  ? " a " + monthLabel(current.end)
                  : "")
              : cumulative ? "Saldo final" : "Saldo do período"}
          </span>
          <strong>
            {money(
              cumulative ? balances[selected ?? balances.length - 1] ?? opening : current
                ? current.income - current.outcome
                : totals.income - totals.outcome,
            )}
          </strong>
        </div>
        {!range && (
          <label className="overview-select">
            <span className="sr-only">Período do caixa</span>
            <select
              value={days ?? 0}
              onChange={(e) => {
                setDays(Number(e.target.value) || undefined);
                setSelected(undefined);
              }}
            >
              <option value={0}>Do painel</option>
              <option value={7}>7 dias</option>
              <option value={30}>30 dias</option>
              <option value={90}>90 dias</option>
            </select>
          </label>
        )}
      </div>
      {hasData ? (
        <div className="overview-chart-content">
          <div className="chart-axis" aria-hidden="true">
            {[max, max - (max - min) / 3, max - (2 * (max - min)) / 3, min].map(
              (value) => (
                <span key={value}>{axis.format(value / 100)}</span>
              ),
            )}
          </div>
          <div className="chart-stage">
            <div className="chart-canvas">
              <svg
                viewBox={`0 0 ${width} ${height}`}
                preserveAspectRatio="none"
                role="img"
                aria-label={cumulative ? "Gráfico do saldo acumulado" : "Gráfico de entradas e saídas no período"}
              >
                <defs>
                  <linearGradient id={gradient} x1="0" y1="0" x2="0" y2="1">
                    <stop
                      offset="0%"
                      stopColor="var(--overview-gold)"
                      stopOpacity=".31"
                    />
                    <stop
                      offset="100%"
                      stopColor="var(--overview-gold)"
                      stopOpacity=".025"
                    />
                  </linearGradient>
                </defs>
                {[0, height / 3, (2 * height) / 3, height].map((y) => (
                  <line
                    key={y}
                    x1="0"
                    x2={width}
                    y1={y}
                    y2={y}
                    className="chart-rule"
                  />
                ))}
                <path
                  d={
                    income +
                    " L" +
                    chartX(series.length - 1, series.length) +
                    "," +
                    zero +
                    " L" +
                    chartX(0, series.length) +
                    "," +
                    zero +
                    " Z"
                  }
                  fill={"url(#" + gradient + ")"}
                />
                <path d={income} className="chart-income" />
                {!cumulative && <path d={outcome} className="chart-outcome" />}
                {cumulative && balances.length === 1 && (
                  <circle cx={chartX(0, 1)} cy={(height * (max - balances[0])) / (max - min)} r={5} fill="var(--overview-gold)" />
                )}
                {current && selected !== undefined && (
                  <line
                    x1={chartX(selected, series.length)}
                    x2={chartX(selected, series.length)}
                    y1="0"
                    y2={height}
                    className="chart-marker"
                  />
                )}
              </svg>
            </div>
            <div className="chart-days">
              {series.map((p, i) => (
                <button
                  key={p.start}
                  type="button"
                  aria-pressed={selected === i}
                  aria-label={
                    cumulative ? monthLabel(p.end) + ", saldo " + money(balances[i]) :
                      monthLabel(p.start) + ", entradas " + money(p.income) + ", saídas " + money(p.outcome)
                  }
                  onClick={() => setSelected(selected === i ? undefined : i)}
                >
                  {dayLabel(cumulative ? p.end : p.start)}
                </button>
              ))}
            </div>
          </div>
        </div>
      ) : (
        <div className="overview-chart-empty">
          <ChartNoAxesCombined size={27} />
          <span>Sem movimentações neste período</span>
        </div>
      )}
      {cumulative ? (
        <div className="overview-chart-legend">
          <div><i /><span>Saldo inicial</span><strong>{money(opening)}</strong></div>
          <div><i /><span>Variação no período</span><strong>{money(totals.income - totals.outcome)}</strong></div>
        </div>
      ) : <div className="overview-chart-legend">
        <div>
          <i />
          <span>Entradas</span>
          <strong>{money(current?.income ?? totals.income)}</strong>
        </div>
        <div>
          <i />
          <span>Saídas</span>
          <strong>{money(current?.outcome ?? totals.outcome)}</strong>
        </div>
      </div>}
    </section>
  );
}
