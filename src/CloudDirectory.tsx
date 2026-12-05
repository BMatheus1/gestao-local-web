import CategorySettings, { categoryOptions } from "./CategorySettings";
import ModuleHeader from "./components/ModuleHeader";
import { ShieldCheck, RefreshCw } from "lucide-react";
import { cents, money, today } from "./domain";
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
  profile: (menuToggle: ReactNode) => ReactNode;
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
    const field = (key: string) => String(f.get(key) ?? "").trim();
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
          ...(kind === "service"
            ? {
                category: field("category"),
                duration: Number(field("duration")),
                price: cents(field("price")),
                cost: cents(field("cost")),
              }
            : {
                phone: field("phone"),
                email: field("email"),
                origin: field("origin"),
              }),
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
      name={identity?.body?.displayName || identity?.body?.name || name}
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
        <ModuleHeader
          title={
            {
              "/agenda": "Agenda",
              "/clientes": "Clientes",
              "/servicos": "Serviços",
              "/financeiro": "Financeiro",
              "/estoque": "Estoque",
              "/vendas": "Vendas",
              "/configuracoes": "Configurações",
            }[page] ?? "Página não encontrada"
          }
          description={
            {
              "/agenda": "Calendário, horários e atendimentos",
              "/clientes": "Cadastros e histórico de atendimento",
              "/servicos": "Catálogo, preços e fichas de materiais",
              "/financeiro": "Caixa, contas e planejamento",
              "/estoque": "Produtos, materiais e movimentações",
              "/vendas": "Pedidos, recebimentos e devoluções",
              "/configuracoes": "Identidade, conta e dados do estabelecimento",
            }[page]
          }
        />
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
          name={identity?.body?.displayName || identity?.body?.name || name}
          records={records}
          editable={editable}
          scope={user + ":" + workspace}
        />
      )}
      {page === "/configuracoes" && (
        <details className="settings-group">
          <summary>
            <ShieldCheck size={18} /> Conta, segurança e backup
          </summary>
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
      {editable && page === "/configuracoes" && identity?.body && (
        <CategorySettings
          identity={identity}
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
            <details className="optional-fields">
              <summary>
                {kind === "service"
                  ? "Categoria, preço e duração"
                  : "Contato e origem"}
              </summary>
              {kind === "service" ? (
                <div className="field-grid">
                  <label>
                    Categoria
                    <input
                      name="category"
                      list="service-categories"
                      maxLength={120}
                      defaultValue={edit?.body?.category}
                    />
                  </label>
                  <datalist id="service-categories">
                    {categoryOptions(
                      identity?.body?.catalog?.services ?? [],
                    ).map((category) => (
                      <option key={category} value={category} />
                    ))}
                  </datalist>
                  <label>
                    Duração em minutos
                    <input
                      type="number"
                      name="duration"
                      min={1}
                      max={1440}
                      defaultValue={edit?.body?.duration ?? 60}
                    />
                  </label>
                  <label>
                    Preço
                    <input
                      name="price"
                      inputMode="decimal"
                      defaultValue={((edit?.body?.price ?? 0) / 100)
                        .toFixed(2)
                        .replace(".", ",")}
                    />
                  </label>
                  <label>
                    Custo
                    <input
                      name="cost"
                      inputMode="decimal"
                      defaultValue={((edit?.body?.cost ?? 0) / 100)
                        .toFixed(2)
                        .replace(".", ",")}
                    />
                  </label>
                </div>
              ) : (
                <div className="field-grid">
                  <label>
                    Telefone
                    <input
                      type="tel"
                      name="phone"
                      maxLength={60}
                      defaultValue={edit?.body?.phone}
                    />
                  </label>
                  <label>
                    E-mail
                    <input
                      type="email"
                      name="email"
                      maxLength={120}
                      defaultValue={edit?.body?.email}
                    />
                  </label>
                  <label>
                    Origem
                    <input
                      name="origin"
                      maxLength={120}
                      list="customer-origins"
                      defaultValue={edit?.body?.origin}
                    />
                  </label>
                  <datalist id="customer-origins">
                    {[
                      "Indicação",
                      "Instagram",
                      "WhatsApp",
                      "Google",
                      "Facebook",
                      "TikTok",
                      "Atendimento presencial",
                      "Cliente recorrente",
                    ].map((v) => (
                      <option key={v} value={v} />
                    ))}
                  </datalist>
                </div>
              )}
            </details>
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
              <div className="directory-information">
                <strong>{r.body!.name}</strong>
                {kind === "service" ? (
                  <small>
                    {[
                      r.body?.category,
                      r.body?.duration && r.body.duration + " min",
                      r.body?.price !== undefined ? money(r.body.price) : "",
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </small>
                ) : (
                  <small>
                    {[r.body?.phone, r.body?.email, r.body?.origin]
                      .filter(Boolean)
                      .join(" · ")}
                  </small>
                )}
              </div>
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
              {kind === "client" && (
                <details className="directory-history">
                  <summary>Histórico e contato</summary>
                  {r.body?.phone &&
                    /^\+?55\d{10,11}$/.test(
                      r.body.phone.replace(/[^\d+]/g, ""),
                    ) && (
                      <a
                        target="_blank"
                        rel="noopener noreferrer"
                        href={
                          "https://wa.me/" + r.body.phone.replace(/\D/g, "")
                        }
                      >
                        Abrir conversa no WhatsApp
                      </a>
                    )}
                  {records
                    .filter(
                      (x) =>
                        x.collection === "bookings" && x.body?.client === r.id,
                    )
                    .sort((a, b) =>
                      (b.body?.start ?? "").localeCompare(a.body?.start ?? ""),
                    )
                    .slice(0, 8)
                    .map((x) => (
                      <div className="record-row" key={x.id}>
                        <span>
                          {x.body?.name} · {x.body?.start?.slice(0, 10)}
                          {x.body?.start?.slice(0, 10) === today()
                            ? " (hoje)"
                            : ""}
                        </span>
                        <span>{x.body?.status}</span>
                      </div>
                    ))}
                  {!records.some(
                    (x) =>
                      x.collection === "bookings" && x.body?.client === r.id,
                  ) && (
                    <p className="empty-state">Nenhum atendimento vinculado.</p>
                  )}
                </details>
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
          catalog={identity?.body?.catalog}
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
        <details className="settings-group">
          <summary>
            <RefreshCw size={18} /> Dados e sincronização
          </summary>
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
