import ActionLink from "./components/ActionLink";
import { sortedBy } from "./sorting";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Bell,
  Boxes,
  CalendarDays,
  Check,
  ChevronRight,
  Cloud,
  Filter,
  Settings2,
  Users,
  Wallet,
  X,
} from "lucide-react";
import { Link } from "react-router-dom";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Entity } from "./cloud-sync";
import {
  categories,
  notices,
  type Preferences,
  type Category,
} from "./notifications";
const sortedCategories = sortedBy(categories, category => category);
const icons = {
  Agenda: CalendarDays,
  Clientes: Users,
  Financeiro: Wallet,
  Estoque: Boxes,
  Sistema: Cloud,
};
export default function NotificationCenter({
  client,
  workspace,
  user,
  records,
  pending,
  failed,
  settings = false,
}: {
  client: SupabaseClient;
  workspace: string;
  user: string;
  records: Entity[];
  pending: number;
  failed: boolean;
  settings?: boolean;
}) {
  const key = "gl-notifications:" + workspace + ":" + user,
    dialog = useRef<HTMLDialogElement>(null);
  type Personal = { seen: Record<string, string>; preferences: Preferences };
  const empty: Personal = { seen: {}, preferences: {} };
  const [personal, set] = useState<Personal>(() => {
    try {
      return JSON.parse(localStorage.getItem(key) ?? "null") ?? empty;
    } catch {
      return empty;
    }
  });
  const [unread, filter] = useState(false),
    [category, choose] = useState<Category | "">(""),
    [clock, tick] = useState(() => new Date()),
    [message, say] = useState("");
  const read = useCallback(async () => {
    const { data, error } = await client
      .from("gl_notification_state")
      .select("seen,preferences")
      .eq("workspace", workspace)
      .eq("member", user)
      .maybeSingle();
    if (!error) {
      const value =
        data?.seen && data?.preferences ? data : { seen: {}, preferences: {} };
      set(value as Personal);
      try {
        localStorage.setItem(key, JSON.stringify(value));
      } catch {
        /* storage unavailable */
      }
    }
  }, [client, workspace, user, key]);
  useEffect(() => {
    void read();
    const id = setInterval(() => tick(new Date()), 30000);
    window.addEventListener("focus", read);
    window.addEventListener("gl-notifications", read);
    return () => {
      clearInterval(id);
      window.removeEventListener("focus", read);
      window.removeEventListener("gl-notifications", read);
    };
  }, [read]);
  const all = useMemo(
    () => notices(records, personal.preferences, pending, failed, clock),
    [records, personal.preferences, pending, failed, clock],
  );
  const fresh = all.filter((n) => !personal.seen[n.id]);
  async function save(ids: string[], prefs: Preferences = {}) {
    try {
      for (let i = 0; i < Math.max(ids.length, 1); i += 500) {
        const { error } = await client.rpc("gl_notification_save", {
          w: workspace,
          ids: ids.slice(i, i + 500),
          prefs,
        });
        if (error) throw error;
      }
      await read();
      dispatchEvent(new Event("gl-notifications"));
      say("");
    } catch {
      say("Não foi possível salvar. Confira a conexão e tente novamente.");
    }
  }
  if (settings)
    return (
      <section className="commercial-panel">
        <p>Os lembretes aparecem enquanto o aplicativo está aberto.</p>
        {sortedCategories.map((c) => (
          <label className="switch-line" key={c}>
            <input
              type="checkbox"
              checked={personal.preferences[c] !== false}
              onChange={(e) => void save([], { [c]: e.target.checked })}
            />
            {c}
          </label>
        ))}
        <label>
          Antecedência do atendimento
          <select
            value={personal.preferences.lead ?? 30}
            onChange={(e) => void save([], { lead: Number(e.target.value) })}
          >
            {[0, 15, 30, 60, 1440].map((v, i) => (
              <option key={v} value={v}>
                {
                  [
                    "No horário",
                    "15 minutos",
                    "30 minutos",
                    "Uma hora",
                    "Um dia",
                  ][i]
                }
              </option>
            ))}
          </select>
        </label>
        <label className="switch-line">
          <input
            type="checkbox"
            checked={!!personal.preferences.birthdays}
            onChange={(e) => void save([], { birthdays: e.target.checked })}
          />
          Lembretes de aniversário
        </label>
        {personal.preferences.birthdays && (
          <label>
            Antecedência do aniversário
            <select
              value={personal.preferences.birthdayDays ?? 0}
              onChange={(e) =>
                void save([], { birthdayDays: Number(e.target.value) })
              }
            >
              {[0, 1, 3, 7].map((n) => (
                <option key={n} value={n}>
                  {n ? n + " dias antes" : "No dia"}
                </option>
              ))}
            </select>
          </label>
        )}
        <p role="status">{message}</p>
      </section>
    );
  const visible = (unread ? fresh : all).filter(
    (n) => !category || n.category === category,
  );
  const group = (d: string) => {
    const days = Math.round(
      (Date.parse(clock.toLocaleDateString("en-CA") + "T12:00Z") -
        Date.parse(d.slice(0, 10) + "T12:00Z")) /
        86400000,
    );
    return days < 0
      ? "Próximas"
      : days === 0
        ? "Hoje"
        : days === 1
          ? "Ontem"
          : days < 7
            ? "Esta semana"
            : "Anteriores";
  };
  return (
    <>
      <button
        className="compact-action"
        type="button"
        title="Notificações"
        aria-label={"Notificações · " + fresh.length + " não lidas"}
        onClick={() => {
          dialog.current?.showModal();
          void read();
        }}
      >
        <Bell size={19} strokeWidth={1.5} />
        {fresh.length > 0 && <span className="bell-count">{fresh.length}</span>}
      </button>
      <dialog
        ref={dialog}
        className="notice-center sheet"
        aria-label="Notificações"
      >
        <div className="sheet-title">
          <h2>Notificações</h2>
          <button
            className="compact-action"
            aria-label="Fechar notificações"
            onClick={() => dialog.current?.close()}
          >
            <X size={18} />
          </button>
        </div>
        <div className="notice-tools">
          <div className="segmented">
            {["Todas", "Não lidas"].map((s, i) => (
              <button
                className="secondary"
                key={s}
                aria-pressed={unread === !!i}
                onClick={() => filter(!!i)}
              >
                {s}
              </button>
            ))}
          </div>
          <label>
            <Filter size={16} />
            <select
              aria-label="Categoria de notificação"
              value={category}
              onChange={(e) => choose(e.target.value as Category)}
            >
              <option value="">Categorias</option>
              {sortedCategories.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </label>
        </div>
        {fresh.length > 0 && (
          <button
            type="button"
            className="secondary"
            onClick={() => void save(fresh.map((n) => n.id))}
          >
            <Check size={15} />
            Marcar todas como lidas
          </button>
        )}
        {["Hoje", "Próximas", "Ontem", "Esta semana", "Anteriores"].map((g) => {
          const list = visible.filter((n) => group(n.date) === g);
          return (
            list.length > 0 && (
              <section key={g}>
                <h3>{g}</h3>
                {list.map((n) => {
                  const Icon = icons[n.category];
                  return (
                    <Link
                      key={n.id}
                      className="notice-row"
                      data-read={!!personal.seen[n.id]}
                      to={n.url}
                      onClick={() => {
                        void save([n.id]);
                        dialog.current?.close();
                      }}
                    >
                      <Icon size={18} />
                      <span>
                        <strong>{n.title}</strong>
                        <small>
                          {n.detail} · {n.date.replace("T", " ")}
                        </small>
                      </span>
                      <ChevronRight size={15} />
                    </Link>
                  );
                })}
              </section>
            )
          );
        })}
        {!visible.length && <p>Nenhuma notificação para este filtro.</p>}
        <ActionLink
          to="/configuracoes?secao=notifications"
          onClick={() => dialog.current?.close()}
        >
          <Settings2 size={16} />
          Preferências de notificações
        </ActionLink>
        <p role="status">{message}</p>
      </dialog>
    </>
  );
}
