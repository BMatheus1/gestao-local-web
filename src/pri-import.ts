import { agenda } from "./database";
import { snapshot } from "./archive";
import { sealBackup } from "./protected-backup";
import { audit } from "./accounts";
export type Candidate = { kind: "client" | "service"; name: string };
const layouts = [
  {
    title: "Valores a receber",
    headers: ["Data", "Cliente", "Serviço", "A receber"],
    fields: [
      [2, "client"],
      [3, "service"],
    ],
  },
  {
    title: "Faturamento por serviço",
    headers: ["Serviço", "Atendimentos", "Faturamento"],
    fields: [[1, "service"]],
  },
  {
    title: "Custos e rentabilidade",
    headers: [
      "Serviço",
      "Faturamento",
      "Custo direto",
      "Taxas",
      "Contribuição",
      "Margem",
    ],
    fields: [[1, "service"]],
  },
] as const;
const key = (c: { kind: string; name: string }) =>
  c.kind + "|" + c.name.trim().normalize("NFC").toLocaleLowerCase("pt-BR");
function checkArchive(data: ArrayBuffer) {
  const v = new DataView(data),
    len = v.byteLength;
  if (len < 22 || len > 3_000_000)
    throw Error("O relatório deve ter até 3 MB.");
  let end = len - 22;
  while (
    end >= Math.max(0, len - 65557) &&
    v.getUint32(end, true) !== 0x06054b50
  )
    end--;
  if (
    end < 0 ||
    v.getUint32(end, true) !== 0x06054b50 ||
    v.getUint16(end + 10, true) > 150
  )
    throw Error("Formato XLSX inválido.");
  let pos = v.getUint32(end + 16, true),
    expanded = 0;
  for (let i = 0; i < v.getUint16(end + 10, true); i++) {
    if (pos + 46 > end || v.getUint32(pos, true) !== 0x02014b50)
      throw Error("Estrutura XLSX inválida.");
    expanded += v.getUint32(pos + 24, true);
    if (expanded > 12_000_000) throw Error("Relatório muito grande.");
    pos +=
      46 +
      v.getUint16(pos + 28, true) +
      v.getUint16(pos + 30, true) +
      v.getUint16(pos + 32, true);
  }
}
export async function readPriReport(data: ArrayBuffer) {
  checkArchive(data);
  const { default: Excel } = await import("exceljs"),
    book = new Excel.Workbook();
  await book.xlsx.load(data);
  const sheet = book.getWorksheet("Relatório"),
    title = sheet?.getCell("A1").value;
  const layout = layouts.find(
    (l) => typeof title === "string" && title.startsWith(l.title + " · "),
  );
  if (
    book.creator !== "Pri Beauty Financeiro" ||
    !sheet ||
    !layout ||
    book.worksheets.length !== 1 ||
    sheet.rowCount > 10000 ||
    layout.headers.some((v, i) => sheet.getCell(2, i + 1).value !== v)
  )
    throw Error("Selecione um relatório Excel compatível do Pri Beauty.");
  const records = new Map<string, Candidate>();
  for (let row = 3; row <= sheet.rowCount; row++)
    for (const [col, kind] of layout.fields) {
      const value = sheet.getCell(row, col).value;
      if (typeof value !== "string" || !value.trim() || value.trim() === "—")
        continue;
      if (value.trim().length > 120)
        throw Error("Nome excede 120 caracteres na linha " + row);
      const c = { kind, name: value.trim() };
      records.set(key(c), c);
    }
  return [...records.values()];
}
export async function importPri(
  workspace: string,
  selected: Candidate[],
  recoveryKey: string,
) {
  const before = await snapshot(workspace),
    existing = new Set(before.data.names.map(key));
  const add = selected.filter((c) => {
    const k = key(c);
    if (existing.has(k)) return false;
    existing.add(k);
    return true;
  });
  if (!add.length) return { added: 0, skipped: selected.length };
  const saved = await sealBackup(
    before,
    {
      version: 1,
      businessId: workspace,
      revision: 0,
      source: crypto.randomUUID(),
    },
    recoveryKey,
  );
  await agenda.transaction("rw", agenda.tables, async () => {
    if (JSON.stringify(before) !== JSON.stringify(await snapshot(workspace)))
      throw Error("Os dados mudaram. Repita a importação.");
    await agenda.table("recovery").put({ workspace, saved });
    await agenda.names.bulkAdd(
      add.map((c) => ({ ...c, workspace, revision: 1 })),
    );
    await audit(workspace, "Importação Pri Beauty", workspace, {
      adicionados: add.length,
      existentes: selected.length - add.length,
    });
  });
  return { added: add.length, skipped: selected.length - add.length };
}
