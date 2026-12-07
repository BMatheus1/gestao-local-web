import { describe, expect, it } from "vitest";
import { materialCost, materialUnits, usageQuantity } from "../src/service-recipe";

describe("ficha técnica com saldo e valor reais de estoque", () => {
  it("precifica 20 ml de 500 ml adquiridos por R$ 50", () => {
    expect(materialCost(usageQuantity("20","ml","ml"),{quantity:500000,value:5000})).toBe(200);
    expect(materialCost(usageQuantity("0,020","l","ml"),{quantity:500000,value:5000})).toBe(200);
  });
  it("converte peso e mantém a precisão nas unidades cadastradas", () => {
    expect(usageQuantity("15","g","kg")).toBe(15);
    expect(usageQuantity("1,250","par","par")).toBe(1250);
    expect(materialUnits("par")).toEqual(["par"]);
    expect(()=>usageQuantity("1","kg","l")).toThrow();
    expect(()=>usageQuantity("0,001","g","kg")).toThrow();
    expect(()=>usageQuantity("0","un","un")).toThrow();
  });
  it("distingue custo zero de saldo desconhecido e arredonda por material", () => {
    expect(materialCost(1000,{quantity:2000,value:101})).toBe(51);
    expect(materialCost(1000,{quantity:2000,value:0})).toBe(0);
    expect(materialCost(1000,{quantity:0,value:0})).toBeUndefined();
    expect(materialCost(1000,{quantity:2000})).toBeUndefined();
  });
});
