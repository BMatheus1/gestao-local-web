import ActionLink from "./components/ActionLink";
import {
  Check,
  CloudOff,
  RefreshCw,
  Clock3,
  TriangleAlert,
  X,
} from "lucide-react";
import { useEffect, useState } from "react";
import { PickerDialog } from "./components/ValuePicker";
import { useAvailableVersion } from "./UpdateNotice";
export default function SystemStatus({
  pending,
  error,
  sync,
}: {
  pending: number;
  error: boolean;
  sync: string;
}) {
  const version = useAvailableVersion(),
    [online, setOnline] = useState(navigator.onLine);
  useEffect(() => {
    const change = () => setOnline(navigator.onLine);
    addEventListener("online", change);
    addEventListener("offline", change);
    return () => {
      removeEventListener("online", change);
      removeEventListener("offline", change);
    };
  }, []);
  const state = !online
    ? "Sem conexão"
    : error
      ? "Erro de sincronização"
      : pending
        ? pending + " operações pendentes"
        : sync === "busy"
          ? "Sincronizando dados"
          : "Dados sincronizados";
  const title = version
    ? "Nova versão disponível — clique para atualizar"
    : state === "Dados sincronizados"
      ? "Tudo atualizado"
      : state;
  const Icon = version
    ? X
    : !online
      ? CloudOff
      : error
        ? TriangleAlert
        : pending
          ? Clock3
          : sync === "busy"
            ? RefreshCw
            : Check;
  return (
    <PickerDialog
      title="Estado do aplicativo"
      trigger={(open) => (
        <button
          className={
            "compact-action status-action " +
            (version
              ? "new"
              : !online
                ? "offline"
                : error
                  ? "error"
                  : sync === "busy"
                    ? "syncing"
                    : "")
          }
          title={title}
          aria-label={title}
          onClick={open}
        >
          <Icon size={18} />
        </button>
      )}
    >
      {(close) => (
        <>
          <p>{state}</p>
          <p>
            {version
              ? "Nova versão disponível"
              : "Versão instalada · " + __GL_BUILD__.id.slice(0, 12)}
          </p>
          <button
            onClick={() => {
              close();
              dispatchEvent(new Event("gl-check-update"));
            }}
          >
            {version ? "Ver atualização" : "Verificar atualizações"}
          </button>
          {error && (
            <ActionLink to="/configuracoes?secao=sync" onClick={close}>Detalhes da sincronização</ActionLink>
          )}
        </>
      )}
    </PickerDialog>
  );
}
