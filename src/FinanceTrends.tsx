import { ArrowDownLeft, ArrowUpRight, Wallet, BarChart3 } from "lucide-react";
import { money } from "./domain";

export type FinancePoint = {
  label: string;
  revenue: number;
  expenses: number;
  flow: number;
};
export default function FinanceTrends({
  series,
  receivable,
  payable,
}: {
  series: FinancePoint[];
  receivable: number;
  payable: number;
}) {
  const ceiling = Math.max(
    1,
    ...series.flatMap((p) => [
      Math.abs(p.revenue),
      Math.abs(p.expenses),
      Math.abs(p.flow),
    ]),
  );
  const keys = [
    ["revenue", "Receitas"],
    ["expenses", "Despesas"],
    ["flow", "Fluxo líquido"],
  ] as const;
  const hasData = series.some((p) => p.revenue || p.expenses || p.flow);
  return (
    <div className="finance-insights">
      <div className="insight-head">
        <span className="brand-mark">
          <BarChart3 size={20} />
        </span>
        <div>
          <h3>Evolução do período</h3>
          <p>
            Receitas e despesas por competência · fluxo pelos pagamentos
            registrados
          </p>
        </div>
      </div>
      {hasData ? (
        <div className="trend-grid">
          {series.map((point) => (
            <div className="trend-month" key={point.label}>
              <strong>{point.label}</strong>
              {keys.map(([key, label]) => (
                <div className="trend-row" key={key}>
                  <span>{label}</span>
                  <span className="trend-track">
                    <span
                      className={
                        "trend-fill " +
                        key +
                        (point[key] < 0 ? " negative" : "")
                      }
                      style={{
                        width: (Math.abs(point[key]) / ceiling) * 100 + "%",
                      }}
                    />
                  </span>
                  <strong>{money(point[key])}</strong>
                </div>
              ))}
            </div>
          ))}
        </div>
      ) : (
        <p className="empty-state">
          Nenhuma movimentação no período selecionado.
        </p>
      )}
      <div className="finance-totals">
        {(
          [
            ["A receber no período", receivable, ArrowDownLeft],
            ["A pagar no período", payable, ArrowUpRight],
            [
              "Fluxo no período",
              series.reduce((sum, p) => sum + p.flow, 0),
              Wallet,
            ],
          ] as const
        ).map(([label, value, Icon]) => (
          <div key={label}>
            <Icon size={17} />
            <span>{label}</span>
            <strong>{money(value)}</strong>
          </div>
        ))}
      </div>
    </div>
  );
}
