import { materialCost } from "./service-recipe";
import { useState } from "react";
import { Calculator } from "lucide-react";
import { cents, money } from "./domain";
import { priceEstimate } from "./price-estimate";
import { ValuePicker } from "./components/ValuePicker";
import type { Entity } from "./cloud-sync";
export default function CloudCalculator({
  records,
  apply, initialService = "",
}: {
  records: Entity[];
  initialService?: string;
  apply?: (e: Entity) => Promise<void>;
}) {
  const [advanced, mode] = useState(!!initialService),
    [service, select] = useState(initialService),
    [fields, set] = useState<Record<string, string>>({ margin: "40" }),
    [message, say] = useState("");
  const selected = records.find(
      (r) =>
        (r.collection === "names" || r.body?.kind === "offer") &&
        r.id === service,
    ),
    sv = selected?.body;
  const num = (k: string) => cents(fields[k] || "0");
  const input = (key: string, label: string, placeholder = "0,00") => (
    <label key={key}>
      {label}
      <input
        inputMode="decimal"
        placeholder={placeholder}
        value={fields[key] ?? ""}
        onChange={(e) => {
          set({ ...fields, [key]: e.target.value });
          say("");
        }}
      />
    </label>
  );
  let result,
    warning = "",
    materials = 0,
    labor = 0,
    indirect = 0;
  try {
    let recipe = 0;
    if (advanced)
      for (const line of sv?.pricing?.recipe ?? []) {
        const item = records.find(
          (r) => r.collection === "items" && r.id === line.item,
        )?.body;
        const cost = materialCost(line.quantity, item);
        if (cost === undefined) throw Error("Confira o estoque dos materiais da ficha para calcular o custo.");
        recipe += cost;
      }
    materials = recipe + num("materials");
    const duration = Number(fields.duration ?? sv?.duration ?? 60);
    if (!Number.isInteger(duration) || duration <= 0 || (sv?.kind !== "offer" && duration > 1440))
      throw Error("Revise a duração.");
    labor = advanced ? Math.round((num("hour") * duration) / 60) : 0;
    const hours = Number((fields.hours || "0").replace(",", "."));
    if (advanced && num("fixed") && !(hours > 0))
      throw Error(
        "Informe as horas produtivas mensais para ratear o custo fixo.",
      );
    indirect =
      num("other") +
      (advanced
        ? num("transaction") +
          (hours > 0 ? Math.round((num("fixed") * duration) / (60 * hours)) : 0)
        : 0);
    result = priceEstimate(
      materials + labor + indirect,
      advanced ? num("fee") : 0,
      advanced ? num("commission") : 0,
      num("margin"),
      fields.compare ? num("compare") : undefined,
    );
  } catch (err) {
    warning = err instanceof Error ? err.message : "Revise os valores.";
  }
  return (
    <details className="commercial-panel" open={initialService ? true : undefined}>
      <summary>
        <Calculator size={17} />
        Calculadora de preços
      </summary>
      <div className="segmented">
        {["Simples", "Avançado"].map((v, i) => (
          <button
            key={v}
            type="button"
            aria-pressed={advanced === !!i}
            onClick={() => mode(!!i)}
          >
            {v}
          </button>
        ))}
      </div>
      <ValuePicker
        label="Simular serviço ou oferta"
        name="simular"
        defaultValue={initialService}
        options={records
          .filter(
            (r) =>
              (r.body?.kind === "offer" && r.body.state === "active") ||
              (r.collection === "names" && r.body?.kind === "service"),
          )
          .map((r) => ({ value: r.id, label: r.body!.name! }))}
        onValueChange={(v) => {
          select(v);
          const b = records.find((r) => r.id === v)?.body;
          set({
            ...fields,
            duration: String(b?.duration ?? 60),
            other:
              b?.kind === "offer"
                ? ((b.cost ?? 0) / 100).toFixed(2).replace(".", ",")
                : "",
          });
          say("");
        }}
      />
      <div className="field-grid">
        {input(
          "materials",
          advanced
            ? "Materiais e descartáveis adicionais"
            : "Custo dos materiais",
        )}
        {input("other", "Outros custos por serviço")}
        {input("margin", "Margem desejada (%)")}
        {advanced && (
          <>
            {input("fixed", "Custos fixos mensais")}
            {input("hours", "Horas produtivas por mês")}
            {input("hour", "Remuneração por hora")}
            {input(
              "duration",
              "Duração em minutos",
              String(sv?.duration ?? 60),
            )}
            {input("fee", "Taxa de pagamento (%)")}
            {input("commission", "Comissão (%)")}
            {input("transaction", "Custo fixo por transação")}
          </>
        )}
        {input("compare", "Simular outro preço de venda")}
      </div>
      {warning && <p role="alert">{warning}</p>}
      {result && (
        <section className="estimate">
          <span>Preço sugerido</span>
          <strong>{money(result.suggested)}</strong>
          <p>
            Preço mínimo {money(result.minimum)} · Custo base{" "}
            {money(result.base)}
          </p>
          <div className="price-bar" aria-hidden="true">
            {[
              materials,
              labor,
              indirect,
              result.fees,
              result.commissions,
              Math.max(0, result.profit),
            ].map((v, i) => (
              <i key={i} style={{ flexGrow: v }} />
            ))}
          </div>
          <p>
            Materiais {money(materials)} · Trabalho {money(labor)} · Indiretos e
            adicionais {money(indirect)}
          </p>
          <p>
            Taxas {money(result.fees)} · Comissão {money(result.commissions)} ·
            Lucro estimado {money(result.profit)}
          </p>
          <p>
            Margem {(100 * result.margin).toFixed(1)}% · Markup{" "}
            {(100 * result.markup).toFixed(1)}% sobre o custo
          </p>
          {apply && selected?.collection === "names" && (
            <button
              type="button"
              onClick={async () => {
                if (
                  !window.confirm(
                    "Aplicar o preço sugerido de " +
                      money(result.suggested) +
                      " ao serviço " +
                      sv?.name +
                      "?",
                  )
                )
                  return;
                try {
                  await apply({
                    ...selected,
                    body: {
                      kind: "service",
                      name: sv!.name,
                      price: result.suggested,
                    },
                  });
                  say("Preço na fila de sincronização.");
                } catch (err) {
                  say(String(err));
                }
              }}
            >
              Aplicar preço ao serviço
            </button>
          )}
        </section>
      )}
      <p role="status">{message}</p>
    </details>
  );
}
