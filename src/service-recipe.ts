import type { Entity } from "./cloud-sync";
import { quantity } from "./domain";
import { convert } from "./units";

export type RecipeLine = { item: string; quantity: number };

export function availableMaterial(row: Entity) {
  return row.collection === "items" && !!row.body && row.body.state !== "archived"
    && !["Revenda", "Equipamento"].includes(row.body.use ?? "");
}

export function materialUnits(stockUnit: string) {
  if (["g", "kg"].includes(stockUnit.toLowerCase())) return ["g", "kg"];
  if (["ml", "l"].includes(stockUnit.toLowerCase())) return ["ml", "l"];
  return [stockUnit];
}

export function usageQuantity(input: string, from: string, stockUnit: string) {
  const result = convert(quantity(input.trim()), from, stockUnit);
  if (!Number.isSafeInteger(result) || result <= 0 || result > 1000000000)
    throw Error("Informe uma quantidade positiva dentro do limite permitido.");
  return result;
}

export function materialCost(used: number, stock?: { value?: number; quantity?: number } | null) {
  const amount = stock?.quantity, value = stock?.value;
  if (!amount || value == null || !Number.isSafeInteger(amount) || amount <= 0 ||
      !Number.isSafeInteger(value) || value < 0 || !Number.isSafeInteger(used) || used <= 0) return undefined;
  const result = Number((BigInt(value) * BigInt(used) + BigInt(Math.floor(amount / 2))) / BigInt(amount));
  return Number.isSafeInteger(result) ? result : undefined;
}
