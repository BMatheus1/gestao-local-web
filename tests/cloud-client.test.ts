import "fake-indexeddb/auto";
import { expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { CloudCache, synchronize, type Entity } from "../src/cloud-sync";
import { googleDriveBackup } from "../src/google-drive";
import { sealBackup, newRecoveryKey } from "../src/protected-backup";
it("preserva fila na reconexão, isola contas e aplica exclusões incrementais", async () => {
  const workspace = crypto.randomUUID(),
    url = "https://demo.supabase.co";
  const cache = new CloudCache(url, "a", workspace),
    other = new CloudCache(url, "b", workspace);
  const row: Entity = {
    collection: "names",
    id: crypto.randomUUID(),
    revision: 0,
    body: { kind: "client", name: "Teste" },
  };
  await cache.enqueue(row);
  cache.close();
  await cache.open();
  expect(await other.queue.count()).toBe(0);
  const calls: string[] = [],
    signal = new AbortController().signal;
  let online = false,
    deleted = false;
  const fake = {
    rpc: (_name: string, args: { p_operation: string }) => ({
      abortSignal: async () => {
        calls.push(args.p_operation);
        if (!online) throw Error("Offline");
        return { error: null };
      },
    }),
    from: () => {
      let since = 0;
      const query = {
        select: () => query,
        eq: () => query,
        gt: (_key: string, n: number) => {
          since = n;
          return query;
        },
        order: () => query,
        limit: () => query,
        abortSignal: async () => ({
          data:
            since < (deleted ? 2 : 1)
              ? [
                  {
                    ...row,
                    revision: deleted ? 2 : 1,
                    body: deleted ? null : row.body,
                  },
                ]
              : [],
          error: null,
        }),
      };
      return query;
    },
  };
  const server = fake as unknown as SupabaseClient;
  await expect(synchronize(server, cache, workspace, signal)).rejects.toThrow(
    "Offline",
  );
  expect(await cache.queue.count()).toBe(1);
  online = true;
  await synchronize(server, cache, workspace, signal);
  expect(calls[0]).toBe(calls[1]);
  expect(await cache.queue.count()).toBe(0);
  deleted = true;
  await synchronize(server, cache, workspace, signal);
  expect((await cache.records.get(["names", row.id]))?.body).toBeNull();
  await Promise.all([cache.delete(), other.delete()]);
});
it("verifica conteúdo cifrado baixado do Drive simulado após upload", async () => {
  const workspace = crypto.randomUUID(),
    key = newRecoveryKey();
  const contents = await sealBackup(
    { name: "Teste" },
    {
      businessId: workspace,
      revision: 1,
      source: crypto.randomUUID(),
      version: 1,
    },
    key,
  );
  const id = "fake-file";
  let damaged = false;
  const drive = googleDriveBackup("token-ficticio", async (url, init) => {
    if (String(url).includes("uploadType")) {
      expect(String(init?.body)).toContain("appDataFolder");
      return Response.json({ id });
    }
    return new Response(damaged ? "alterado" : contents);
  });
  const input = {
    id,
    folder: "appDataFolder",
    contents,
    business: workspace,
    revision: 1,
    recoveryKey: key,
    format: "cloud" as const,
  };
  expect(await drive.save(input)).toBe(id);
  damaged = true;
  await expect(drive.save(input)).rejects.toThrow("diverge");
});
