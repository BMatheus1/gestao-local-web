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
  order: indicators.map((_, i) => i),
  hidden: [] as number[],
};
export default function PremiumDashboard({
  records,
  scope,
  editable,
}: {
  records: Entity[];
  scope: string;
  editable: boolean;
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
        valid.filter((r) => r.collection === "bills"),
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
  return (
    <>
      <div className="dashboard-toolbar">
        <p>Resumo da operação</p>
        <details>
          <summary>
            <SlidersHorizontal size={17} /> Personalizar painel
          </summary>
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
        </details>
      </div>
      <div className="dash-metrics">
        {prefs.order
          .filter((id) => !prefs.hidden.includes(id))
          .map((id) => {
            const [label, path, Icon] = indicators[id];
            return (
              <NavLink key={id} to={path}>
                <div className="metric-label">
                  <span className="brand-mark">
                    <Icon size={18} />
                  </span>
                  <span>{label}</span>
                </div>
                <strong>{values[id]}</strong>
              </NavLink>
            );
          })}
      </div>
      {editable && (
        <div className="quick-links dashboard-shortcuts">
          {shortcuts
            .filter(([key]) => prefs.shortcuts.includes(key))
            .map(([key, label]) => (
              <NavLink key={key} to={key}>
                {label}
              </NavLink>
            ))}
        </div>
      )}
      <div className="dashboard-grid">
        <section>
          <div className="card-head">
            <h2>Agenda de hoje</h2>
            <NavLink to="/agenda">Ver agenda</NavLink>
          </div>
          {agenda.length ? (
            agenda.slice(0, 5).map((r) => (
              <div className="record-row" key={r.id}>
                <strong>{r.body?.name}</strong>
                <span>
                  {r.body?.start?.slice(11, 16)} · {r.body?.status}
                </span>
              </div>
            ))
          ) : (
            <p className="empty-state">Nenhum agendamento para hoje.</p>
          )}
        </section>
        <section>
          <div className="card-head">
            <h2>Próximos atendimentos</h2>
            <NavLink to="/agenda">Ver agenda</NavLink>
          </div>
          {upcoming.length ? (
            upcoming.slice(0, 4).map((r) => (
              <div className="record-row" key={r.id}>
                <strong>{r.body?.name}</strong>
                <span>{r.body?.start?.replace("T", " ")}</span>
              </div>
            ))
          ) : (
            <p className="empty-state">Nenhum atendimento futuro confirmado.</p>
          )}
        </section>
        <section>
          <div className="card-head">
            <h2>Alertas de estoque</h2>
            <NavLink to="/estoque">Ver estoque</NavLink>
          </div>
          {lowStock.length ? (
            lowStock.slice(0, 4).map((r) => (
              <div className="record-row" key={r.id}>
                <strong>{r.body?.name}</strong>
                <span>
                  {(r.body?.quantity ?? 0) === 0
                    ? "Sem estoque"
                    : "Abaixo do mínimo"}
                </span>
              </div>
            ))
          ) : (
            <p className="empty-state">Nenhum item requer reposição.</p>
          )}
        </section>
        <section>
          <div className="card-head">
            <h2>Vendas recentes</h2>
            <NavLink to="/vendas">Ver vendas</NavLink>
          </div>
          {sales.length ? (
            sales.map((r) => (
              <div className="record-row" key={r.id}>
                <strong>{r.body?.name ?? "Venda"}</strong>
                <span>{money(r.body?.amount ?? 0)}</span>
              </div>
            ))
          ) : (
            <p className="empty-state">
              As vendas registradas aparecerão aqui.
            </p>
          )}
        </section>
      </div>
    </>
  );
}
