import { sortedNames } from "./sorting";
import { useEffect, useMemo, useRef, useState } from "react";
import { Clock3, Plus, X } from "lucide-react";
import {
  hoursConflicts,
  scheduledRows,
  initialHours,
  validateHours,
  weekdays,
  type Hours,
  type Period,
} from "./opening-hours";
import type { CloudCache, Entity } from "./cloud-sync";

function Periods({
  value,
  set,
}: {
  value: Period[];
  set: (next: Period[]) => void;
}) {
  return (
    <div className="hours-periods">
      {value.map((period, i) => (
        <div key={i} className="hours-period">
          {(["from", "to"] as const).map((key, index) => (
            <label key={key}>
              {index ? "Até" : "Das"}
              <input
                type="time"
                required
                value={period[key]}
                onChange={(e) =>
                  set(
                    value.map((p, k) =>
                      k === i ? { ...p, [key]: e.target.value } : p,
                    ),
                  )
                }
              />
            </label>
          ))}
          <button
            type="button"
            className="secondary"
            aria-label={"Remover faixa " + (i + 1)}
            onClick={() => set(value.filter((_, k) => k !== i))}
          >
            <X size={16} />
          </button>
        </div>
      ))}
      <button
        type="button"
        className="secondary"
        onClick={() =>
          set([
            ...value,
            {
              from: value.length ? "" : "09:00",
              to: value.length ? "" : "18:00",
            },
          ])
        }
      >
        <Plus size={15} /> Faixa de horário
      </button>
    </div>
  );
}
export default function HoursEditor({
  db,
  entity,
  changed,
  queued,
  records,
}: {
  records: Entity[];
  queued: boolean;
  db: CloudCache;
  entity?: Entity;
  changed: () => void;
}) {
  const box = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    if (location.hash === "#horarios")
      box.current?.scrollIntoView({ block: "start" });
  }, []);
  const defaults = useMemo(initialHours, []);
  const [local, edit] = useState<{ draft: Hours; revision: number }>();
  const draft = local?.draft ?? entity?.body?.hours ?? defaults;
  const revision = entity?.revision ?? 0;
  const stale = local && local.revision !== revision;
  const set = (next: Hours) => {
    edit({ draft: next, revision: local?.revision ?? revision });
    box.current
      ?.querySelector("form")
      ?.dispatchEvent(new Event("input", { bubbles: true }));
  };
  const affected = useMemo(
    () => hoursConflicts(draft, scheduledRows(records)).size,
    [draft, records],
  );
  const [day, pick] = useState(0),
    [copies, copy] = useState<number[]>([]),
    [msg, say] = useState(""),
    [busy, lock] = useState(false);
  function putDay(periods: Period[]) {
    set({
      ...draft,
      week: draft.week.map((v, i) => (i === day ? periods : v)),
    });
  }
  return (
    <details
      ref={box}
      className="hours-editor"
      open={location.hash === "#horarios" || undefined}
      id="horarios"
    >
      <summary>
        <Clock3 size={18} />
        Horários de funcionamento
      </summary>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (stale || queued || busy) return;
          const form = e.currentTarget;
          const error = validateHours(draft);
          if (error) {
            say(error);
            return;
          }
          lock(true);
          try {
            await db.enqueueCommand({
              action: "openingHours",
              target: "opening-hours",
              expected: revision,
              settings: JSON.stringify(draft),
            });
            changed();
            edit(undefined);
            form.dispatchEvent(new Event("reset", { bubbles: true }));
            say("Horários salvos neste dispositivo para sincronização.");
          } catch {
            say("Não foi possível salvar os horários.");
          } finally {
            lock(false);
          }
        }}
      >
        <fieldset disabled={queued || busy}>
          <label>
            Fuso do estabelecimento
            <input
              required
              value={draft.zone}
              list="hours-zones"
              onChange={(e) => set({ ...draft, zone: e.target.value })}
            />
          </label>
          <datalist id="hours-zones">
            {sortedNames([
              "America/Sao_Paulo",
              "America/Manaus",
              "America/Rio_Branco",
              "America/Noronha",
              "Europe/Lisbon",
            ]).map((z) => (
              <option key={z}>{z}</option>
            ))}
          </datalist>
          <label>
            Intervalo entre atendimentos (minutos)
            <input
              type="number"
              min="0"
              max="240"
              required
              value={draft.gap}
              onChange={(e) => set({ ...draft, gap: Number(e.target.value) })}
            />
          </label>
          <label>
            Dia da semana
            <select
              value={day}
              onChange={(e) => {
                pick(Number(e.target.value));
                copy([]);
              }}
            >
              {weekdays.map((label, i) => (
                <option key={label} value={i}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label className="hours-toggle">
            <input
              type="checkbox"
              checked={draft.week[day].length > 0}
              onChange={(e) =>
                putDay(e.target.checked ? [{ from: "09:00", to: "18:00" }] : [])
              }
            />
            {draft.week[day].length ? "Aberto" : "Fechado"}
          </label>
          {!!draft.week[day].length && (
            <>
              <Periods value={draft.week[day]} set={putDay} />
              <small>Separe as faixas para reservar almoço ou pausas.</small>
            </>
          )}
          <details>
            <summary>Copiar para outros dias</summary>
            <div className="hours-copy">
              {weekdays.map(
                (label, i) =>
                  i !== day && (
                    <label key={label}>
                      <input
                        type="checkbox"
                        checked={copies.includes(i)}
                        onChange={(e) =>
                          copy(
                            e.target.checked
                              ? [...copies, i]
                              : copies.filter((v) => v !== i),
                          )
                        }
                      />
                      {label}
                    </label>
                  ),
              )}
            </div>
            <button
              type="button"
              className="secondary"
              disabled={!copies.length}
              onClick={() => {
                set({
                  ...draft,
                  week: draft.week.map((v, i) =>
                    copies.includes(i) ? [...draft.week[day]] : v,
                  ),
                });
                copy([]);
              }}
            >
              Copiar horários
            </button>
          </details>
          <h3>Datas excepcionais</h3>
          {draft.exceptions.map((ex, i) => {
            const patch = (p: Partial<typeof ex>) =>
              set({
                ...draft,
                exceptions: draft.exceptions.map((s, k) =>
                  k === i ? { ...s, ...p } : s,
                ),
              });
            return (
              <fieldset key={i}>
                <label>
                  Motivo
                  <input
                    required
                    maxLength={100}
                    value={ex.label}
                    onChange={(e) => patch({ label: e.target.value })}
                  />
                </label>
                <label>
                  Primeira data
                  <input
                    required
                    type="date"
                    value={ex.from}
                    onChange={(e) =>
                      patch({
                        from: e.target.value,
                        to:
                          !ex.to || ex.to === ex.from ? e.target.value : ex.to,
                      })
                    }
                  />
                </label>
                <label>
                  Última data
                  <input
                    required
                    type="date"
                    value={ex.to}
                    min={ex.from}
                    onChange={(e) => patch({ to: e.target.value })}
                  />
                </label>
                <small>
                  {ex.periods.length
                    ? "Funcionamento especial"
                    : "Fechado neste período"}
                </small>
                <Periods
                  value={ex.periods}
                  set={(periods) => patch({ periods })}
                />
                <button
                  className="secondary"
                  type="button"
                  onClick={() =>
                    set({
                      ...draft,
                      exceptions: draft.exceptions.filter((_, k) => k !== i),
                    })
                  }
                >
                  Remover exceção
                </button>
              </fieldset>
            );
          })}
          <button
            type="button"
            className="secondary"
            onClick={() =>
              set({
                ...draft,
                exceptions: [
                  ...draft.exceptions,
                  { from: "", to: "", label: "", periods: [] },
                ],
              })
            }
          >
            Adicionar exceção
          </button>
        </fieldset>
        {affected > 0 && (
          <p role="status">
            {affected} atendimento(s) ativo(s) em conflito com estes horários.
            Confira os registros sinalizados na agenda.
          </p>
        )}
        {stale && (
          <p role="alert">
            Os horários foram alterados em outro dispositivo.{" "}
            <button type="button" onClick={() => edit(undefined)}>
              Carregar horários atuais
            </button>
          </p>
        )}
        <button disabled={busy || queued || !!stale}>
          {queued ? "Aguardando sincronização" : "Salvar horários"}
        </button>
        <p role="status">{msg}</p>
      </form>
    </details>
  );
}
