import { it, expect } from "vitest";
import { availableStarts } from "./availability";
import type { Appointment } from "./domain";
it("sugere horários que cabem entre compromissos e ignora cancelamentos", () => {
  const a: Appointment = {
    id: 1,
    client_id: 1,
    service_id: 1,
    start: "2026-11-08T09:30",
    duration: 30,
    price: 0,
    status: "Confirmado",
    notes: "",
  };
  expect(
    availableStarts(
      [a, { ...a, id: 2, start: "2026-11-08T10:15", status: "Cancelado" }],
      "2026-11-08",
      30,
      "09:00",
      "11:00",
    ),
  ).toEqual(["09:00", "10:00", "10:15", "10:30"]);
});
