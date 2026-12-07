import { sortedBy } from "./sorting";
import Preparation from "./Preparation";
import BrandMark from "./components/BrandMark";
import { Eye, EyeOff, LogOut } from "lucide-react";
import CloudBackup from "./CloudBackup";
import InitialTransfer from "./InitialTransfer";
import { createClient, type Session } from "@supabase/supabase-js";
import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from "react";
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
const passwordLink = new URLSearchParams(location.hash.slice(1));
const passwordLinkToken = ["invite", "recovery"].includes(passwordLink.get("type") ?? "")
  ? passwordLink.get("access_token")
  : null;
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
    [recovery, reset] = useState(false);
  const [checking, setChecking] = useState(true);
  const [checkedScope, markChecked] = useState<string>();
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
      if (event === "PASSWORD_RECOVERY" || (event === "INITIAL_SESSION" && s && s.access_token === passwordLinkToken)) reset(true);
      if (!s) {
        setMembers([]);
        verify("");markChecked(undefined);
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
  const authScope = cacheKey() ?? token;
  useEffect(() => {
    setChecking(true);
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
      verify("");setMembers([]);select("");setChecking(false);markChecked(authScope);
      clearTimeout(timer);
      notify("Sessão expirada. Reconecte para renovar o acesso.");
      return () => removeEventListener("online", recheck);
    }
    const key = cacheKey();
    if (!navigator.onLine && key) {
      setChecking(false);markChecked(authScope);verify("");setMembers([]);select("");
      try {
        const saved = JSON.parse(localStorage.getItem(key) ?? "null");
        if (
          saved &&
          session?.expires_at &&
          session.expires_at * 1000 > Date.now() &&
          Date.now() - saved.checked < 86400000
        ) {
          verify(authScope ?? "");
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
      .abortSignal(AbortSignal.any([ac.signal,AbortSignal.timeout(20000)]))
      .then(({ data, error }) => {
        if (ac.signal.aborted) return;
        setChecking(false);markChecked(authScope);
        if (error) {
          verify("");setMembers([]);select("");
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
        verify(authScope ?? "");
        setMembers(list);
        select(previous => list.some(m=>m.workspace===previous) ? previous : list.length===1 ? list[0].workspace : "");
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
  const [busy, setBusy] = useState(false),
    [visible, setVisible] = useState(false);
  async function logout() {
    if (!client || busy) return;
    setBusy(true);
    try {
      const key = cacheKey();
      const result = await client.auth.signOut({ scope: "local" });
      if (result.error)
        notify("Falha ao sair. Verifique a conexão e tente novamente.");
      else {
        if (key) localStorage.removeItem(key);
        verify("");
        select("");
        setMembers([]);
        notify("");
      }
    } catch {
      notify("Falha ao sair da conta.");
    } finally {
      setBusy(false);
    }
  }
  async function auth(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!client || busy) return;
    const f = new FormData(e.currentTarget),
      email = String(f.get("email") ?? "").trim(),
      password = String(f.get("password") ?? "");
    const action = (e.nativeEvent as SubmitEvent).submitter?.getAttribute(
      "value",
    );
    if (
      action !== "google" &&
      !recovery &&
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
    ) {
      notify("Informe um e-mail válido.");
      return;
    }
    if (action !== "google" && action !== "reset" && !password) {
      notify("Informe sua senha.");
      return;
    }
    if (recovery && password.length < 6) {
      notify("Use pelo menos seis caracteres na nova senha.");
      return;
    }
    setBusy(true);
    notify("");
    try {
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
      if (result.error) {
        notify(
          result.error.status === 429
            ? "Muitas tentativas. Aguarde antes de tentar novamente."
            : action === "google"
              ? "Login com Google indisponível. Use e-mail e senha."
              : action === "reset"
                ? "Não foi possível enviar a recuperação."
                : recovery
                  ? "Não foi possível alterar a senha."
                  : "Confira seu e-mail e sua senha.",
        );
        return;
      }
      if (action === "reset") notify("Confira o e-mail de recuperação.");
      if (recovery) reset(false);
    } catch {
      notify("Não foi possível conectar. Tente novamente.");
    } finally {
      setBusy(false);
    }
  }
  const active =
    scoped && (!session?.expires_at || session.expires_at*1000>Date.now()) && verified === authScope && members.find((m) => m.workspace === scope);
  const renderAccount = (menuToggle?: ReactNode) => (
    <div className="account">
      <div className="account-identity"><strong>{active && active.gl_workspace.name}</strong><small>{session?.user.email}</small></div>
      {active && members.length > 1 && <button className="secondary" type="button" onClick={() => select("")}>Trocar estabelecimento</button>}
      {busy && <small role="status">Encerrando sessão…</small>}
      {status.startsWith("Falha ao sair") && <small role="alert">{status}</small>}
      <div className="account-actions">
        <button type="button" disabled={busy} onClick={logout}>
          <LogOut size={16} />
          Sair da conta
        </button>
        {menuToggle}
      </div>
    </div>
  );
  const switcher = (
    <>
      <label>
        Estabelecimento
        <select aria-label="Estabelecimento" value={scope} onChange={(e) => select(e.target.value)}>
          <option value="">Selecionar</option>
          {verified === authScope &&
            sortedBy(members, member => member.gl_workspace.name).map((m) => (
              <option key={m.workspace} value={m.workspace}>
                {m.gl_workspace.name}
              </option>
            ))}
        </select>
      </label>
      <button onClick={() => again((i) => i + 1)}>Atualizar acesso</button>
    </>
  );
  if (client && active && session && user && !recovery)
    return (
      <CloudDirectory
        key={user + scope}
        client={scoped!}
        url={config!.url}
        user={user}
        workspace={scope}
        name={active.gl_workspace.name}
        editable={active.role !== "reader"}
        profile={renderAccount}
        settings={switcher}
        backup={active.role === "owner" ? <CloudBackup client={scoped!} workspace={scope} /> : undefined}
        transfer={active.role === "owner" ? <InitialTransfer client={scoped!} name={active.gl_workspace.name} workspace={scope} done={() => again((i) => i + 1)} /> : undefined}
        role={active.role === "owner" || active.role === "editor" ? active.role : "reader"}
      />
    );
  if (client && (!ready || (session && !recovery && (checking || checkedScope!==authScope))))
    return <Preparation message={ready ? "Verificando seu acesso…" : "Verificando sessão…"}/>;
  return (
    <main className="auth-page access-page">
      <div className="auth-intro">
        <div className="auth-brand">
          <BrandMark size={32}/> Gestão Local
        </div>
        <p>Agenda e finanças do seu estúdio.</p>
        <div className="auth-rule" aria-hidden="true"><BrandMark size={170}/></div>
      </div>
      <section className="auth-card">
        <div className="auth-brand">
          <BrandMark size={32}/> Gestão Local
        </div>
        {!client ? (
          <>
            <h1>Serviço indisponível</h1>
            <p>
              O acesso está temporariamente indisponível. Tente novamente após a
              configuração do aplicativo.
            </p>
          </>
        ) : !ready ? (
          <p role="status">Verificando sessão…</p>
        ) : session && !recovery ? (
          <>
            <h1>Acesso ao estabelecimento</h1>
            {switcher}
            {renderAccount()}
          </>
        ) : (
          <>
            <p className="auth-greeting">{recovery ? "Recuperação de acesso" : "Boas-vindas"}</p>
            <h1>{recovery ? "Alterar senha" : "Entrar"}</h1>
            <p className="auth-lead">{recovery ? "Escolha uma nova senha para a sua conta." : "Acesse seu estabelecimento."}</p>
            <form noValidate onSubmit={auth}>
              <fieldset disabled={busy}>
                {!recovery && (
                  <label>
                    E-mail
                    <input
                      autoComplete="username"
                      type="email"
                      name="email"
                      placeholder="seu@email.com"
                    />
                  </label>
                )}
                <div className="auth-password">
                  <label htmlFor="auth-pass">Senha</label>
                  <div className="pass-field">
                    <input
                      id="auth-pass"
                      name="password"
                      type={visible ? "text" : "password"}
                      autoComplete={
                        recovery ? "new-password" : "current-password"
                      }
                    />
                    <button
                      type="button"
                      aria-label={visible ? "Ocultar senha" : "Mostrar senha"}
                      onClick={() => setVisible(!visible)}
                    >
                      {visible ? <EyeOff size={18} /> : <Eye size={18} />}
                    </button>
                  </div>
                </div>
                <button className="auth-submit" aria-busy={busy}>
                  {busy
                    ? "Aguarde…"
                    : recovery
                      ? "Salvar senha"
                      : "Entrar com senha"}
                </button>
                {!recovery && (
                  <>
                    <div className="auth-divider"><span>ou</span></div>
                    <button className="auth-secondary" value="google">
                      <img alt="" src="/google-sign-in.png" width="20" height="20"/> Entrar com Google
                    </button>
                    <button className="auth-link" value="reset">
                      Recuperar senha
                    </button>
                  </>
                )}
              </fieldset>
            </form>
          </>
        )}
        <p role="status">{status}</p>
      </section>
    </main>
  );
}
