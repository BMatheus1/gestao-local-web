import { useEffect, useState } from "react";
import { archive } from "./archive";
import { restore } from "./restore";
import { identityRepository } from "./identity";
import { googleDriveBackup } from "./google-drive";
type Grant = { access_token?: string; error?: string };
type GIS = {
  accounts: {
    oauth2: {
      initTokenClient: (cfg: {
        client_id: string;
        scope: string;
        callback: (g: Grant) => void;
        error_callback: () => void;
      }) => { requestAccessToken: () => void };
      revoke: (t: string, cb: () => void) => void;
    };
  };
};
export type RemoteBackup = {
  workspace: string;
  create: () => Promise<{ contents: string; revision: number }>;
  restore: (contents: string) => Promise<void>;
};
export default function DrivePanel({
  recoveryKey,
  remote,
}: {
  recoveryKey: string;
  remote?: RemoteBackup;
}) {
  const [ready, setReady] = useState(false),
    [token, setToken] = useState(""),
    [message, notify] = useState(""),
    [files, list] = useState<{ id: string; createdTime: string }[]>([]),
    [busy, lock] = useState(false);
  const gis = () => (window as Window & { google?: GIS }).google;
  useEffect(() => {
    if (gis()) {
      setReady(true);
      return;
    }
    const script = document.createElement("script");
    script.src = "https://accounts.google.com/gsi/client";
    script.async = true;
    script.onload = () => setReady(true);
    script.onerror = () => notify("Google indisponível.");
    document.head.appendChild(script);
    return () => script.remove();
  }, []);
  async function refresh(access: string) {
    const workspace =
      remote?.workspace ?? (await identityRepository.read())?.id;
    if (!workspace) throw Error("Configure o estabelecimento.");
    const params = new URLSearchParams({
      spaces: "appDataFolder",
      q:
        "trashed=false and appProperties has { key='workspace' and value='" +
        workspace +
        "' } and appProperties has { key='format' and value='" +
        (remote ? "cloud" : "local") +
        "' }",
      fields: "files(id,createdTime)",
      orderBy: "createdTime desc",
      pageSize: "100",
    });
    const r = await fetch(
      "https://www.googleapis.com/drive/v3/files?" + params,
      { headers: { Authorization: "Bearer " + access }, redirect: "error" },
    );
    if (!r.ok) throw Error("Reconecte o Drive para listar cópias.");
    list((await r.json()).files);
  }
  function connect() {
    gis()
      ?.accounts.oauth2.initTokenClient({
        client_id: import.meta.env.VITE_GOOGLE_DRIVE_CLIENT_ID,
        scope: "https://www.googleapis.com/auth/drive.appdata",
        callback: (g) => {
          if (!g.access_token) {
            notify("Acesso ao Drive recusado.");
            return;
          }
          setToken(g.access_token);
          void refresh(g.access_token).catch((err) => notify(String(err)));
        },
        error_callback: () => notify("Autorização interrompida."),
      })
      .requestAccessToken();
  }
  async function work(id?: string) {
    lock(true);
    try {
      const workspace =
        remote?.workspace ?? (await identityRepository.read())?.id;
      if (!workspace) throw Error("Salve a identidade antes do backup.");
      const drive = googleDriveBackup(token);
      if (id) {
        const contents = await drive.download(id);
        if (remote) await remote.restore(contents);
        else {
          if (
            !confirm("Restaurar neste dispositivo e guardar a cópia anterior?")
          )
            return;
          await restore(contents, workspace, recoveryKey);
          location.reload();
        }
      } else {
        const { contents, revision } = remote
          ? await remote.create()
          : { contents: await archive(workspace, recoveryKey), revision: 0 };
        await drive.save({
          id: await drive.allocateId(),
          folder: "appDataFolder",
          contents,
          business: workspace,
          revision,
          recoveryKey,
          format: remote ? "cloud" : "local",
        });
        await refresh(token);
        notify("Backup confirmado no Drive.");
      }
    } catch (err) {
      notify(String(err));
    } finally {
      lock(false);
    }
  }
  return (
    <section>
      <h2>Google Drive</h2>
      {token ? (
        <>
          <button disabled={busy} onClick={() => work()}>
            Realizar backup agora
          </button>
          <button
            disabled={busy}
            onClick={() =>
              gis()?.accounts.oauth2.revoke(token, () => {
                setToken("");
                list([]);
                notify("Drive desconectado.");
              })
            }
          >
            Desconectar Drive
          </button>
          {files.map((f) => (
            <p key={f.id}>
              {new Date(f.createdTime).toLocaleString("pt-BR")}{" "}
              <button disabled={busy} onClick={() => work(f.id)}>
                Restaurar esta cópia
              </button>
            </p>
          ))}
        </>
      ) : (
        <button disabled={!ready} onClick={connect}>
          Conectar Google Drive
        </button>
      )}
      <p role="status">{message}</p>
    </section>
  );
}
