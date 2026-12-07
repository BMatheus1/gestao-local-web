import { sortedBy } from "./sorting";
import { useEffect, useState } from "react";
import { Award } from "lucide-react";
import { cents, decimal, today } from "./domain";
import type { Entity, Command } from "./cloud-sync";
type Props = {
  records: Entity[];
  owner: boolean;
  send?: (cmd: Command) => Promise<void>;
  client?: string;
};
export function pointBalance(lots: Entity[], date: string) {
  return Math.max(
    0,
    lots.reduce((n, r) => {
      const available = (r.body?.points ?? 0) - (r.body?.spent ?? 0);
      return (
        n +
        (r.body?.expires && r.body.expires < date
          ? Math.min(0, available)
          : available)
      );
    }, 0),
  );
}
export default function CloudLoyalty({ records, owner, send, client }: Props) {
  const rules = records.find(
      (r) => r.collection === "register" && r.id === "loyalty-rules",
    ),
    b = rules?.body;
  const enabled = records.some(
    (r) =>
      r.collection === "register" && r.id === "features" && r.body?.loyalty,
  );
  const [redeeming, setRedeeming] = useState(false);
  const [message, say] = useState(""),
    [model, choose] = useState(b?.model ?? "visits");
  const history = records.filter(
    (r) =>
      r.collection === "register" &&
      r.body?.kind === "pointEvent" &&
      r.body.client === client,
  );
  const lots = records.filter(
    (r) =>
      r.collection === "register" &&
      r.body?.kind === "pointLot" &&
      r.body.client === client,
  );
  useEffect(() => {
    setRedeeming(false);
  }, [history.length, client]);
  if (client) {
    if (!enabled && !history.length) return null;
    const balance = pointBalance(lots, today()),
      threshold = b?.threshold ?? 0;
    return (
      <details className="profile-section">
        <summary>
          <Award size={18} /> {b?.name ?? "Fidelidade"}
        </summary>
        <strong>{balance} pontos</strong>
        {threshold > 0 && (
          <>
            <progress value={Math.min(balance, threshold)} max={threshold} />
            <p>
              {threshold} pontos por benefício · {b?.reward}
            </p>
          </>
        )}
        {enabled && rules && send && (
          <button
            disabled={balance < threshold || redeeming}
            onClick={async () => {
              if (redeeming) return;
              setRedeeming(true);
              try {
                await send({
                  action: "redeem",
                  target: client,
                  expected: rules.revision,
                });
                say("Resgate na fila de sincronização.");
              } catch (err) {
                say(String(err));
                setRedeeming(false);
              }
            }}
          >
            Registrar resgate
          </button>
        )}
        <details>
          <summary>Extrato e validade</summary>
          {history.length ? (
            history
              .slice()
              .sort((a, c) => c.revision - a.revision)
              .map((r) => (
                <p key={r.id}>
                  {r.body?.date} · {r.body?.name} · {r.body?.points} pontos
                </p>
              ))
          ) : (
            <p>Nenhum movimento.</p>
          )}
          {lots
            .filter(
              (r) =>
                r.body?.expires && (r.body.points ?? 0) > (r.body.spent ?? 0),
            )
            .map((r) => (
              <small key={r.id}>
                {(r.body?.points ?? 0) - (r.body?.spent ?? 0)} pontos válidos
                até {r.body?.expires}
              </small>
            ))}
        </details>
        {owner && enabled && send && (
          <details>
            <summary>Ajustar pontos</summary>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const f = new FormData(e.currentTarget);
                try {
                  await send({
                    action: "pointsAdjust",
                    target: client,
                    points: Number(f.get("points")),
                    reason: String(f.get("reason")),
                  });
                  say("Ajuste na fila de sincronização.");
                } catch (err) {
                  say(String(err));
                }
              }}
            >
              <label>
                Quantidade positiva ou negativa
                <input name="points" type="number" required />
              </label>
              <label>
                Motivo
                <input name="reason" required maxLength={250} />
              </label>
              <button>Confirmar ajuste</button>
            </form>
          </details>
        )}
        <p role="status">{message}</p>
      </details>
    );
  }
  if (!enabled) return null;
  return (
    <details className="commercial-panel">
      <summary>Regras de fidelidade</summary>
      <form
        key={rules?.revision}
        onSubmit={async (e) => {
          e.preventDefault();
          if (!send) return;
          const f = new FormData(e.currentTarget),
            v = (k: string) => String(f.get(k) ?? "");
          try {
            await send({
              action: "loyaltyRules",
              target: "loyalty-rules",
              expected: rules?.revision ?? 0,
              name: v("name"),
              model,
              minimum: cents(v("minimum")),
              unit: cents(v("unit") || "1"),
              threshold: Number(v("threshold")),
              days: Number(v("days")),
              reward: v("reward"),
              rewardType: v("rewardType"),
              useLimit: Number(v("limit")),
              packages: String(f.has("packages")),
              discounts: String(f.has("discounts")),
              products: JSON.stringify(
                records
                  .filter(
                    (r) => r.collection === "items" && f.has("produto:" + r.id),
                  )
                  .map((r) => r.id),
              ),
              services: records
                .filter(
                  (r) => r.body?.kind === "service" && Number(v(r.id)) > 0,
                )
                .map((r) => ({ item: r.id, quantity: Number(v(r.id)) })),
            });
            say("Regras na fila de sincronização.");
          } catch (err) {
            say(String(err));
          }
        }}
      >
        <fieldset disabled={!owner}>
          <label>
            Nome do programa
            <input name="name" required defaultValue={b?.name} />
          </label>
          <label>
            Acúmulo
            <select
              value={model}
              onChange={(e) => choose(e.target.value as typeof model)}
            >
              {sortedBy([
                ["visits","Uma visita por atendimento concluído"],
                ["spend","Pontos por valor recebido"],
                ["service","Pontos por serviço concluído"],
              ], entry => entry[1]).map(([value,label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
          {model === "spend" && (
            <label>
              Valor recebido por ponto (R$)
              <input
                name="unit"
                required
                defaultValue={decimal(Number(b?.unit ?? 1000))}
              />
            </label>
          )}
          <label>
            Valor recebido mínimo (R$)
            <input name="minimum" defaultValue={decimal(b?.minimum ?? 0)} />
          </label>
          <details>
            <summary>Serviços participantes</summary>
            <p>
              Informe os pontos por serviço. Para visitas e valor recebido,
              deixe em branco para incluir todos os serviços.
            </p>
            {sortedBy(records, row => row.body?.name ?? "")
              .filter((r) => r.body?.kind === "service")
              .map((r) => (
                <label key={r.id}>
                  {r.body?.name}
                  <input
                    type="number"
                    min={0}
                    max={10000}
                    name={r.id}
                    defaultValue={
                      b?.services?.find((s) => s.item === r.id)?.quantity
                    }
                  />
                </label>
              ))}
          </details>
          {model === "spend" && (
            <details>
              <summary>Produtos participantes</summary>
              <p>
                Sem seleção, todos os produtos são elegíveis. Descontos e
                recebimentos são rateados entre os itens da venda.
              </p>
              {sortedBy(records, row => row.body?.name ?? "")
                .filter((r) => r.collection === "items" && r.body && r.body.state !== "archived")
                .map((r) => (
                  <label key={r.id}>
                    <input
                      type="checkbox"
                      name={"produto:" + r.id}
                      defaultChecked={b?.products?.includes(r.id)}
                    />
                    {r.body?.name}
                  </label>
                ))}
            </details>
          )}
          <div className="field-grid">
            <label>
              Pontos por resgate
              <input
                type="number"
                min={1}
                name="threshold"
                defaultValue={b?.threshold ?? 5}
              />
            </label>
            <label>
              Validade dos pontos em dias
              <input
                type="number"
                min={0}
                name="days"
                defaultValue={b?.days || ""}
              />
            </label>
            <label>
              Limite de resgates por cliente
              <input
                type="number"
                min={0}
                name="limit"
                defaultValue={b?.useLimit || ""}
              />
            </label>
          </div>
          <label>
            Tipo de benefício
            <select name="rewardType" defaultValue={b?.rewardType ?? "custom"}>
              {sortedBy([
                ["fixed","Desconto fixo"], ["percent","Desconto percentual"],
                ["service","Serviço cortesia"], ["custom","Personalizado"],
              ], entry => entry[1]).map(([value,label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
          <label>
            Benefício oferecido
            <input
              required
              name="reward"
              defaultValue={b?.reward}
              placeholder="Ex.: spa labial de cortesia"
            />
          </label>
          <label>
            <input
              type="checkbox"
              name="packages"
              defaultChecked={b?.packages}
            />
            Incluir pacotes e combos
          </label>
          <label>
            <input
              type="checkbox"
              name="discounts"
              defaultChecked={b?.discounts}
            />
            Permitir compras com desconto
          </label>
          <button>Salvar programa</button>
        </fieldset>
      </form>
      <p role="status">{message}</p>
    </details>
  );
}
