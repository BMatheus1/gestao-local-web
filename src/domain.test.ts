import { describe, it, expect } from "vitest";
import { cents, quantity } from "./domain";
describe("Valores brasileiros", () => {
  it("converte centavos sem erro de ponto flutuante", () => {
    expect(cents("1.234,56")).toBe(123456);
    expect(cents("0,29")).toBe(29);
    expect(() => cents("-1,00")).toThrow();
    expect(() => cents("1,999")).toThrow();
  });
  it("mantém precisão de milésimos em estoque", () => {
    expect(quantity("1,125")).toBe(1125);
    expect(() => quantity("1,1234")).toThrow();
  });
});
