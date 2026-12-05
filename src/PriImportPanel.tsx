import { useState } from "react";
import { identityRepository } from "./identity";
import { importPri, readPriReport, type Candidate } from "./pri-import";
export default function PriImportPanel({
  recoveryKey,
}: {
  recoveryKey: string;
}) {
  const [rows, setRows] = useState<Candidate[]>([]),
    [selected, choose] = useState<number[]>([]),
    [status, notify] = useState(""),
    [busy, lock] = useState(false);
  return (
    <details>
      <summary>Importar cadastros do Pri Beauty</summary>
      <p>
        No Pri Beauty, exporte em Excel o relatório Valores a receber,
        Faturamento por serviço ou Custos e rentabilidade. Selecione os nomes
        que deseja cadastrar.
      </p>
      <label>
        Relatório Excel
        <input
          type="file"
          accept=".xlsx"
          disabled={busy}
          onChange={async (e) => {
            const file = e.target.files?.[0];
            setRows([]);
            choose([]);
            if (!file) return;
            lock(true);
            try {
              if (file.size > 3000000) throw Error("Limite de 3 MB.");
              const parsed = await readPriReport(await file.arrayBuffer());
              setRows(parsed);
              notify(parsed.length + " nomes disponíveis.");
            } catch (err) {
              notify(String(err));
            } finally {
              lock(false);
            }
          }}
        />
      </label>
      {rows.map((r, i) => (
        <label key={i}>
          <input
            type="checkbox"
            checked={selected.includes(i)}
            onChange={(e) =>
              choose(
                e.target.checked
                  ? [...selected, i]
                  : selected.filter((n) => n !== i),
              )
            }
          />
          {r.kind === "client" ? "Cliente" : "Serviço"} · {r.name}
        </label>
      ))}
      <button
        disabled={busy || !selected.length}
        onClick={async () => {
          const target = await identityRepository.read();
          if (!target) {
            notify("Configure o estabelecimento.");
            return;
          }
          if (
            !confirm(
              "Importar os " +
                selected.length +
                " nomes selecionados em " +
                target.name +
                " e guardar a cópia anterior?",
            )
          )
            return;
          lock(true);
          try {
            const result = await importPri(
              target.id,
              selected.map((i) => rows[i]),
              recoveryKey,
            );
            notify(
              result.added +
                " adicionados · " +
                result.skipped +
                " já cadastrados. Use Recuperar cópia anterior para reverter a última importação com alterações.",
            );
            choose([]);
          } catch (err) {
            notify(String(err));
          } finally {
            lock(false);
          }
        }}
      >
        Importar selecionados
      </button>
      <p role="status">{status}</p>
    </details>
  );
}
