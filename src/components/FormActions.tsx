import { Button } from "./ui/button";

export default function FormActions({
  back,
  submit,
  danger = false,
  busy = false,
  onConfirm,
}: {
  back: () => void;
  submit: string;
  danger?: boolean;
  busy?: boolean;
  onConfirm?: () => void;
}) {
  return (
    <div className="dialog-actions form-actions">
      <Button type="button" variant="outline" onClick={back} disabled={busy}>
        Voltar
      </Button>
      <Button
        type={onConfirm ? "button" : "submit"}
        onClick={onConfirm}
        aria-busy={busy}
        variant={danger ? "destructive" : "default"}
        disabled={busy}
      >
        {submit}
      </Button>
    </div>
  );
}
