import { Import } from "lucide-react";
import { useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { openProtectedBackup } from "./protected-backup";
import { validateSnapshot } from "./restore";
export default function InitialTransfer({
  workspace,
  name,
  client,
  done,
}: {
  workspace: string;
  name: string;
  client: SupabaseClient;
  done: () => void;
}) {
  const [key, setKey] = useState(""),
    [file, setFile] = useState<File>(),
    [result, notify] = useState(""),
    [busy, lock] = useState(false);
  async function transfer() {
    if (!file || busy) return;
    lock(true);
    try {
      if (file.size > 6 * 1024 * 1024)
        throw Error("Limite desta transferência: 4 MB de conteúdo.");
      const { data, manifest } = await openProtectedBackup(
        await file.text(),
        workspace,
        key,
      );
      const checked = validateSnapshot(data, workspace);
      if (
        !confirm(
          "Transferir a cópia de " +
            checked.identity.name +
            " para " +
            name +
            " (" +
            workspace +
            ")?",
        )
      )
        return;
      const response = await client.rpc("gl_bootstrap", {
        w: workspace,
        op: manifest.source,
        s: { ...checked, version: 2 },
      });
      if (response.error) throw new Error(response.error.message);
      notify("Transferência confirmada. Revisão " + response.data);
      setKey("");
      done();
    } catch (err) {
      notify(String(err));
    } finally {
      lock(false);
    }
  }
  return (
    <details>
      <summary><Import size={17}/>Transferência inicial do dispositivo</summary>
      <p>
        Exporte a cópia cifrada em Configurações da versão local. O destino deve
        estar vazio e usar o UUID do estabelecimento da cópia.
      </p>
      <p>
        Destino · {name} · {workspace}
      </p>
      <label>
        Backup local
        <input
          type="file"
          accept=".json"
          onChange={(e) => setFile(e.target.files?.[0])}
        />
      </label>
      <label>
        Chave de recuperação
        <input
          type="password"
          value={key}
          onChange={(e) => setKey(e.target.value)}
        />
      </label>
      <button disabled={busy || !file} onClick={transfer}>
        Validar e transferir
      </button>
      <p role="status">{result}</p>
    </details>
  );
}
