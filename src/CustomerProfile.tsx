import { sortedNames } from "./sorting";
import { useState } from "react";
import ActionLink from "./components/ActionLink";
import { CalendarPlus, ClipboardList, Gift, History, MessageCircle, Package } from "lucide-react";
import { money, today } from "./domain";
import type { Entity } from "./cloud-sync";

export default function CustomerProfile({
  row,
  records,
  studio,
  editable, packages, combos,
}: {
  row: Entity;
  records: Entity[];
  studio: string;
  editable: boolean; packages?: boolean; combos?: boolean;
}) {
  const [from, start] = useState(""),
    [to, end] = useState(""),
    [template, setTemplate] = useState(""),
    [text, setText] = useState("");
  const b = row.body!,
    linked = records.filter(
      (r) =>
        ["sales", "bookings"].includes(r.collection) &&
        r.body?.client === row.id,
    );
  const payments = records.filter(
    (r) =>
      r.collection === "entries" &&
      linked.some(
        (x) => x.id === r.body?.origin && x.collection === r.body?.source,
      ),
  );
  const received = payments.reduce((s, r) => s + (r.body?.amount ?? 0), 0);
  const due = linked
    .filter(
      (r) =>
        !["Cancelado", "Não compareceu", "Arquivado"].includes(
          r.body?.status ?? "",
        ),
    )
    .reduce(
      (s, r) => s + Math.max(0, (r.body?.amount ?? 0) - (r.body?.paid ?? 0)),
      0,
    );
  const attended = linked
    .filter(
      (r) => r.collection === "bookings" && r.body?.status === "Concluído",
    )
    .sort((a, b) => (a.body?.start ?? "").localeCompare(b.body?.start ?? ""));
  const next = linked
    .filter(
      (r) =>
        r.collection === "bookings" &&
        r.body?.start &&
        r.body.start.slice(0, 10) >= today() &&
        ["Confirmado", "Agendado"].includes(r.body.status ?? ""),
    )
    .sort((a, b) => a.body!.start!.localeCompare(b.body!.start!))[0];
  const first = attended[0]?.body?.start,
    last = attended.at(-1)?.body?.start;
  const phone = b.phone?.replace(/\D/g, "") ?? "",
    number = phone.length === 10 || phone.length === 11 ? "55" + phone : phone;
  const history = [...linked, ...payments]
    .filter((r) => {
      const d = (r.body?.start ?? r.body?.date ?? "").slice(0, 10);
      return (!from || d >= from) && (!to || d <= to);
    })
    .sort((a, b) =>
      (b.body?.start ?? b.body?.date ?? "").localeCompare(
        a.body?.start ?? a.body?.date ?? "",
      ),
    );
  const pretty = (d?: string) =>
    d ? d.slice(0, 10).split("-").reverse().join("/") : "—";
  const templates: Record<string, string> = {
    Confirmação: "Podemos confirmar seu atendimento",
    Lembrete: "Passando para lembrar do seu atendimento",
    Remarcação: "Vamos combinar a remarcação do seu atendimento",
    Aniversário: "Feliz aniversário! Desejamos um dia muito especial.",
    Retorno: "Vamos combinar seu retorno?",
    "Sessão de pacote": "Vamos confirmar sua próxima sessão de pacote",
  };
  return (
    <section className="customer-profile">
      <header className="profile-heading"><span className="profile-avatar" aria-hidden>{b.name?.trim().split(/\s+/).filter((_,i,a)=>i===0 || i===a.length-1).map(part=>part[0]).join("").toLocaleUpperCase("pt-BR")}</span>
        <div><h3>{b.name}</h3><small>{[b.phone,b.email].filter(Boolean).join(" · ") || "Contato não informado"}</small></div></header>
      {editable && <div className="profile-actions"><ActionLink primary to={"/agenda?novo=1&cliente="+row.id}><CalendarPlus size={16}/>Agendar atendimento</ActionLink>
        {packages && <ActionLink to={"/servicos?oferta=package&cliente="+row.id}><Package size={16}/>Contratar pacote</ActionLink>}
        {combos && <ActionLink to={"/servicos?oferta=combo&cliente="+row.id}><Gift size={16}/>Contratar combo</ActionLink>}</div>}
      <div className="profile-summary">
        <span>
          Atendimentos <b>{attended.length}</b>
        </span>
        <span>
          Recebido <b>{money(received)}</b>
        </span>
        <span>
          A receber <b>{money(due)}</b>
        </span>
        <span>Último atendimento<b>{pretty(last)}</b></span><span>Próximo atendimento<b>{pretty(next?.body?.start)}</b></span>
      </div>
      <p>
        Primeiro atendimento {pretty(first)}
      </p>
      {attended.length > 1 && first && last && (
        <p>
          Intervalo médio entre atendimentos ·{" "}
          {Math.round(
            (Date.parse(last) - Date.parse(first)) /
              86400000 /
              (attended.length - 1),
          )}{" "}
          dias
        </p>
      )}
      <details>
        <summary><ClipboardList size={16}/>Dados e preferências</summary>
        {[
          b.phone,
          b.email,
          b.origin,
          b.preferences,
          b.notes,
        ]
          .filter(Boolean)
          .map((s, i) => (
            <p key={i}>{s}</p>
          ))}
      </details>
      {(b.birthday || b.returnDate) && <details><summary><CalendarPlus size={16}/>Aniversário e lembretes</summary>
        {b.birthday && <p>Aniversário · {b.birthday.split("-").reverse().join("/")}</p>}{b.returnDate && <p>Retorno · {pretty(b.returnDate)}</p>}</details>}
      <details>
        <summary><History size={16}/>Atendimentos, compras e pagamentos</summary>
        <div className="field-grid">
          <label>
            De
            <input
              type="date"
              value={from}
              onChange={(e) => start(e.target.value)}
            />
          </label>
          <label>
            Até
            <input
              type="date"
              value={to}
              onChange={(e) => end(e.target.value)}
            />
          </label>
        </div>
        {history.map((r) => (
          <div className="record-row" key={r.collection + r.id}>
            <span>
              {pretty(r.body?.start ?? r.body?.date)} ·{" "}
              {r.body?.name ??
                ((r.body?.amount ?? 0) < 0 ? "Estorno" : "Recebimento")}
              <small>
                {r.body?.kind === "bookingCredit" ? "Crédito da cliente" : r.body?.status} {r.body?.lines?.map((l) => l.name).join(", ")}
              </small>
            </span>
            <b>{money((r.body?.kind === "bookingCredit" ? r.body.paid : r.body?.amount) ?? 0)}</b>
            {editable && r.collection !== "entries" && (
              <ActionLink
                to={
                  "/financeiro?visao=contas&registro=" +
                  r.collection +
                  ":" +
                  r.id
                }
              >
                Ver pagamentos
              </ActionLink>
            )}
          </div>
        ))}
        {!history.length && <p>Nenhum registro no período.</p>}
      </details>
      {/^\d{10,15}$/.test(number) && b.contactAllowed && (
        <details>
          <summary><MessageCircle size={16}/>Preparar mensagem no WhatsApp</summary>
          <label>
            Modelo
            <select
              value={template}
              onChange={(e) => {
                const v = e.target.value;
                setTemplate(v);
                setText(
                  "Olá, " +
                    b.name +
                    "! " +
                    (templates[v] ?? "") +
                    (next?.body?.start &&
                    ["Confirmação", "Lembrete", "Sessão de pacote"].includes(v)
                      ? " em " +
                        pretty(next.body.start) +
                        " às " +
                        next.body.start.slice(11, 16) +
                        "."
                      : "") +
                    " " +
                    studio,
                );
              }}
            >
              <option value="">Escolher mensagem</option>
              {sortedNames(Object.keys(templates)).map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
          </label>
          <label>
            Mensagem
            <textarea value={text} onChange={(e) => setText(e.target.value)} />
          </label>
          <a className="btn btn-outline btn-md"
            target="_blank"
            rel="noopener noreferrer"
            href={
              "https://wa.me/" + number + "?text=" + encodeURIComponent(text)
            }
          >
            Revisar no WhatsApp
          </a>
        </details>
      )}
    </section>
  );
}
