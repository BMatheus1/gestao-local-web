import OverviewCashChart from "./OverviewCashChart";
import OverviewAgenda from "./OverviewAgenda";
import { Plus, TriangleAlert, CalendarClock } from "lucide-react";
import { cloudReport } from "./CloudReport";
import { TrendingUp, ReceiptText } from "lucide-react";
import { useState } from "react";
import { NavLink } from "react-router-dom";
import {
  ArrowDownLeft,
  ArrowUpRight,
  Wallet,
  CalendarDays,
  Boxes,
  Users,
  SlidersHorizontal,
  ChevronUp,
  ChevronDown,
} from "lucide-react";
import { money, today } from "./domain";
import type { Entity } from "./cloud-sync";
const indicators = [
  ["Caixa disponível", "/financeiro", Wallet],
  ["A receber", "/financeiro", ArrowDownLeft],
  ["A pagar", "/financeiro", ArrowUpRight],
  ["Agendamentos de hoje", "/agenda", CalendarDays],
  ["Valor em estoque", "/estoque", Boxes],
  ["Clientes", "/clientes", Users],
  ["Receita do mês", "/financeiro", TrendingUp],
  ["Despesas do mês", "/financeiro", ReceiptText],
] as const;
const shortcuts = [
  ["/agenda", "Novo agendamento"],
  ["/clientes", "Novo cliente"],
  ["/vendas", "Nova venda"],
  ["/financeiro", "Registrar despesa"],
  ["/estoque", "Novo produto"],
  ["/servicos", "Novo serviço"],
] as const;
const initial = {
  shortcuts: shortcuts.slice(0, 4).map(([key]) => String(key)),
  order: [0, 6, 3, 1, 2, 7, 5, 4],
  hidden: [] as number[],
};
export default function PremiumDashboard({
  records,
  scope,
  editable,
  name,
}: {
  records: Entity[];
  scope: string;
  editable: boolean;
  name: string;
}) {
  const key = "gestao-local:dashboard:" + scope;
  const [prefs, setPrefs] = useState(() => {
    try {
      const p = JSON.parse(localStorage.getItem(key) ?? "null");
      if (
        p &&
        Array.isArray(p.order) &&
        Array.isArray(p.hidden) &&
        new Set(p.order).size === p.order.length &&
        p.order.every(
          (i: unknown) =>
            Number.isInteger(i) &&
            Number(i) >= 0 &&
            Number(i) < indicators.length,
        )
      )
        return {
          ...initial,
          ...p,
          order: [
            ...p.order,
            ...initial.order.filter((id) => !p.order.includes(id)),
          ],
          shortcuts: Array.isArray(p.shortcuts)
            ? p.shortcuts.filter((key: unknown) =>
                shortcuts.some(([path]) => path === key),
              )
            : initial.shortcuts,
        } as typeof initial;
    } catch {
      /* Use defaults when storage is unavailable. */
    }
    return initial;
  });
  function save(next: typeof initial) {
    setPrefs(next);
    try {
      localStorage.setItem(key, JSON.stringify(next));
    } catch {
      /* Keep the current view usable. */
    }
  }
  function move(index: number, step: number) {
    const order = [...prefs.order],
      target = index + step;
    if (target < 0 || target >= order.length) return;
    [order[index], order[target]] = [order[target], order[index]];
    save({ ...prefs, order });
  }
  const [allMetrics, showMetrics] = useState(false);
  const valid = records.filter((r) => r.body);
  const balance = (r: Entity) =>
    Math.max(0, (r.body?.amount ?? 0) - (r.body?.paid ?? 0));
  const sum = (rows: Entity[], read: (r: Entity) => number) =>
    rows.reduce((total, row) => total + read(row), 0);
  const agenda = valid
    .filter(
      (r) =>
        r.collection === "bookings" &&
        r.body?.start?.startsWith(today()) &&
        !["Cancelado", "Arquivado"].includes(r.body.status ?? ""),
    )
    .sort((a, b) => (a.body?.start ?? "").localeCompare(b.body?.start ?? ""));
  const date = today();
  const month = cloudReport(records, date.slice(0, 7) + "-01", date, 0);
  const upcoming = valid
    .filter(
      (r) =>
        r.collection === "bookings" &&
        (r.body?.start?.slice(0, 10) ?? "") > date &&
        !["Cancelado", "Arquivado", "Concluído", "Não compareceu"].includes(
          r.body?.status ?? "",
        ),
    )
    .sort((a, b) => (a.body?.start ?? "").localeCompare(b.body?.start ?? ""));
  const lowStock = valid.filter(
    (r) =>
      r.collection === "items" &&
      r.body?.state !== "archived" &&
      ((r.body?.quantity ?? 0) === 0 ||
        (r.body?.minimum != null && (r.body.quantity ?? 0) < r.body.minimum)),
  );
  const values = [
    money(
      sum(
        valid.filter((r) => r.collection === "entries"),
        (r) =>
          (["bills", "retirada", "prolabore"].includes(r.body?.source ?? "")
            ? -1
            : 1) * (r.body?.amount ?? 0),
      ),
    ),
    money(
      sum(
        valid.filter(
          (r) =>
            ["sales", "bookings"].includes(r.collection) &&
            !["Cancelado", "Arquivado", "Não compareceu", "Agendado"].includes(
              r.body?.status ?? "",
            ),
        ),
        balance,
      ),
    ),
    money(
      sum(
        valid.filter(
          (r) => r.collection === "bills" && r.body?.status !== "Cancelado",
        ),
        balance,
      ),
    ),
    String(agenda.length),
    money(
      sum(
        valid.filter((r) => r.collection === "items"),
        (r) => r.body?.value ?? 0,
      ),
    ),
    String(
      valid.filter((r) => r.collection === "names" && r.body?.kind === "client")
        .length,
    ),
    money(month.revenue),
    money(month.expenses),
  ];
  const sales = valid
    .filter((r) => r.collection === "sales")
    .sort((a, b) => (b.body?.date ?? "").localeCompare(a.body?.date ?? ""))
    .slice(0, 4);
  const shown = prefs.order.filter((id) => !prefs.hidden.includes(id));
  const readableDate = new Date(date + "T12:00:00").toLocaleDateString(
    "pt-BR",
    { weekday: "long", day: "numeric", month: "long" },
  );
  return (
    <div className="overview-page">
      <div className="overview-intro">
        <div>
          <p className="overview-date">
            <CalendarDays size={15} />
            {readableDate}
          </p>
          <h1>{name}</h1>
          <p className="overview-description">Visão geral do estabelecimento</p>
        </div>
        <div className="overview-actions">
          {editable && prefs.shortcuts.includes("/agenda") && (
            <NavLink className="overview-primary" to="/agenda">
              <Plus size={17} /> Novo agendamento
            </NavLink>
          )}
          <details className="overview-preferences">
            <summary>
              <SlidersHorizontal size={17} /> <span>Personalizar painel</span>
            </summary>
            <div className="overview-preferences-popover">
              {prefs.order.map((id, position) => (
                <div className="preference-line" key={id}>
                  <label>
                    <input
                      type="checkbox"
                      checked={!prefs.hidden.includes(id)}
                      onChange={(e) =>
                        save({
                          ...prefs,
                          hidden: e.target.checked
                            ? prefs.hidden.filter((n) => n !== id)
                            : [...prefs.hidden, id],
                        })
                      }
                    />
                    {indicators[id][0]}
                  </label>
                  <button
                    type="button"
                    className="secondary icon-button"
                    aria-label={"Subir " + indicators[id][0]}
                    disabled={position === 0}
                    onClick={() => move(position, -1)}
                  >
                    <ChevronUp size={16} />
                  </button>
                  <button
                    type="button"
                    className="secondary icon-button"
                    aria-label={"Descer " + indicators[id][0]}
                    disabled={position === prefs.order.length - 1}
                    onClick={() => move(position, 1)}
                  >
                    <ChevronDown size={16} />
                  </button>
                </div>
              ))}
              {editable && (
                <fieldset>
                  <legend>Atalhos no painel</legend>
                  {shortcuts.map(([key, label]) => (
                    <label className="switch-line" key={key}>
                      <input
                        type="checkbox"
                        checked={prefs.shortcuts.includes(key)}
                        onChange={(e) =>
                          save({
                            ...prefs,
                            shortcuts: e.target.checked
                              ? [...prefs.shortcuts, key]
                              : prefs.shortcuts.filter((path) => path !== key),
                          })
                        }
                      />
                      {label}
                    </label>
                  ))}
                </fieldset>
              )}
              <button
                type="button"
                className="secondary"
                onClick={() => save(initial)}
              >
                Restaurar painel padrão
              </button>
            </div>
          </details>
        </div>
      </div>
      <div className="overview-metrics">
        {(allMetrics ? shown : shown.slice(0, 4)).map((id) => {
          const [label, path, Icon] = indicators[id];
          const hint = [
            "Movimentações registradas",
            "Saldo em aberto",
            "Compromissos em aberto",
            "Na agenda de hoje",
            "Custo do estoque atual",
            "Cadastros ativos",
            "Desde o início do mês",
            "Desde o início do mês",
          ][id];
          return (
            <NavLink
              key={id}
              to={path}
              className={
                "overview-metric" + (id === 0 ? " overview-metric-lead" : "")
              }
            >
              <div>
                <span>{label}</span>
                <span className="overview-metric-icon">
                  <Icon size={18} />
                </span>
              </div>
              <strong>{values[id]}</strong>
              <small>{hint}</small>
            </NavLink>
          );
        })}
      </div>
      {!shown.length && (
        <p className="empty-state">
          Use Personalizar painel para exibir indicadores.
        </p>
      )}
      <div className="overview-bridge">
        <div className="overview-shortcuts">
          {editable &&
            shortcuts
              .filter(
                ([key]) => key !== "/agenda" && prefs.shortcuts.includes(key),
              )
              .map(([key, label]) => (
                <NavLink key={key} to={key}>
                  {label}
                  <ArrowUpRight size={14} />
                </NavLink>
              ))}
        </div>
        {shown.length > 4 && (
          <button
            type="button"
            className="secondary"
            aria-expanded={allMetrics}
            onClick={() => showMetrics(!allMetrics)}
          >
            {allMetrics ? "Mostrar menos" : "Mais indicadores"}
            <ChevronDown size={15} />
          </button>
        )}
      </div>
      <div className="overview-workbench">
        <OverviewCashChart records={records} />
        <OverviewAgenda records={records} />
      </div>
      <div className="overview-secondary">
        <section className="overview-card overview-table">
          <div className="overview-card-head">
            <div>
              <h2>Vendas recentes</h2>
              <p>Últimos registros do estabelecimento</p>
            </div>
            <NavLink
              className="overview-icon-link"
              to="/vendas"
              aria-label="Abrir Vendas"
            >
              <ArrowUpRight size={17} />
            </NavLink>
          </div>
          {sales.length ? (
            <table>
              <thead>
                <tr>
                  <th>Venda</th>
                  <th>Data</th>
                  <th>Total</th>
                </tr>
              </thead>
              <tbody>
                {sales.map((r) => (
                  <tr key={r.id}>
                    <td>{r.body?.name ?? "Venda"}</td>
                    <td>
                      {r.body?.date?.split("-").reverse().join("/") ?? "—"}
                    </td>
                    <td>{money(r.body?.amount ?? 0)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="empty-state">Nenhuma venda registrada.</p>
          )}
        </section>
        <section className="overview-card overview-watch">
          <div className="overview-card-head">
            <div>
              <h2>Operação</h2>
              <p>Próximos horários e reposições</p>
            </div>
          </div>
          <NavLink to="/agenda">
            <span className="overview-metric-icon">
              <CalendarClock size={18} />
            </span>
            <span>
              <strong>Próximos atendimentos</strong>
              <small>
                {upcoming.length
                  ? upcoming[0].body?.name
                  : "Nenhum horário futuro confirmado"}
              </small>
            </span>
            <b>{upcoming.length}</b>
          </NavLink>
          <NavLink to="/estoque">
            <span className="overview-metric-icon">
              <TriangleAlert size={18} />
            </span>
            <span>
              <strong>Alertas de estoque</strong>
              <small>
                {lowStock.length
                  ? lowStock
                      .slice(0, 2)
                      .map((r) => r.body?.name)
                      .join(" · ")
                  : "Nenhum item para repor"}
              </small>
            </span>
            <b>{lowStock.length}</b>
          </NavLink>
        </section>
      </div>
    </div>
  );
}
