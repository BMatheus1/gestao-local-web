const backupLimit = 48 * 1024 * 1024;
import { openProtectedBackup } from "./protected-backup";

const drive = "https://www.googleapis.com/drive/v3/";
const upload = "https://www.googleapis.com/upload/drive/v3/";
const limit = Math.ceil((backupLimit + 16) / 3) * 4 + 1024;
const idPattern = /^[a-zA-Z0-9_-]{1,256}$/;
const chunkSize = 4 * 1024 * 1024;

function fileId(value: string) {
  if (!idPattern.test(value))
    throw new Error("Identificador do Google Drive inválido.");
  return value;
}

async function readBackup(response: Response) {
  if (!response.ok || !response.body)
    throw new Error("Não foi possível ler o backup no Google Drive.");
  const reader = response.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  const chunks: string[] = [];
  let size = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit)
        throw new Error("O backup do Google Drive excede o limite de tamanho.");
      chunks.push(decoder.decode(value, { stream: true }));
    }
    chunks.push(decoder.decode());
    return chunks.join("");
  } finally {
    await reader.cancel();
  }
}

// The caller persists the allocated ID with the encrypted payload before the
// first upload. A retry uses the same ID and the same bytes.
export function googleDriveBackup(
  accessToken: string,
  request: typeof fetch = fetch,
) {
  const headers = { Authorization: "Bearer " + accessToken };
  async function uploadLarge(
    metadata: object,
    contents: Uint8Array<ArrayBuffer>,
  ) {
    const started = await request(
      upload + "files?uploadType=resumable&fields=id",
      {
        method: "POST",
        redirect: "error",
        headers: {
          ...headers,
          "Content-Type": "application/json; charset=UTF-8",
          "X-Upload-Content-Type": "application/octet-stream",
          "X-Upload-Content-Length": String(contents.length),
        },
        body: JSON.stringify(metadata),
      },
    );
    if (started.status === 409) return started;
    const location = started.headers.get("Location");
    if (!started.ok || !location)
      throw new Error("O Google Drive não iniciou o upload do backup.");
    const session = new URL(location);
    if (
      session.origin !== new URL(upload).origin ||
      session.pathname !== "/upload/drive/v3/files" ||
      session.username ||
      session.password ||
      session.hash
    )
      throw new Error("Endereço de upload inválido.");
    let offset = 0;
    const attempts = Math.ceil(contents.length / chunkSize) + 4;
    for (let attempt = 0; attempt < attempts; attempt++) {
      const end = Math.min(offset + chunkSize, contents.length);
      const response = await request(session, {
        method: "PUT",
        redirect: "error",
        headers: {
          ...headers,
          "Content-Type": "application/octet-stream",
          "Content-Range": `bytes ${offset}-${end - 1}/${contents.length}`,
        },
        body: contents.subarray(offset, end),
      });
      if (response.status !== 308) return response;
      const received = response.headers.get("Range");
      const match = received?.match(/^bytes=0-([0-9]+)$/);
      const next = match ? Number(match[1]) + 1 : 0;
      if (
        (received && !match) ||
        next < offset ||
        next > end ||
        next >= contents.length
      )
        throw new Error(
          "O Google Drive retornou uma posição de upload inválida.",
        );
      offset = next;
    }
    throw new Error("O Google Drive não concluiu o upload do backup.");
  }
  async function download(id: string) {
    return readBackup(
      await request(drive + "files/" + fileId(id) + "?alt=media", {
        headers,
        redirect: "error",
      }),
    );
  }
  return {
    download,
    async allocateId() {
      const response = await request(
        drive + "files/generateIds?count=1&space=appDataFolder",
        {
          headers,
          redirect: "error",
        },
      );
      if (!response.ok)
        throw new Error("Não foi possível preparar o arquivo no Google Drive.");
      const result = await response.json();
      if (typeof result?.ids?.[0] !== "string")
        throw new Error("O Google Drive não retornou um identificador.");
      return fileId(result.ids[0]);
    },
    async save(input: {
      id: string;
      folder: string;
      contents: string;
      business: string;
      revision: number;
      recoveryKey: string;
      format: "cloud" | "local";
    }) {
      const id = fileId(input.id);
      const folder = fileId(input.folder);
      const { manifest } = await openProtectedBackup(
        input.contents,
        input.business,
        input.recoveryKey,
      );
      if (manifest.revision !== input.revision)
        throw new Error("A revisão do backup diverge da revisão preparada.");
      const boundary = "gestao_" + crypto.randomUUID();
      const metadata = {
        id,
        parents: [folder],
        appProperties: { workspace: input.business, format: input.format },
        name: "gestao-local-" + new Date().toISOString() + ".enc",
      };
      const body = [
        "--" + boundary,
        "Content-Type: application/json; charset=UTF-8",
        "",
        JSON.stringify(metadata),
        "--" + boundary,
        "Content-Type: application/octet-stream",
        "",
        input.contents,
        "--" + boundary + "--",
        "",
      ].join("\r\n");
      // The encrypted envelope is ASCII. Large backups use acknowledged byte ranges.
      const response =
        input.contents.length > 5 * 1024 * 1024
          ? await uploadLarge(
              metadata,
              new TextEncoder().encode(input.contents),
            )
          : await request(upload + "files?uploadType=multipart&fields=id", {
              method: "POST",
              headers: {
                ...headers,
                "Content-Type": "multipart/related; boundary=" + boundary,
              },
              body,
              redirect: "error",
            });
      if (!response.ok && response.status !== 409)
        throw new Error("O Google Drive não confirmou o backup.");
      if (response.ok && (await response.json()).id !== id)
        throw new Error("O Google Drive retornou outro arquivo.");
      // Always verify the actual saved bytes, including an idempotent retry.
      if ((await download(id)) !== input.contents)
        throw new Error(
          "O arquivo no Google Drive diverge do backup preparado.",
        );
      return id;
    },
    async restore(
      id: string,
      business: string,
      recoveryKey: string,
      minimumRevision: number,
    ) {
      const backup = await openProtectedBackup(
        await download(id),
        business,
        recoveryKey,
      );
      if (backup.manifest.revision < minimumRevision)
        throw new Error("O backup é anterior à revisão exigida.");
      return backup;
    },
  };
}
