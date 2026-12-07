import { useEffect, useId, useRef, type ReactNode } from "react";
import { X } from "lucide-react";
import { Button } from "./ui/button";

export default function WorkPanel({
  title, open, close, children, compact = false, icon,
}: { title: string; open: boolean; close: () => void; children: ReactNode; compact?: boolean; icon?: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useId();
  useEffect(() => {
    const panel = dialog.current;
    if (open && !panel?.open) panel?.showModal();
    if (!open && panel?.open) panel.close();
  }, [open]);
  return (
    <dialog
      ref={dialog}
      className={"sheet work-panel" + (compact ? " compact-panel" : "")}
      aria-labelledby={heading}
      onClose={(event) => {
        if (event.target === event.currentTarget) close();
      }}
    >
      <header className="sheet-title">
        <h2 id={heading}>{icon}{title}</h2>
        <Button type="button" variant="ghost" size="icon" aria-label="Fechar formulário" onClick={() => dialog.current?.close()}>
          <X size={19} />
        </Button>
      </header>
      {children}
    </dialog>
  );
}
