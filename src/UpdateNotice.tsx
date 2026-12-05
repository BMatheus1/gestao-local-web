import { useEffect, useState } from "react";
export default function UpdateNotice() {
  const [waiting, show] = useState<ServiceWorker>();
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    let active = true;
    let registration: ServiceWorkerRegistration | undefined;
    const found = () => {
      const worker = registration?.installing;
      worker?.addEventListener("statechange", () => {
        if (
          active &&
          worker.state === "installed" &&
          navigator.serviceWorker.controller
        )
          show(worker);
      });
    };
    void navigator.serviceWorker.ready.then((r) => {
      if (!active) return;
      registration = r;
      if (r.waiting) show(r.waiting);
      r.addEventListener("updatefound", found);
    });
    return () => {
      active = false;
      registration?.removeEventListener("updatefound", found);
    };
  }, []);
  if (!waiting) return null;
  return (
    <aside role="status">
      Nova versão disponível.{" "}
      <button
        onClick={() => {
          if (
            !confirm(
              "Concluiu as operações e salvou seus formulários? Aplicar a atualização agora?",
            )
          )
            return;
          navigator.serviceWorker.addEventListener(
            "controllerchange",
            () => location.reload(),
            { once: true },
          );
          waiting.postMessage({ type: "SKIP_WAITING" });
        }}
      >
        Aplicar atualização
      </button>
    </aside>
  );
}
