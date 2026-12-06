import { CloudDownload } from "lucide-react";
import { useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  sealBackup,
  openProtectedBackup,
  newRecoveryKey,
} from "./protected-backup";
import DrivePanel from "./DrivePanel";
function download(contents: string, label: string) {
  const url = URL.createObjectURL(
    new Blob([contents], { type: "application/json" }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = "gestao-local-" + label + "-" + Date.now() + ".json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 3000);
}
export default function CloudBackup({
  client,
  workspace,
}: {
  client: SupabaseClient;
  workspace: string;
}) {
  const [key, setKey] = useState(""),
    [status, notify] = useState("");
  const [showKey, setShowKey] = useState(false);
  async function create() {
    const { data, error } = await client.rpc("gl_backup", { w: workspace });
    if (error) throw Error(error.message);
    return {
      revision: data.revision as number,
      contents: await sealBackup(
        data,
        {
          version: 1,
          businessId: workspace,
          revision: data.revision,
          source: crypto.randomUUID(),
        },
        key,
      ),
    };
  }
  async function restore(contents: string) {
    const { data } = await openProtectedBackup(contents, workspace, key);
    if (
      !confirm(
        "Restaurar o estabelecimento online para todos os usuários? A cópia anterior será baixada agora.",
      )
    )
      return;
    const before = await create();
    download(before.contents, "antes-da-restauracao");
    const result = await client.rpc("gl_restore", {
      w: workspace,
      expected: before.revision,
      snap: data,
    });
    if (result.error) throw Error(result.error.message);
    notify("Restauração confirmada na revisão " + result.data);
  }
  return (
    <details>
      <summary><CloudDownload size={17}/>Backup do estabelecimento online</summary>
      <p>
        Conclua a sincronização nos dispositivos para incluir as operações
        pendentes. Guarde a chave separadamente.
      </p>
      <button onClick={() => setKey(newRecoveryKey())}>Gerar chave</button>
      <label>
        Chave de recuperação
        <input
          type={showKey ? "text" : "password"}
          value={key}
          autoComplete="off"
          onChange={(e) => setKey(e.target.value)}
        />
      </label>
      <div className="quick-links">
        <button className="secondary" onClick={() => setShowKey(!showKey)}>
          {showKey ? "Ocultar chave" : "Mostrar chave"}
        </button>
        <button
          className="secondary"
          disabled={!key}
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(key);
              notify("Chave copiada.");
            } catch {
              notify("Não foi possível copiar a chave.");
            }
          }}
        >
          Copiar chave
        </button>
      </div>
      <button
        onClick={() =>
          create()
            .then((b) => download(b.contents, "online"))
            .catch((e) => notify(String(e)))
        }
      >
        Baixar cópia cifrada
      </button>
      <label>
        Restaurar arquivo
        <input
          type="file"
          accept=".json"
          onChange={async (e) => {
            try {
              const file = e.target.files?.[0];
              if (!file) return;
              if (file.size > 6000000) throw Error("Arquivo muito grande.");
              await restore(await file.text());
            } catch (err) {
              notify(String(err));
            }
          }}
        />
      </label>
      {import.meta.env.VITE_GOOGLE_DRIVE_CLIENT_ID && (
        <DrivePanel recoveryKey={key} remote={{ workspace, create, restore }} />
      )}
      <p role="status">{status}</p>
    </details>
  );
}
