import { resaleEnabled, isMerchandiseSale } from "./resale";
import OverviewCashChart, { offsetDate } from "./OverviewCashChart";
import OverviewAgenda from "./OverviewAgenda";
import { Plus, TriangleAlert, CalendarClock } from "lucide-react";
import { cloudReport } from "./CloudReport";
import { TrendingUp, ReceiptText } from "lucide-react";
import { useState } from "react";
import { NavLink, useSearchParams } from "react-router-dom";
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
  order: [6, 7, 0, 3, 1, 2, 5, 4],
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
  const [params] = useSearchParams();
  const [period, setPeriod] = useState("month");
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
  const start = period === "month" ? date.slice(0, 7) + "-01" : offsetDate(date, 1 - Number(period));
  const month = cloudReport(records, start, date, 0);
  const periodDays = Math.round((Date.parse(date) - Date.parse(start)) / 86400000) + 1;
  const previous = cloudReport(records, offsetDate(start, -periodDays), offsetDate(start, -1), 0);
  const serviceCounts = new Map<string, number>();
  for (const row of valid) {
    const body = row.body;
    if (row.collection !== "bookings" || body?.status !== "Concluído" || !body.service) continue;
    const day = body.start?.slice(0, 10) ?? body.date;
    if (!day || day < start || day > date) continue;
    serviceCounts.set(body.service, (serviceCounts.get(body.service) ?? 0) + 1);
  }
  const totalServices = [...serviceCounts.values()].reduce((sum, count) => sum + count, 0);
  const topServices = [...serviceCounts].sort((a, b) => b[1] - a[1]).slice(0, 4);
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
  const showResale = resaleEnabled(records);
  const activeShortcuts = shortcuts.filter(([path]) => showResale || path !== "/vendas");
  const sales = valid
    .filter(isMerchandiseSale)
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
          <p className="overview-description">Atendimentos, caixa e resultados do seu estabelecimento</p>
        </div>
        <div className="overview-actions">
          <select aria-label="Período do painel" value={period} onChange={(e) => setPeriod(e.target.value)}>
            <option value="month">Este mês</option>
            <option value="7">Últimos 7 dias</option>
            <option value="30">Últimos 30 dias</option>
          </select>
          {editable && prefs.shortcuts.includes("/agenda") && (
            <NavLink className="overview-primary" to="/agenda?novo=1">
              <Plus size={17} /> Novo atendimento
            </NavLink>
          )}
          <details className="overview-preferences" open={params.get("painel") === "personalizar" || undefined}>
            <summary aria-label="Personalizar painel" title="Personalizar painel">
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
                  {activeShortcuts.map(([key, label]) => (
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
          const [savedLabel, path, Icon] = indicators[id];
          const label = id === 6 ? "Faturamento" : id === 7 ? "Despesas" : savedLabel;
          const prior = id === 6 ? previous.revenue : id === 7 ? previous.expenses : 0;
          const change = prior > 0 ? ((id === 6 ? month.revenue : month.expenses) - prior) / prior : undefined;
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
              {change === undefined ? <small>{id >= 6 ? "No período selecionado" : hint}</small> : (
                <small className={(change >= 0) === (id === 6) ? "metric-positive" : "metric-negative"}>
                  {Intl.NumberFormat("pt-BR", { style: "percent", signDisplay: "exceptZero", maximumFractionDigits: 1 }).format(change)} · período anterior
                </small>
              )}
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
            activeShortcuts
              .filter(
                ([key]) => key !== "/agenda" && prefs.shortcuts.includes(key),
              )
              .map(([key, label]) => (
                <NavLink key={key} to={key + "?novo=1"}>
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
        <OverviewCashChart key={start} records={records} overviewRange={{ from: start, to: date }} />
        <OverviewAgenda records={records} />
      </div>
      <div className="overview-secondary">
        <section className="overview-card service-performance">
          <div className="overview-card-head">
            <div><h2>Serviços mais realizados</h2><p>{totalServices} atendimentos concluídos</p></div>
            <NavLink className="overview-icon-link" to="/servicos" aria-label="Abrir Serviços"><ArrowUpRight size={17} /></NavLink>
          </div>
          {topServices.length ? <ul>{topServices.map(([id, count]) => (
            <li key={id}>
              <span>{valid.find((row) => row.collection === "names" && row.id === id)?.body?.name ?? "Serviço excluído"}</span>
              <strong>{count}</strong>
              <progress max={totalServices} value={count} aria-label={count + " atendimentos"} />
            </li>
          ))}</ul> : <p className="empty-state">Os serviços concluídos aparecem aqui.</p>}
        </section>
        {showResale && <section className="overview-card overview-table">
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
        </section>}
        <section className="overview-card overview-watch">
          <div className="overview-card-head">
            <div>
              <h2>Alertas e pendências</h2>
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
