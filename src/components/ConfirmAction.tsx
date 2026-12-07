import { useState } from "react";
import { Trash2, type LucideIcon } from "lucide-react";
import { Button } from "./ui/button";
import FormActions from "./FormActions";
import WorkPanel from "./WorkPanel";

export function ConfirmAction({
  title,
  description, blockedReason,
  action,
  confirmLabel = "Confirmar exclusão",
  triggerLabel,
  icon: Icon = Trash2,
}: {
  title: string;
  description: string;
  blockedReason?: string;
  action: () => Promise<void>;
  confirmLabel?: string;
  triggerLabel?: string;
  icon?: LucideIcon;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const close = () => setOpen(false);
  return (
    <>
      <Button
        type="button"
        size={triggerLabel ? "md" : "icon"}
        variant="destructive"
        aria-label={title}
        title={title}
        onClick={() => {
          setError("");
          setOpen(true);
        }}
      >
        <Icon size={17} />
        {triggerLabel}
      </Button>
      {open && (
        <WorkPanel
          title={title}
          compact
          icon={<Icon size={19} />}
          open
          close={close}
        >
          <div className="confirmation-content">
            <p className="form-impact">{blockedReason || description}</p>
            {error && <p role="alert">{error}</p>}
            {blockedReason ? <div className="dialog-actions"><Button type="button" variant="outline" onClick={close}>Voltar</Button></div> : <FormActions
              back={close}
              busy={busy}
              danger
              submit={
                confirmLabel.startsWith("Excluir")
                  ? "Confirmar exclusão"
                  : confirmLabel
              }
              onConfirm={async () => {
                if (busy) return;
                setBusy(true);
                try {
                  await action();
                  close();
                } catch (err) {
                  setError(String(err));
                } finally {
                  setBusy(false);
                }
              }}
            />}
          </div>
        </WorkPanel>
      )}
    </>
  );
}
