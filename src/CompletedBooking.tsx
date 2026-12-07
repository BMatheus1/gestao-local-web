import { sortedBy } from "./sorting";
import { useState, type FormEvent } from "react";
import { Pencil, RotateCcw, Trash2, History, ReceiptText } from "lucide-react";
import { cents, decimal, money } from "./domain";
import { businessToday, initialHours, outsideHours } from "./opening-hours";
import type { Command, Entity } from "./cloud-sync";
import WorkPanel from "./components/WorkPanel";
import FormActions from "./components/FormActions";

type Mode =
  | "completedEdit"
  | "completedReopen"
  | "completedDelete"
  | "completedReconcile";
type Props = {
  row: Entity;
  records: Entity[];
  send?: (cmd: Command) => Promise<void>;
};
const titles = {
  completedReconcile: "Conferir saldo dos recebimentos",
  completedEdit: "Editar atendimento",
  completedReopen: "Reabrir atendimento",
  completedDelete: "Excluir atendimento registrado por engano",
};
const dateLabel = (s?: string) =>
  s?.slice(0, 10).split("-").reverse().join("/") || "Data indisponível";

export default function CompletedBooking({ row, records, send }: Props) {
  const [modal, setModal] = useState<{
    mode: Mode;
    row: Entity;
    records: Entity[];
  } | null>(null);
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  function open(mode: Mode) {
    setError("");
    setModal({ mode, row, records });
  }
  const recorded = records
    .filter(
      (r) =>
        r.collection === "entries" &&
        r.body?.source === "bookings" &&
        r.body.origin === row.id,
    )
    .reduce((sum, r) => sum + (r.body?.amount ?? 0), 0);
  const mismatch = recorded !== (row.body?.paid ?? 0);
  const audit = records
    .filter((r) => r.collection === "audit" && r.body?.origin === row.id)
    .sort((a, b) => b.revision - a.revision);
  return (
    <>
      {send && (
        <div className="module-actions">
          <button
            type="button"
            className="secondary"
            onClick={() => open("completedEdit")}
          >
            <Pencil size={16} />
            Editar atendimento
          </button>
          <button
            type="button"
            className="secondary"
            onClick={() => open("completedReopen")}
          >
            <RotateCcw size={16} />
            Reabrir atendimento
          </button>
          {mismatch && (
            <button
              type="button"
              className="secondary"
              onClick={() => open("completedReconcile")}
            >
              <ReceiptText size={16} />
              Conferir saldo dos recebimentos
            </button>
          )}
          <button
            type="button"
            className="danger"
            onClick={() =>
              open(mismatch ? "completedReconcile" : "completedDelete")
            }
          >
            <Trash2 size={16} />
            Excluir atendimento registrado por engano
          </button>
        </div>
      )}
      <details>
        <summary>
          <History size={16} /> Histórico do atendimento
        </summary>
        {audit.length ? (
          audit.map((r) => (
            <p key={r.id}>
              {dateLabel(r.body?.at || r.body?.date)} ·{" "}
              {(
                {
                  booking: "Cadastro",
                  status: "Mudança de situação",
                  payment: "Pagamento ou estorno",
                  consume: "Consumo de materiais",
                  entryEdit: "Correção de pagamento",
                  entryDelete: "Exclusão de pagamento",
                  amend: "Correção de valor",
                  completedEdit: "Edição",
                  completedReopen: "Reabertura",
                  completedReconcile: "Conciliação dos recebimentos",
                } as Record<string, string>
              )[r.body?.action ?? ""] ?? "Alteração"}
              {r.body?.reason && " · " + r.body.reason}
            </p>
          ))
        ) : (
          <p>Sem alterações registradas.</p>
        )}
      </details>
      {modal && send && (
        <BookingPanel
          {...modal}
          error={error}
          busy={busy}
          close={() => setModal(null)}
          submit={async (cmd) => {
            if (busy) return;
            setBusy(true);
            setError("");
            try {
              await send(cmd);
              setModal(null);
            } catch (e) {
              setError(String(e));
            } finally {
              setBusy(false);
            }
          }}
        />
      )}
    </>
  );
}

