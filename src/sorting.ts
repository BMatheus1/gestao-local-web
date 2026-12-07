const collator = new Intl.Collator("pt-BR", { sensitivity: "base", numeric: true });

export function searchKey(value: string) {
  return value.trim().normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase("pt-BR");
}

export function compareNames(left: string, right: string) {
  const a = left.trim(), b = right.trim();
  const other = (name: string) => /^outr[oa]s?$/i.test(name);
  return Number(other(a)) - Number(other(b)) || collator.compare(a, b);
}

export function sortedBy<T>(values: readonly T[], label: (value: T) => string): T[] {
  return [...values].sort((a, b) => compareNames(label(a), label(b)));
}

export function sortedNames(values: readonly string[]) {
  return sortedBy(values, value => value);
}
