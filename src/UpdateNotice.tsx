import { useEffect, useState } from "react";
import { RefreshCw, X } from "lucide-react";
import { createPortal } from "react-dom";
import type { CloudCache } from "./cloud-sync";

let cache: CloudCache | undefined;
export function guardUpdates(db: CloudCache) {
  cache = db;
  return () => {
    if (cache === db) cache = undefined;
  };
}
function ask(worker: ServiceWorker, type: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const channel = new MessageChannel();
    const timer = setTimeout(() => {
      channel.port1.close();
      reject(Error("A versão não respondeu. Tente verificar novamente."));
    }, 5000);
    channel.port1.onmessage = (e) => {
      clearTimeout(timer);
      channel.port1.close();
      resolve(String(e.data));
    };
    worker.postMessage({ type }, [channel.port2]);
  });
}
export default function UpdateNotice() {
  const [notice, setNotice] = useState<{
    version: string;
    worker: ServiceWorker;
  }>();
  const [visible, show] = useState(false),
    [message, say] = useState(""),
    [applying, apply] = useState(false);
  const [closing, close] = useState(false);
  const [dirty] = useState(() => new Set<HTMLFormElement>());
  useEffect(() => {
    const mark = (event: Event) => {
      const form = (event.target as HTMLElement)?.closest?.("form");
      if (form) dirty.add(form);
    };
    const reset = (event: Event) =>
      dirty.delete(event.target as HTMLFormElement);
    document.addEventListener("input", mark, true);
    document.addEventListener("change", mark, true);
    document.addEventListener("reset", reset, true);
    return () => {
      document.removeEventListener("input", mark, true);
      document.removeEventListener("change", mark, true);
      document.removeEventListener("reset", reset, true);
    };
  }, [dirty]);
  useEffect(() => {
    let alive = true,
      manual = false,
      registration: ServiceWorkerRegistration | undefined;
    let installing: ServiceWorker | null = null;
    const inspect = async () => {
      const worker = registration?.waiting;
      if (!alive || !worker || !navigator.serviceWorker.controller) return;
      try {
        const version = await ask(worker, "GL_VERSION");
        if (!alive || registration?.waiting !== worker) return;
        setNotice({ version, worker });
        say("");
        let dismissed = false;
        try {
          dismissed = localStorage.getItem("gl-deferred-update") === version;
        } catch {
          /* storage unavailable */
        }
        show(manual || !dismissed);
        manual = false;
      } catch {
        if (alive && manual) {
          show(true);
          say("Não foi possível consultar a versão. Tente novamente.");
        }
      }
    };
    const changed = () => {
      if (installing?.state === "installed") void inspect();
    };
    const found = () => {
      installing?.removeEventListener("statechange", changed);
      installing = registration?.installing ?? null;
      installing?.addEventListener("statechange", changed);
    };
    const check = async () => {
      manual = true;
      if (!registration) {
        show(true);
        say("O serviço de atualização ainda não está pronto.");
        return;
      }
      try {
        await registration.update();
        if (!alive) return;
        if (registration.waiting) await inspect();
        else {
          show(true);
          setNotice(undefined);
          say(
            registration.installing
              ? "Verificando a nova versão…"
              : "Você está na versão atual.",
          );
          manual = Boolean(registration.installing);
        }
      } catch {
        if (alive) {
          show(true);
          say("Não foi possível verificar. Confira sua conexão.");
        }
      }
    };
    window.addEventListener("gl-check-update", check);
    if ("serviceWorker" in navigator)
      void navigator.serviceWorker.ready.then((r) => {
        if (!alive) return;
        registration = r;
        r.addEventListener("updatefound", found);
        found();
        void inspect();
      });
    return () => {
      alive = false;
      registration?.removeEventListener("updatefound", found);
      installing?.removeEventListener("statechange", changed);
      window.removeEventListener("gl-check-update", check);
    };
  }, []);
  async function safe() {
    for (const form of dirty) {
      if (!form.isConnected || form.closest("dialog:not([open])"))
        dirty.delete(form);
    }
    if (dirty.size || document.querySelector("dialog[open] form"))
      throw Error("Salve ou feche o formulário antes de atualizar.");
    if (cache && (await cache.queue.count()))
      throw Error("Aguarde a sincronização das alterações antes de atualizar.");
  }
  async function update() {
    if (!notice || applying) return;
    apply(true);
    say("Verificando alterações locais…");
    let timer: ReturnType<typeof setTimeout> | undefined;
    const activated = async () => {
      clearTimeout(timer);
      try {
        await safe();
        location.reload();
      } catch (error) {
        apply(false);
        say((error as Error).message);
        setNotice(undefined);
      }
    };
    try {
      await safe();
      if ((await ask(notice.worker, "GL_TAB_COUNT")) !== "1")
        throw Error("Feche as outras abas do Gestão Local antes de atualizar.");
      await safe();
      navigator.serviceWorker.addEventListener("controllerchange", activated, {
        once: true,
      });
      timer = setTimeout(() => {
        navigator.serviceWorker.removeEventListener(
          "controllerchange",
          activated,
        );
        apply(false);
        say("A atualização ainda não foi aplicada. Tente novamente.");
      }, 15000);
      say("Aplicando a atualização…");
      notice.worker.postMessage({ type: "SKIP_WAITING" });
    } catch (error) {
      clearTimeout(timer);
      navigator.serviceWorker.removeEventListener(
        "controllerchange",
        activated,
      );
      say((error as Error).message);
      apply(false);
    }
  }
  function dismiss() {
    if (notice)
      try {
        localStorage.setItem("gl-deferred-update", notice.version);
      } catch {
        /* storage unavailable */
      }
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) show(false);
    else close(true);
    say("");
  }
  if (!visible) return null;
  return createPortal(
    <aside
      className="update-toast"
      data-closing={closing}
      onAnimationEnd={(e) => {
        if (closing && e.target === e.currentTarget) {
          show(false);
          close(false);
        }
      }}
      aria-label="Atualização do aplicativo"
    >
      <RefreshCw size={20} />
      <div>
        <strong>
          {notice
            ? "Uma nova versão está disponível"
            : "Atualização do aplicativo"}
        </strong>
        <p role="status">{message || "Melhorias para a sua experiência."}</p>
        {notice && (
          <div className="update-actions">
            <button disabled={applying} onClick={update}>
              Atualizar agora
            </button>
            <button disabled={applying} onClick={dismiss}>
              Mais tarde
            </button>
          </div>
        )}
      </div>
      <button
        className="update-close"
        aria-label="Fechar aviso"
        disabled={applying}
        onClick={dismiss}
      >
        <X size={16} />
      </button>
    </aside>,
    document.querySelector(".app-shell") ?? document.body,
  );
}