function BookingPanel({
  mode,
  row,
  records,
  error,
  busy,
  close,
  submit,
}: {
  mode: Mode;
  row: Entity;
  records: Entity[];
  error: string;
  busy: boolean;
  close: () => void;
  submit: (cmd: Command) => Promise<void>;
}) {
  const b = row.body!,
    del = mode === "completedDelete",
    edit = mode === "completedEdit";
  const payments = records.filter(
    (r) =>
      r.collection === "entries" &&
      r.body?.source === "bookings" &&
      r.body.origin === row.id,
  );
  const moves = records.filter(
    (r) =>
      r.collection === "moves" &&
      (r.body?.origin === row.id ||
        (b.id != null &&
          r.body?.origin === "Consumo" &&
          r.id === "consumo-" + b.id + "-" + r.body.item)),
  );
  const lot = records.find(
    (r) =>
      r.collection === "register" &&
      r.id === "points:bookings:" + row.id &&
      r.body,
  );
  const contract = records.find(
    (r) => r.collection === "sales" && r.id === b.contractId && r.body,
  );
  const cost =
    b.materialCost ?? moves.reduce((sum, r) => sum + (r.body?.cost ?? 0), 0);
  const hasMaterials = !!moves.length || cost !== 0;
  const hours = records.find(
    (r) => r.collection === "register" && r.id === "opening-hours",
  )?.body?.hours;
  const [start, setStart] = useState(b.start?.slice(0, 16) ?? "");
  const [invalid, setInvalid] = useState("");
  const [cash, setCash] = useState(""),
    [materials, setMaterials] = useState("");
  const linkedClient = !!contract || !!payments.length || !!b.paid || !!lot;
  const slotCheck =
    !del && (mode === "completedReopen" || start !== b.start?.slice(0, 16));
  const vars = (kind: string) =>
    sortedBy(records, row => row.body?.name ?? "").filter((r) => r.collection === "names" && r.body?.kind === kind);
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget),
      field = (key: string) => String(data.get(key) ?? "");
    const linked = [...payments, ...moves];
    if (contract) linked.push(contract);
    if (lot) linked.push(lot);
    if (materials === "reverse")
      linked.push(
        ...records.filter(
          (r) =>
            r.collection === "items" &&
            moves.some((m) => m.body?.item === r.id),
        ),
      );
    const cmd: Command = {
      action: mode,
      target: row.id,
      expected: row.revision,
      reason: field("reason"),
      dependencies: JSON.stringify(
        Object.fromEntries(
          linked.map((r) => [r.collection + ":" + r.id, r.revision]),
        ),
      ),
    };
    if (mode === "completedReconcile")
      cmd.confirmed = data.has("confirmed") ? "yes" : "";
    else if (del) Object.assign(cmd, { payments: cash, materials });
    else {
      cmd.start = start;
      if (data.has("outside")) cmd.outsideConfirmed = "yes";
      if (edit) {
        try {
          cmd.amount = cents(field("amount"));
        } catch (e) {
          setInvalid(String(e));
          return;
        }
        Object.assign(cmd, {
          name: field("name"),
          notes: field("notes"),
          client: linkedClient ? (b.client ?? "") : field("client"),
          service:
            contract || hasMaterials ? (b.service ?? "") : field("service"),
        });
      }
    }
    await submit(cmd);
  }
  return (
    <WorkPanel
      open
      title={titles[mode]}
      compact={del || !edit}
      icon={del ? <Trash2 size={19} /> : undefined}
      close={close}
    >
      <form onSubmit={save}>
        <fieldset disabled={busy}>
          <div className="form-summary">
            <strong>{b.name}</strong>
            <small>
              {dateLabel(b.start ?? b.date)} · {b.start?.slice(11, 16)} ·{" "}
              {money(b.amount ?? 0)}
            </small>
          </div>
          {edit && (
            <>
              <label>
                Descrição
                <input
                  required
                  name="name"
                  defaultValue={b.name}
                  maxLength={120}
                />
              </label>
              <div className="field-grid">
                {(["client", "service"] as const).map((key) => (
                  <label key={key}>
                    {key === "client" ? "Cliente" : "Serviço"}
                    <select
                      name={key}
                      defaultValue={b[key] ?? ""}
                      disabled={
                        key === "client"
                          ? linkedClient
                          : !!contract || hasMaterials
                      }
                    >
                      <option value="">Sem cadastro</option>
                      {vars(key).map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.body?.name}
                        </option>
                      ))}
                    </select>
                  </label>
                ))}
              </div>
              {(linkedClient || hasMaterials) && (
                <small>
                  Vínculos com contrato, materiais, recebimentos ou pontos
                  protegem os campos correspondentes.
                </small>
              )}
              <label>
                Valor contratado
                <input
                  name="amount"
                  required
                  inputMode="decimal"
                  readOnly={!!contract}
                  defaultValue={decimal(b.amount ?? 0)}
                />
              </label>
              <label>
                Observações
                <textarea
                  name="notes"
                  rows={2}
                  maxLength={250}
                  defaultValue={b.notes}
                />
              </label>
            </>
          )}
          {(edit || mode === "completedReopen") && (
            <label>
              Data e horário
              <input
                type="datetime-local"
                value={start}
                required={mode === "completedReopen" || !!b.start}
                max={
                  edit
                    ? businessToday(hours ?? initialHours()) + "T23:59"
                    : undefined
                }
                onChange={(e) => setStart(e.target.value)}
              />
            </label>
          )}
          {(edit || mode === "completedReopen") &&
            slotCheck &&
            start &&
            hours &&
            outsideHours(hours, start, b.duration ?? 60) && (
              <label>
                <input type="checkbox" name="outside" required />
                Autorizar horário fora do expediente
              </label>
            )}
          {mode === "completedReopen" && (
            <p className="form-impact">
              O atendimento voltará a Confirmado. Os recebimentos e materiais já
              registrados serão preservados.
            </p>
          )}
          {mode === "completedReconcile" && (
            <>
              <p className="form-impact">
                O total pago do atendimento é {money(b.paid ?? 0)}. Os
                recebimentos e estornos no caixa somam{" "}
                {money(
                  payments.reduce((sum, p) => sum + (p.body?.amount ?? 0), 0),
                )}
                .
              </p>
              {payments.map((p) => (
                <div key={p.id}>
                  {dateLabel(p.body?.date)} · {money(p.body?.amount ?? 0)}
                </div>
              ))}
              <p>
                Confira os comprovantes. Após conciliar, registre qualquer
                pagamento real que esteja faltando com a data original. Depois,
                volte à exclusão.
              </p>
              <label>
                <input type="checkbox" name="confirmed" required />
                Conferi os lançamentos e quero usar a soma do caixa como total
                pago.
              </label>
            </>
          )}
          {del && (
            <>
              <p className="form-impact">
                O atendimento sairá da agenda, do faturamento e da contagem de
                atendimentos da cliente.
              </p>
              <p>
                Recebido {money(b.paid ?? 0)} · Pendente{" "}
                {money((b.amount ?? 0) - (b.paid ?? 0))}
              </p>
              {payments.length > 0 && (
                <fieldset>
                  <legend>Recebimentos e estornos</legend>
                  {payments.map((p) => (
                    <div key={p.id}>
                      {(p.body?.amount ?? 0) < 0 ? "Estorno" : "Recebimento"} ·{" "}
                      {dateLabel(p.body?.date)} · {money(p.body?.amount ?? 0)}
                    </div>
                  ))}
                  <label>
                    <input
                      type="radio"
                      name="payments"
                      value="credit"
                      required
                      onChange={(e) => setCash(e.target.value)}
                    />
                    Preservar o histórico e manter o saldo como crédito da
                    cliente
                  </label>
                  <label>
                    <input
                      type="radio"
                      name="payments"
                      value="incorrect"
                      required
                      onChange={(e) => setCash(e.target.value)}
                    />
                    Excluir os lançamentos financeiros registrados por engano
                  </label>
                </fieldset>
              )}
              {hasMaterials && (
                <fieldset>
                  <legend>Consumo de materiais · {money(cost)}</legend>
                  <label>
                    <input
                      type="radio"
                      name="materials"
                      required
                      onChange={() => setMaterials("keep")}
                    />
                    Manter o consumo real e o custo no histórico de estoque
                  </label>
                  {!!moves.length && (
                    <label>
                      <input
                        type="radio"
                        name="materials"
                        required
                        onChange={() => setMaterials("reverse")}
                      />
                      Repor as quantidades baixadas por engano pelo custo
                      registrado
                    </label>
                  )}
                </fieldset>
              )}
              {contract && (
                <p>
                  Uma sessão de {contract.body?.name} será liberada. Os
                  pagamentos da contratação serão preservados.
                </p>
              )}
              {lot && (
                <p>
                  Os pontos deste atendimento serão recalculados. Os resgates
                  permanecem no histórico.
                </p>
              )}
            </>
          )}
          <label>
            Motivo da correção (opcional)
            <input name="reason" maxLength={250} />
          </label>
          {(invalid || error) && <p role="alert">{invalid || error}</p>}
          <FormActions
            back={close}
            submit={
              mode === "completedReconcile"
                ? "Conciliar total pago"
                : del
                  ? "Confirmar exclusão"
                  : edit
                    ? "Salvar alterações"
                    : "Confirmar reabertura"
            }
            danger={del}
            busy={busy}
          />
        </fieldset>
      </form>
    </WorkPanel>
  );
}
