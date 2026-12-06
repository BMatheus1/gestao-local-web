import { useState } from "react";
import { cloudReport } from "./CloudReport";
import { offsetDate } from "./OverviewCashChart";
import { money, today } from "./domain";
import type { Entity } from "./cloud-sync";

export default function CloudProjection({ records, cash }: { records: Entity[]; cash: number }) {
  const [days, setDays] = useState(30);
  const [selectedDay, setSelectedDay] = useState("");
  const now = today();
  const end = offsetDate(now, days - 1);
  const { projection, obligations } = cloudReport(records, now, end, cash);
  const available = obligations.some((entry) => entry.date <= end);
  const selected = projection.find((point) => point.date === selectedDay) ?? projection.at(-1)!;
  const values = [cash, ...projection.flatMap((point) => [point.projected, point.conservative])];
  const min = Math.min(0, ...values);
  const max = Math.max(min + 100, ...values);
  const x = (date: string) => 15 + 570 * ((Date.parse(date) - Date.parse(now)) / 86400000) / (days - 1);
  const y = (value: number) => 10 + 144 * (max - value) / (max - min);
  const path = (field: "projected" | "conservative") =>
    projection.map((point, i) => (i ? "L" : "M") + x(point.date) + "," + y(point[field]))
      .join(" ") + " L" + x(end) + "," + y(projection.at(-1)![field]);
  return (
    <section className="overview-card cash-projection">
      <div className="overview-card-head">
        <div><h2>Projeção financeira</h2><p>Saldo futuro a partir das contas e do planejamento</p></div>
        <select aria-label="Horizonte da projeção" value={days} onChange={(e) => { setDays(Number(e.target.value)); setSelectedDay(""); }}>
          <option value={30}>30 dias</option><option value={60}>60 dias</option><option value={90}>90 dias</option>
        </select>
      </div>
      {available ? <>
        <div className="projection-chart">
          <div className="projection-axis"><span>{money(max)}</span><span>{money((min + max) / 2)}</span><span>{money(min)}</span></div>
          <svg viewBox="0 0 600 165" role="img" aria-label="Saldo futuro previsto e conservador" preserveAspectRatio="none">
            {[max, (min + max) / 2, min].map((value) => <line key={value} className="chart-rule" x1="15" x2="585" y1={y(value)} y2={y(value)} />)}
            <path className="chart-income" d={path("projected")} />
            <path className="chart-outcome" d={path("conservative")} />
            <line className="chart-marker" x1={x(selected.date)} x2={x(selected.date)} y1="10" y2="154" />
          </svg>
        </div>
        <div className="projection-summary">
          <label>Data<select value={selected.date} onChange={(e) => setSelectedDay(e.target.value)}>
            {projection.map((point) => <option key={point.date} value={point.date}>{point.date.split("-").reverse().join("/")}</option>)}
          </select></label>
          <div><small>Saldo previsto</small><strong>{money(selected.projected)}</strong></div>
          <div><small>Cenário conservador</small><strong>{money(selected.conservative)}</strong></div>
        </div>
      </> : <p className="empty-state">Registre contas ou valores previstos para projetar o caixa.</p>}
      <p className="projection-opening">Caixa confirmado hoje <strong>{money(cash)}</strong></p>
    </section>
  );
}
