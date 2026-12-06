import { describe, it, expect } from "vitest";
import {
  initialHours,
  validateHours,
  suggestions,
  outsideHours,
  scheduleFor,
} from "../src/opening-hours";
describe("Expediente em horário local do estabelecimento", () => {
  it("conserva as sugestões antigas até a configuração e respeita todas as faixas", () => {
    expect(suggestions(undefined, "2030-06-10")).toHaveLength(20);
    const hours = initialHours();
    hours.week[0] = [
      { from: "09:15", to: "12:00" },
      { from: "13:00", to: "15:00" },
    ];
    hours.week[1] = [];
    expect(suggestions(hours, "2030-06-10", 20)).toContain("11:15");
    expect(suggestions(hours, "2030-06-10", 120)).toEqual(["09:15","09:45","13:00"]);
    expect(suggestions(hours, "2030-06-10")).toEqual([
      "09:15",
      "09:45",
      "10:15",
      "10:45",
      "13:00",
      "13:30",
      "14:00",
    ]);
    expect(outsideHours(hours, "2030-06-10T11:59", 2)).toBe(true);
    expect(outsideHours(hours, "2030-06-10T14:30", 30)).toBe(false);
    expect(suggestions(hours, "2030-06-11")).toEqual([]);
    hours.exceptions = [
      {
        from: "2030-06-11",
        to: "2030-06-13",
        label: "Plantão",
        periods: [{ from: "15:00", to: "17:00" }],
      },
    ];
    expect(scheduleFor(hours, "2030-06-11").label).toBe("Plantão");
    expect(outsideHours(hours, "2030-06-11T15:00", 90)).toBe(false);
  });
  it("rejeita faixas sobrepostas, datas excepcionais sobrepostas e fusos inválidos", () => {
    const h = initialHours();
    h.week[1].push({ from: "15:00", to: "18:00" });
    expect(validateHours(h)).toMatch(/faixas/);
    h.week[1] = [];
    h.exceptions = [
      { from: "2030-06-11", to: "2030-06-15", periods: [], label: "Férias" },
      { from: "2030-06-15", to: "2030-06-17", periods: [], label: "Folga" },
    ];
    expect(validateHours(h)).toMatch(/datas/);
    h.exceptions = [];
    h.zone = "Inválido";
    expect(validateHours(h)).toMatch(/fuso/);
  });
});
