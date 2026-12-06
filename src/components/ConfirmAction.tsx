import { useState } from "react";
import { Trash2, type LucideIcon } from "lucide-react";
import { PickerDialog } from "./ValuePicker";
import { Button } from "./ui/button";

export function ConfirmAction({
  title,
  description,
  action,
  confirmLabel = "Arquivar",
  triggerLabel,
  icon: Icon = Trash2,
}: {
  title: string;
  description: string;
  action: () => Promise<void>;
  confirmLabel?: string;
  triggerLabel?: string;
  icon?: LucideIcon;
}) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  return (
    <PickerDialog
      title={title}
      trigger={(open) => (
        <Button
          size={triggerLabel ? "md" : "icon"}
          variant="destructive"
          type="button"
          aria-label={title}
          title={title}
          onClick={() => {
            setError("");
            open();
          }}
        >
          <Icon size={17} />
          {triggerLabel}
        </Button>
      )}
    >
      {(close) => (
        <>
          <p className="confirmation-text">{description}</p>
          <div className="dialog-actions">
            <Button
              variant="outline"
              type="button"
              disabled={busy}
              onClick={close}
            >
              Voltar
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={busy}
              aria-busy={busy}
              onClick={async () => {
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
            >
              {busy ? "Aguarde…" : confirmLabel}
            </Button>
          </div>
          <p role="alert">{error}</p>
        </>
      )}
    </PickerDialog>
  );
}
