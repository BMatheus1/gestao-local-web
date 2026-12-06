/** Monetary values are cents; percentages are hundredths of one percent. */
export function priceEstimate(
  base: number,
  fee: number,
  commission: number,
  margin: number,
  simulate?: number,
) {
  const inputs = [
    base,
    fee,
    commission,
    margin,
    ...(simulate === undefined ? [] : [simulate]),
  ];
  if (inputs.some((n) => !Number.isSafeInteger(n) || n < 0))
    throw Error("Revise os valores informados.");
  const rates = fee + commission;
  if (rates + margin >= 10000)
    throw Error("Taxas, comissão e margem devem somar menos de 100%.");
  const rounded = (a: number, b: number, c: number) => {
    const n = Number(
      (BigInt(a) * BigInt(b) + BigInt(Math.floor(c / 2))) / BigInt(c),
    );
    if (!Number.isSafeInteger(n)) throw Error("Valor fora do limite.");
    return n;
  };
  const minimum = Number(
    (BigInt(base) * 10000n + BigInt(9999 - rates)) / BigInt(10000 - rates),
  );
  const suggested = rounded(base, 10000, 10000 - rates - margin),
    price = simulate ?? suggested;
  const fees = rounded(price, fee, 10000),
    commissions = rounded(price, rates, 10000) - fees;
  const profit = price - base - fees - commissions;
  return {
    base,
    minimum,
    suggested,
    price,
    fees,
    commissions,
    profit,
    margin: price ? profit / price : 0,
    markup: base ? (price - base) / base : 0,
  };
}
