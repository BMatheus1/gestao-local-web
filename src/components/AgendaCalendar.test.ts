import { it, expect } from "vitest";
import { calendarRange } from "./AgendaCalendar";
it("calcula semana de segunda a domingo e mês com ano bissexto", () => {
  expect(calendarRange("2026-11-08", "week")).toEqual({
    from: "2026-11-02",
    to: "2026-11-08",
  });
  expect(calendarRange("2024-02-19", "month")).toEqual({
    from: "2024-02-01",
    to: "2024-02-29",
  });
  expect(calendarRange("2026-11-08", "day")).toEqual({
    from: "2026-11-08",
    to: "2026-11-08",
  });
});
