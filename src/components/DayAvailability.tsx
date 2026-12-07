import { useState } from "react";
import { type Hours, scheduleFor } from "../opening-hours";

export default function DayAvailability({
  hours,
  day,
  slots,
  create,
}: {
  hours: Hours;
  day: string;
  slots?: string[];
  create?: (date: string, time: string) => void;
}) {
  const [time, choose] = useState("");
  const { periods } = scheduleFor(hours, day);
  return (
    <details className="day-availability">
      <summary>Ver outros horários</summary>
      <div>
        {periods.length ? (
          <>
            <p>
              Expediente · {periods.map((p) => p.from + "–" + p.to).join(" · ")}
            </p>
            {periods.slice(1).map(
              (p, i) =>
                periods[i].to < p.from && (
                  <p key={p.from}>
                    Pausa · {periods[i].to}–{p.from}
                  </p>
                ),
            )}
            <p>
              Fora do expediente · antes de {periods[0].from} e a partir de{" "}
              {periods[periods.length - 1].to}
            </p>
          </>
        ) : (
          <p>Dia fechado</p>
        )}
        {slots && create && (
          <div className="hours-slots">
            {slots.map((t) => (
              <button
                type="button"
                className="secondary"
                key={t} data-date={day} data-time={t}
                onClick={() => create(day, t)}
              >
                {t}
              </button>
            ))}
          </div>
        )}
        {create && (
          <div className="hours-custom">
            <label>
              Outro horário
              <input
                type="time"
                value={time}
                onChange={(e) => choose(e.target.value)}
              />
            </label>
            <button
              className="secondary"
              type="button"
              disabled={!time}
              onClick={() => create(day, time)}
            >
              Agendar
            </button>
          </div>
        )}
      </div>
    </details>
  );
}
