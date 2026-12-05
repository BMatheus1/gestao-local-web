import CloudBackup from "./CloudBackup";
import InitialTransfer from "./InitialTransfer";
import { createClient, type Session } from "@supabase/supabase-js";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { cloudConfig } from "./cloud-config";
import CloudDirectory from "./CloudDirectory";
function readConfig() {
  try {
    return cloudConfig(
      import.meta.env.VITE_SUPABASE_URL,
      import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
    );
  } catch {
    return undefined;
  }
}
const config = readConfig();
const invite =
  new URLSearchParams(location.hash.slice(1)).get("type") === "invite";
const client = config
  ? createClient(config.url, config.key, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
        storageKey: "gestao-local-" + new URL(config.url).hostname,
      },
    })
  : null;
type Membership = {
  workspace: string;
  role: string;
  gl_workspace: { name: string };
};
export default function CloudApp() {
  const [session, setSession] = useState<Session | null>(null),
    [ready, setReady] = useState(false),
    [recovery, reset] = useState(invite);
  const [verified, verify] = useState("");
  const [scope, select] = useState(""),
    [members, setMembers] = useState<Membership[]>([]),
    [status, notify] = useState(""),
    [retry, again] = useState(0);
  useEffect(() => {
    if (!client) return;
    const { data } = client.auth.onAuthStateChange((event, s) => {
      setSession(s);
      setReady(true);
      if (event === "PASSWORD_RECOVERY") reset(true);
      if (!s) {
        setMembers([]);
        select("");
        reset(false);
      }
    });
    return () => data.subscription.unsubscribe();
  }, []);
  const user = session?.user.id,
    token = session?.access_token;
  const scoped = useMemo(() => {
    if (!config || !client || !user) return undefined;
    return createClient(config.url, config.key, {
      accessToken: async () => {
        const { data, error } = await client.auth.getSession();
        if (error || !data.session || data.session.user.id !== user)
          throw Error("A conta ativa mudou.");
        return data.session.access_token;
      },
    });
  }, [user]);
  function cacheKey() {
    try {
      const payload = JSON.parse(
        atob(token!.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")),
      );
      return typeof payload.session_id === "string" && user
        ? "gl-access:" + config?.url + ":" + user + ":" + payload.session_id
        : undefined;
    } catch {
      return undefined;
    }
  }
  useEffect(() => {
    setMembers([]);
    select("");
    if (!client || !user) return;
    const ac = new AbortController();
    const recheck = () => again((i) => i + 1);
    addEventListener("online", recheck);
    const timer = session?.expires_at
      ? window.setTimeout(
          recheck,
          Math.max(1000, session.expires_at * 1000 - Date.now() + 50),
        )
      : undefined;
    if (session?.expires_at && session.expires_at * 1000 <= Date.now()) {
      clearTimeout(timer);
      notify("Sessão expirada. Reconecte para renovar o acesso.");
      return () => removeEventListener("online", recheck);
    }
    const key = cacheKey();
    if (!navigator.onLine && key) {
      try {
        const saved = JSON.parse(localStorage.getItem(key) ?? "null");
        if (
          saved &&
          session?.expires_at &&
          session.expires_at * 1000 > Date.now() &&
          Date.now() - saved.checked < 86400000
        ) {
          verify(user);
          setMembers(saved.members);
          if (saved.members.length === 1) select(saved.members[0].workspace);
          notify(
            "Acesso offline com sessão válida. A reconexão verificará as permissões.",
          );
        } else notify("Conecte-se para verificar o acesso.");
      } catch {
        notify("Conecte-se para verificar o acesso.");
      }
      return () => {
        ac.abort();
        clearTimeout(timer);
        removeEventListener("online", recheck);
      };
    }
    void client
      .from("gl_membership")
      .select("workspace,role,gl_workspace(name)")
      .eq("member", user)
      .abortSignal(ac.signal)
      .then(({ data, error }) => {
        if (ac.signal.aborted) return;
        if (error) {
          notify("Falha ao consultar estabelecimentos. Tente novamente.");
          return;
        }
        const list = (data ?? []) as unknown as Membership[];
        if (key) {
          try {
            localStorage.setItem(
              key,
              JSON.stringify({ checked: Date.now(), members: list }),
            );
          } catch {
            /* A sessão continua apenas online. */
          }
        }
        verify(user);
        setMembers(list);
        if (list.length === 1) select(list[0].workspace);
        notify(
          list.length ? "" : "Sua conta precisa de uma associação autorizada.",
        );
      });
    return () => {
      ac.abort();
      clearTimeout(timer);
      removeEventListener("online", recheck);
    };
  }, [user, token, retry]);
  async function auth(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget,
      f = new FormData(form);
    if (!client) return;
    const email = String(f.get("email") ?? ""),
      password = String(f.get("password") ?? "");
    const action = (e.nativeEvent as SubmitEvent).submitter?.getAttribute(
      "value",
    );
    const result =
      action === "google"
        ? await client.auth.signInWithOAuth({
            provider: "google",
            options: { redirectTo: location.origin },
          })
        : action === "reset"
          ? await client.auth.resetPasswordForEmail(email, {
              redirectTo: location.origin,
            })
          : recovery
            ? await client.auth.updateUser({ password })
            : await client.auth.signInWithPassword({ email, password });
    if (result.error) notify(result.error.message);
    else {
      notify(action === "reset" ? "Confira o e-mail de recuperação." : "");
      if (recovery) reset(false);
    }
  }
  if (!client)
    return (
      <main>
        <h1>Configuração online incompleta</h1>
        <p>
          Configure a URL e a chave publicável do projeto Gestão Local e gere o
          aplicativo novamente.
        </p>
      </main>
    );
  const active =
    scoped && verified === user && members.find((m) => m.workspace === scope);
  return (
    <main>
      <strong>Gestão Local</strong>
      {!ready ? (
        <p>Verificando sessão…</p>
      ) : !session || recovery ? (
        <section>
          <h1>{recovery ? "Alterar senha" : "Entrar"}</h1>
          <form onSubmit={auth}>
            <fieldset>
              {!recovery && (
                <label>
                  E-mail
                  <input type="email" name="email" />
                </label>
              )}
              <label>
                Senha
                <input
                  name="password"
                  type="password"
                  autoComplete={recovery ? "new-password" : "current-password"}
                />
              </label>
              <button>{recovery ? "Salvar senha" : "Entrar com senha"}</button>
              {!recovery && (
                <>
                  <button value="google">Entrar com Google</button>
                  <button value="reset">Recuperar senha</button>
                </>
              )}
            </fieldset>
          </form>
        </section>
      ) : (
        <>
          <button
            onClick={async () => {
              const key = cacheKey();
              if (key) localStorage.removeItem(key);
              const r = await client!.auth.signOut({ scope: "local" });
              if (r.error) notify(r.error.message);
            }}
          >
            Sair ou trocar de conta
          </button>
          <label>
            Estabelecimento
            <select value={scope} onChange={(e) => select(e.target.value)}>
              <option value="">Selecionar</option>
              {verified === user &&
                members.map((m) => (
                  <option key={m.workspace} value={m.workspace}>
                    {m.gl_workspace.name}
                  </option>
                ))}
            </select>
          </label>
          {active && active.role === "owner" && (
            <CloudBackup
              key={user + scope + "backup"}
              client={scoped!}
              workspace={scope}
            />
          )}
          {active && active.role === "owner" && (
            <InitialTransfer
              key={String(user) + scope}
              client={scoped!}
              name={active.gl_workspace.name}
              workspace={scope}
              done={() => again((i) => i + 1)}
            />
          )}
          <button onClick={() => again((i) => i + 1)}>Atualizar acesso</button>
          {active && active.gl_workspace && user && (
            <CloudDirectory
              key={user + scope}
              client={scoped!}
              url={config!.url}
              user={user}
              workspace={scope}
              name={active.gl_workspace.name}
              editable={active.role !== "reader"}
            />
          )}
        </>
      )}
      <p role="status">{status}</p>
    </main>
  );
}
