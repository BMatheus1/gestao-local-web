import { ConfirmAction } from "./components/ConfirmAction";
import { Pencil } from "lucide-react";
import PremiumDashboard from "./PremiumDashboard";
import { practiceSuggestions } from "./aesthetics";
import { ValuePicker } from "./components/ValuePicker";
import Shell from "./Shell";
import { useLocation } from "react-router-dom";

import type { ReactNode } from "react";
import CloudRegister from "./CloudRegister";
import CloudIdentity from "./CloudIdentity";
import { identityTheme } from "./themes";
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
  const [query, setQuery] = useState("");
  const [formVersion, resetForm] = useState(0);
  const db = useMemo(
    () => new CloudCache(url, user, workspace),
    [url, user, workspace],
  );
  const [records, show] = useState<Entity[]>([]),
    [pending, queue] = useState<Pending[]>([]),
    [status, notify] = useState("");
  const [identityChecked, checkIdentity] = useState(false);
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
        checkIdentity(true);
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
    const name = String(f.get("name") ?? "").trim();
    if (!name) {
      notify("Informe o nome do cadastro.");
      return;
    }
    try {
      await db.enqueue({
        collection: "names",
        id: base?.id ?? crypto.randomUUID(),
        revision: base?.revision ?? 0,
        body: {
          name,
          kind: kind === "service" ? "service" : "client",
        },
      });
      form.reset();
      resetForm((v) => v + 1);
      setEdit(undefined);
      refresh((t) => t + 1);
    } catch {
      notify("Já existe uma alteração pendente para este registro.");
    }
  }
  const identity = records.find((r) => r.collection === "identity");

  return (
    <Shell
      overview={page === "/"}
      name={identity?.body?.name ?? name}
      logo={identity?.body?.logo}
      profile={profile}
      sync={
        <span className="sync-pill" role="status">
          {pending.length
            ? pending.length + " pendente(s)"
            : status.startsWith("Sincronizado")
              ? "Tudo atualizado"
              : status.startsWith("Offline")
                ? "Sem conexão"
                : status
                  ? "Sincronização pendente"
                  : "Sincronizando…"}
        </span>
      }
      scope={user + ":" + workspace}
      colors={identityTheme(identity?.body)}
      theme={identity?.body?.theme}
    >
      {page !== "/" && (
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
      )}
      {page === "/" && editable && !identity && identityChecked && (
        <CloudIdentity
          name={name}
          workspace={workspace}
          db={db}
          changed={() => refresh((t) => t + 1)}
          onboarding
        />
      )}
      {page === "/" && (
        <PremiumDashboard
          name={identity?.body?.name ?? name}
          records={records}
          editable={editable}
          scope={user + ":" + workspace}
        />
      )}
      {page === "/configuracoes" && (
        <details>
          <summary>Conta, segurança e backup</summary>
          {settings}
        </details>
      )}

      {editable && page === "/configuracoes" && (
        <CloudIdentity
          key={identity?.revision ?? 0}
          entity={identity}
          name={name}
          workspace={workspace}
          db={db}
          changed={() => refresh((t) => t + 1)}
        />
      )}
      {editable && directory && (
        <form
          className="directory-form"
          key={page + (edit?.id ?? "novo") + formVersion}
          onSubmit={save}
        >
          <fieldset>
            <input type="hidden" name="kind" value={kind} />
            {kind === "service" ? (
              <ValuePicker
                key={edit?.id ?? "new-service"}
                label="Nome do serviço"
                name="name"
                required
                custom
                defaultValue={edit?.body?.kind === kind ? edit.body.name : ""}
                options={practiceSuggestions(
                  identity?.body?.segment,
                  "service",
                  records
                    .filter(
                      (r) =>
                        r.collection === "names" && r.body?.kind === "service",
                    )
                    .map((r) => r.body?.name ?? ""),
                ).map((value) => ({ value, label: value }))}
              />
            ) : (
              <label>
                Nome
                <input
                  name="name"
                  required
                  maxLength={100}
                  defaultValue={edit?.body?.kind === kind ? edit.body.name : ""}
                />
              </label>
            )}
            <p role="status">{status.startsWith("Informe") ? status : ""}</p>
            <button>Salvar cadastro</button>
          </fieldset>
        </form>
      )}
      {directory && (
        <label className="directory-search">
          Buscar {kind === "client" ? "clientes" : "serviços"}
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Pesquisar por nome"
          />
        </label>
      )}
      {directory &&
        !records.some(
          (r) => r.collection === "names" && r.body?.kind === kind,
        ) && <p>Nenhum cadastro nesta lista.</p>}
      {directory &&
        records
          .filter(
            (r) =>
              r.body?.kind === kind &&
              r.collection === "names" &&
              (r.body.name ?? "")
                .toLocaleLowerCase("pt-BR")
                .includes(query.trim().toLocaleLowerCase("pt-BR")),
          )
          .map((r) => (
            <article className="directory-row" key={r.collection + r.id}>
              <span className="avatar" aria-hidden="true">
                {r
                  .body!.name?.trim()
                  .split(/\s+/)
                  .slice(0, 2)
                  .map((s) => s[0])
                  .join("")
                  .toUpperCase()}
              </span>
              <strong>{r.body!.name}</strong>{" "}
              {editable && (
                <>
                  <button
                    type="button"
                    className="secondary icon-button"
                    title="Editar cadastro"
                    aria-label={"Editar " + r.body?.name}
                    onClick={() => {
                      setEdit(r);
                      requestAnimationFrame(() =>
                        document
                          .querySelector<HTMLElement>(
                            ".directory-form :is(input:not([type=hidden]),.picker-trigger)",
                          )
                          ?.focus(),
                      );
                    }}
                  >
                    <Pencil size={17} />
                  </button>
                  <ConfirmAction
                    title={"Arquivar " + r.body?.name}
                    description="O cadastro ficará indisponível para novos lançamentos. As operações ligadas a ele continuam registradas."
                    action={async () => {
                      await db.enqueue({ ...r, body: null });
                      refresh((t) => t + 1);
                    }}
                  />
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
      {["/financeiro", "/estoque", "/vendas", "/servicos", "/agenda"].includes(
        page,
      ) && (
        <CloudFinance
          key={page}
          page={page}
          segment={identity?.body?.segment}
          records={records}
          db={db}
          editable={editable}
          changed={() => refresh((t) => t + 1)}
        />
      )}
      {page === "/financeiro" && (
        <CloudRegister
          db={db}
          records={records}
          editable={editable}
          changed={() => refresh((t) => t + 1)}
        />
      )}
      {page === "/configuracoes" && (
        <details>
          <summary>Dados e sincronização</summary>
          <p role="status">
            {status || "Sincronizando…"} · {pending.length} pendente(s)
          </p>
          <button className="secondary" onClick={() => refresh((t) => t + 1)}>
            Sincronizar agora
          </button>
        </details>
      )}
    </Shell>
  );
}
