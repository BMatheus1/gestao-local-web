import CloudRegister from "./CloudRegister";
import CloudIdentity from "./CloudIdentity";
import { themeStyle, themes } from "./themes";
import CloudFinance from "./CloudFinance";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { liveQuery } from "dexie";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  CloudCache,
  synchronize,
  type Entity,
  type Pending,
} from "./cloud-sync";
export default function CloudDirectory({
  client,
  url,
  user,
  workspace,
  name,
  editable,
}: {
  client: SupabaseClient;
  url: string;
  user: string;
  workspace: string;
  name: string;
  editable: boolean;
}) {
  const db = useMemo(
    () => new CloudCache(url, user, workspace),
    [url, user, workspace],
  );
  const [records, show] = useState<Entity[]>([]),
    [pending, queue] = useState<Pending[]>([]),
    [status, notify] = useState("");
  const [edit, setEdit] = useState<Entity>(),
    [trigger, refresh] = useState(0);
  useEffect(
    () => () => {
      db.close();
    },
    [db],
  );
  useEffect(() => {
    const ac = new AbortController();
    let running = false,
      again = false,
      retry = 0,
      delay = 2000;
    async function run() {
      if (running) {
        again = true;
        return;
      }
      if (ac.signal.aborted) return;
      clearTimeout(retry);
      running = true;
      try {
        do {
          again = false;
          await synchronize(client, db, workspace, ac.signal);
        } while (again);
        delay = 2000;
        notify("Sincronizado.");
      } catch (err) {
        if (!ac.signal.aborted)
          notify(
            navigator.onLine
              ? "Sincronização pendente. " + String(err)
              : "Offline · alterações guardadas neste dispositivo.",
          );
        if (!ac.signal.aborted && navigator.onLine) {
          retry = window.setTimeout(run, delay);
          delay = Math.min(120000, 2 * delay);
        }
      } finally {
        running = false;
      }
    }
    const sub = liveQuery(async () => ({
      rows: await db.records.toArray(),
      ops: await db.queue.toArray(),
    })).subscribe((v) => {
      show(v.rows);
      queue(v.ops);
    });
    const channel = client
      .channel("revisao-" + workspace)
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "gl_workspace",
          filter: "id=eq." + workspace,
        },
        run,
      )
      .subscribe((state) => {
        if (state === "SUBSCRIBED") void run();
      });
    void run();
    addEventListener("online", run);
    addEventListener("focus", run);
    return () => {
      ac.abort();
      clearTimeout(retry);
      sub.unsubscribe();
      removeEventListener("online", run);
      removeEventListener("focus", run);
      void client.removeChannel(channel);
    };
  }, [client, db, workspace, trigger]);
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget,
      f = new FormData(form);
    const kind = String(f.get("kind"));
    const base = edit;
    try {
      await db.enqueue({
        collection: "names",
        id: base?.id ?? crypto.randomUUID(),
        revision: base?.revision ?? 0,
        body: {
          name: String(f.get("name")).trim(),
          kind: kind === "service" ? "service" : "client",
        },
      });
      form.reset();
      setEdit(undefined);
      refresh((t) => t + 1);
    } catch {
      notify("Já existe uma alteração pendente para este registro.");
    }
  }
  const identity = records.find((r) => r.collection === "identity");
  const preset = themes.find((t) => t.id === identity?.body?.palette);
  return (
    <section
      style={themeStyle({
        theme_id:
          preset?.id ??
          (identity?.body?.theme === "dark"
            ? "elegant-black"
            : "white-graphite"),
        primary: identity?.body?.accent ?? preset?.primary ?? "#173c36",
        secondary: preset?.secondary ?? "#475467",
      })}
      data-theme={identity?.body?.theme}
    >
      {identity?.body?.logo && (
        <img className="business-logo" alt="" src={identity.body.logo} />
      )}
      <h1>
        {records.find((r) => r.collection === "identity")?.body?.name ?? name}
      </h1>
      <p role="status">
        {status} · Fila: {pending.length}
      </p>
      {editable && (
        <CloudIdentity
          key={identity?.revision ?? 0}
          entity={identity}
          workspace={workspace}
          db={db}
          changed={() => refresh((t) => t + 1)}
        />
      )}
      {editable && (
        <form key={edit?.id ?? "novo"} onSubmit={save}>
          <fieldset>
            <label>
              Tipo
              <select name="kind" defaultValue={edit?.body?.kind ?? "client"}>
                {(edit ? [edit.body!.kind!] : ["client", "service"]).map(
                  (k) => (
                    <option key={k} value={k}>
                      {k === "client" ? "Cliente" : "Serviço"}
                    </option>
                  ),
                )}
              </select>
            </label>
            <label>
              Nome
              <input
                name="name"
                required
                maxLength={100}
                defaultValue={edit?.body?.name}
              />
            </label>
            <button>Salvar cadastro</button>
          </fieldset>
        </form>
      )}
      {records
        .filter((r) => r.body && r.collection === "names")
        .map((r) => (
          <article key={r.collection + r.id}>
            <strong>{r.body!.name}</strong>{" "}
            {editable && (
              <>
                <button onClick={() => setEdit(r)}>Editar</button>
                {r.collection === "names" && (
                  <button
                    onClick={async () => {
                      if (!confirm("Arquivar este cadastro?")) return;
                      try {
                        await db.enqueue({ ...r, body: null });
                        refresh((t) => t + 1);
                      } catch {
                        notify("Registro com alteração pendente.");
                      }
                    }}
                  >
                    Arquivar
                  </button>
                )}
              </>
            )}
          </article>
        ))}
      {pending
        .filter((p) => p.conflict)
        .map((p) => (
          <article key={p.op}>
            <strong>Conflito · {p.entity.body?.name ?? "Arquivamento"}</strong>
            <p>{p.conflict}</p>
            <p>
              Versão remota:{" "}
              {records.find(
                (r) =>
                  r.collection === p.entity.collection && r.id === p.entity.id,
              )?.body?.name ?? "Arquivado"}
            </p>
            <button
              onClick={() => {
                if (
                  confirm(
                    "Descartar esta alteração local e manter a versão remota?",
                  )
                )
                  void db.queue.delete(p.op);
              }}
            >
              Manter versão remota
            </button>
          </article>
        ))}
      <CloudRegister
        db={db}
        records={records}
        editable={editable}
        changed={() => refresh((t) => t + 1)}
      />
      <CloudFinance
        records={records}
        db={db}
        editable={editable}
        changed={() => refresh((t) => t + 1)}
      />
      <button onClick={() => refresh((t) => t + 1)}>Sincronizar agora</button>
    </section>
  );
}
