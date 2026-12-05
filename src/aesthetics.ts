import { expenseCategories, serviceSuggestions } from "./suggestions";

// Positions are stored as a bit mask in the existing synchronized segment field.
// Append future areas at the end so older establishments keep their selections.
export const areas = [
  [
    "cabelo",
    "Salão e cabelo",
    "Salão de beleza",
    "Finalização|Terapia capilar",
    "Shampoo|Condicionador|Máscara capilar|Tonalizante|Coloração|Oxidante|Ampola|Protetor térmico|Óleo capilar|Leave-in",
  ],
  [
    "cilios",
    "Lash design e extensão de cílios",
    "Estúdio de cílios",
    "Coloração de cílios",
    "Fios|Cola para cílios|Removedor|Primer|Micropore|Pad de gel|Escovinha|Pinça|Higienizador|Anel para cola",
  ],
  [
    "sobrancelhas",
    "Design de sobrancelhas",
    "Estúdio de sobrancelhas",
    "Design de sobrancelhas",
    "Henna|Fixador|Lápis dermatográfico|Régua de design|Gel de sobrancelhas|Pinça|Linha|Tintura",
  ],
  [
    "facial",
    "Estética facial e limpeza de pele",
    "Estética facial",
    "Revitalização facial|Peeling|Spa labial|Drenagem facial|Fototerapia",
    "Máscara facial|Sérum|Creme hidratante|Sabonete facial|Argila|Esfoliante|Luvas|Touca descartável",
  ],
  [
    "corporal",
    "Estética corporal e drenagem",
    "Estética corporal",
    "Massagem modeladora|Detox corporal|Protocolo redutor|Tratamento corporal",
    "Óleo de massagem|Gel crioterápico|Luvas|Touca descartável",
  ],
  [
    "massagem",
    "Massagem e massoterapia",
    "Massoterapia",
    "Massagem modeladora",
    "Óleo de massagem|Creme de massagem|Lençol descartável",
  ],
  [
    "unhas",
    "Esmalteria, manicure e pedicure",
    "Esmalteria",
    "",
    "Esmalte|Base|Top coat|Gel para unhas|Lixa|Algodão|Removedor|Broca|Cabine UV/LED|Tips",
  ],
  [
    "micro",
    "Micropigmentação",
    "",
    "Micropigmentação|Retorno de micropigmentação",
    "Pigmento|Agulhas|Luvas",
  ],
  [
    "depilacao",
    "Depilação",
    "Depilação",
    "",
    "Cera depilatória|Espátula|Lenço depilatório",
  ],
  [
    "barbearia",
    "Barbearia",
    "Barbearia",
    "",
    "Pomada modeladora|Óleo para barba|Lâminas",
  ],
  [
    "maquiagem",
    "Maquiagem",
    "Maquiagem",
    "",
    "Base de maquiagem|Pincéis|Demaquilante",
  ],
  [
    "bronze",
    "Bronzeamento",
    "",
    "Sessão de bronzeamento",
    "Loção bronzeadora|Luvas descartáveis",
  ],
  [
    "labial",
    "Spa labial",
    "",
    "Spa labial",
    "Esfoliante labial|Hidratante labial",
  ],
] as const;
export type AreaId = (typeof areas)[number][0];

export function decodePractice(segment = "") {
  const tagged = /^gl1:([0-9a-z]+):([01]):([\s\S]*)$/.exec(segment);
  if (tagged) {
    const mask = parseInt(tagged[1], 36);
    return {
      selected: areas
        .filter((_, i) => Boolean(mask & (1 << i)))
        .map((a) => a[0]),
      enabled: tagged[2] === "1",
      custom: tagged[3],
    };
  }
  const match =
    segment &&
    areas.find(([, label, legacy]) => segment === label || segment === legacy);
  return {
    selected: match ? [match[0]] : [],
    enabled: true,
    custom: match ? "" : segment,
  };
}
export function encodePractice(
  selected: AreaId[],
  enabled: boolean,
  custom: string,
) {
  const mask = areas.reduce(
    (bits, [id], i) => (selected.includes(id) ? bits | (1 << i) : bits),
    0,
  );
  return (
    "gl1:" +
    mask.toString(36) +
    ":" +
    (enabled ? "1" : "0") +
    ":" +
    custom.trim()
  );
}
function unique(values: string[]) {
  const found = new Set<string>();
  return values.filter((value) => {
    const key = value.trim().toLocaleLowerCase("pt-BR");
    if (!key || found.has(key)) return false;
    found.add(key);
    return true;
  });
}
export function practiceSuggestions(
  segment: string | undefined,
  kind: "service" | "item" | "expense",
  existing: string[] = [],
) {
  const { selected, enabled } = decodePractice(segment);
  if (!enabled) return unique(existing);
  const chosen = areas.filter(([id]) => selected.includes(id));
  const options =
    kind === "expense"
      ? [
          ...(chosen.length
            ? [
                "Reposição de materiais profissionais",
                "Higienização do espaço",
                "Manutenção de equipamentos",
                "Descartáveis",
              ]
            : []),
          ...expenseCategories.filter((name) => name !== "Outros"),
        ]
      : chosen.flatMap(([, , legacy, services, products]) =>
          kind === "service"
            ? [...serviceSuggestions(legacy), ...services.split("|")]
            : products.split("|"),
        );
  return unique([...options, ...existing]);
}
