import "fake-indexeddb/auto";
import { it, expect } from "vitest";
import Excel from "exceljs";
import { agenda } from "../src/database";
import { readPriReport, importPri } from "../src/pri-import";
import { newRecoveryKey } from "../src/protected-backup";
import { undoRestore } from "../src/restore";
it("importa nomes selecionados de Excel compatível, evita duplicatas e reverte", async () => {
  const book = new Excel.Workbook();
  book.creator = "Pri Beauty Financeiro";
  const sheet = book.addWorksheet("Relatório");
  sheet.addRows([
    ["Valores a receber · 01/12/2026 a 31/12/2026"],
    ["Data", "Cliente", "Serviço", "A receber"],
    ["04/12/2026", "Pessoa fictícia", "Serviço fictício", "R$ 100,00"],
  ]);
  const data = new Uint8Array(await book.xlsx.writeBuffer()).buffer;
  const rows = await readPriReport(data),
    id = crypto.randomUUID(),
    key = newRecoveryKey();
  expect(rows).toHaveLength(2);
  await agenda.establishments.add({
    id,
    name: "Loja",
    owner: "",
    contact: "",
    segment: "",
    theme: "light",
  });
  expect(await importPri(id, rows, key)).toEqual({ added: 2, skipped: 0 });
  expect(await importPri(id, rows, key)).toEqual({ added: 0, skipped: 2 });
  expect(await agenda.entries.where({ workspace: id }).count()).toBe(0);
  await undoRestore(id, key);
  expect(await agenda.names.where({ workspace: id }).count()).toBe(0);
});
