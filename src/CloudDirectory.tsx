import Shell from "./Shell";
import { useLocation, NavLink } from "react-router-dom";
import { money } from "./domain";
import type { ReactNode } from "react";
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
  profile,
  settings,
}: {
  client: SupabaseClient;
  url: string;
  user: string;
  workspace: string;
  name: string;
  editable: boolean;
  profile: ReactNode;
  settings: ReactNode;
}) {
  const page = useLocation().pathname.replace(/\/$/, "") || "/";
  const directory = page === "/clientes" || page === "/servicos",
    kind = page === "/servicos" ? "service" : "client";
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
    const base = edit?.body?.kind === kind ? edit : undefined;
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
    <Shell
      name={identity?.body?.name ?? name}
      logo={identity?.body?.logo}
      profile={profile}
      colors={themeStyle({
        theme_id:
          preset?.id ??
          (identity?.body?.theme === "dark"
            ? "elegant-black"
            : "white-graphite"),
        primary: identity?.body?.accent ?? preset?.primary ?? "#173c36",
        secondary: preset?.secondary ?? "#475467",
      })}
      theme={identity?.body?.theme}
    >
      <h1>
        {{
          "/": identity?.body?.name ?? name,
          "/clientes": "Clientes",
          "/servicos": "Serviços",
          "/agenda": "Agenda",
          "/estoque": "Estoque",
          "/financeiro": "Financeiro",
          "/vendas": "Vendas",
          "/configuracoes": "Configurações",
        }[page] ?? "Página não encontrada"}
      </h1>
      {page === "/" && (
        <div className="dash-metrics">
          {[
            [
              "A receber",
              "/financeiro",
              money(
                records
                  .filter(
                    (r) =>
                      ["sales", "bookings"].includes(r.collection) &&
                      r.body &&
                      ![
                        "Cancelado",
                        "Arquivado",
                        "Não compareceu",
                        "Agendado",
                      ].includes(r.body.status ?? ""),
                  )
                  .reduce(
                    (n, r) =>
                      n +
                      Math.max(0, (r.body!.amount ?? 0) - (r.body!.paid ?? 0)),
                    0,
                  ),
              ),
            ],
            [
              "A pagar",
              "/financeiro",
              money(
                records
                  .filter((r) => r.collection === "bills" && r.body)
                  .reduce(
                    (n, r) =>
                      n +
                      Math.max(0, (r.body!.amount ?? 0) - (r.body!.paid ?? 0)),
                    0,
                  ),
              ),
            ],
            [
              "Clientes",
              "/clientes",
              String(
                records.filter(
                  (r) => r.collection === "names" && r.body?.kind === "client",
                ).length,
              ),
            ],
          ].map(([label, to, value]) => (
            <NavLink key={label} to={to}>
              <span>{label}</span>
              <strong>{value}</strong>
            </NavLink>
          ))}
        </div>
      )}
      {page === "/configuracoes" && settings}
      <p role="status">
        {status} · Fila: {pending.length}
      </p>
      {editable && page === "/configuracoes" && (
        <CloudIdentity
          key={identity?.revision ?? 0}
          entity={identity}
          workspace={workspace}
          db={db}
          changed={() => refresh((t) => t + 1)}
        />
      )}
      {editable && directory && (
        <form key={page + (edit?.id ?? "novo")} onSubmit={save}>
          <fieldset>
            <input type="hidden" name="kind" value={kind} />
            <label>
              Nome
              <input
                name="name"
                required
                maxLength={100}
                defaultValue={edit?.body?.kind === kind ? edit.body.name : ""}
              />
            </label>
            <button>Salvar cadastro</button>
          </fieldset>
        </form>
      )}
      {directory &&
        !records.some(
          (r) => r.collection === "names" && r.body?.kind === kind,
        ) && <p>Nenhum cadastro nesta lista.</p>}
      {directory &&
        records
          .filter((r) => r.body?.kind === kind && r.collection === "names")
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
      {page === "/financeiro" && (
        <CloudRegister
          db={db}
          records={records}
          editable={editable}
          changed={() => refresh((t) => t + 1)}
        />
      )}
      {["/financeiro", "/estoque", "/vendas", "/servicos", "/agenda"].includes(
        page,
      ) && (
        <CloudFinance
          key={page}
          page={page}
          records={records}
          db={db}
          editable={editable}
          changed={() => refresh((t) => t + 1)}
        />
      )}
      <button onClick={() => refresh((t) => t + 1)}>Sincronizar agora</button>
    </Shell>
  );
}
