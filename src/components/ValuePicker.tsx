import { searchKey, sortedBy } from "../sorting";
import { useId, useRef, useState, type ReactNode } from "react";
import { Check, ChevronDown, Search, X } from "lucide-react";
import { Button } from "./ui/button";

type Option = { value: string; label: string };
export function PickerDialog({
  title,
  trigger,
  children,
}: {
  title: string;
  trigger: (open: () => void) => ReactNode;
  children: (close: () => void) => ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null),
    heading = useId();
  const close = () => dialog.current?.close();
  return (
    <>
      {trigger(() => dialog.current?.showModal())}
      <dialog
        ref={dialog}
        className="sheet picker-sheet"
        aria-labelledby={heading}
      >
        <div className="sheet-title">
          <h2 id={heading}>{title}</h2>
          <Button
            variant="ghost"
            size="icon"
            type="button"
            aria-label="Fechar seletor"
            onClick={close}
          >
            <X size={18} />
          </Button>
        </div>
        {children(close)}
      </dialog>
    </>
  );
}

export function ValuePicker({
  label,
  name,
  options,
  required = false,
  defaultValue = "",
  custom = false,
  onValueChange,
}: {
  label: string;
  name: string;
  options: Option[];
  required?: boolean;
  defaultValue?: string;
  custom?: boolean;
  onValueChange?: (value: string) => void;
}) {
  const [value, setValue] = useState(defaultValue),
    [query, search] = useState(""),
    [own, setOwn] = useState(false);
  const id = useId(),
    triggerId = useId();
  function selectValue(next:string){
    setValue(next);
    onValueChange?.(next);
    document.getElementById(triggerId)?.closest("form")?.dispatchEvent(new Event("input",{bubbles:true}));
  }
  const filtered = sortedBy(options, option => option.label).filter(option =>
    searchKey(option.label).includes(searchKey(query)),
  );
  return (
    <div className="picker-field">
      <label htmlFor={own ? id : triggerId}>{label}</label>
      <PickerDialog
        title={label}
        trigger={(open) => (
          <button
            type="button"
            id={triggerId}
            className="picker-trigger"
            aria-haspopup="dialog"
            onClick={() => {
              search("");
              open();
            }}
          >
            {options.find((o) => o.value === value)?.label ??
              (value || "Selecionar")}
            <ChevronDown size={17} />
          </button>
        )}
      >
        {(close) => (
          <>
            <label className="picker-search">
              <Search size={17} />
              <input
                type="search"
                autoFocus
                aria-label={"Pesquisar " + label.toLowerCase()}
                value={query}
                onKeyDown={(e) => {
                  if (e.key === "Enter") e.preventDefault();
                }}
                onChange={(e) => search(e.target.value)}
              />
            </label>
            <div className="picker-options">
              {!filtered.length && (
                <p className="empty-state">Nenhuma opção encontrada.</p>
              )}
              {!required && !custom && (
                <button
                  type="button"
                  onClick={() => {
                    selectValue("");
                    close();
                  }}
                >
                  Sem identificação
                </button>
              )}
              {filtered.map((option) => (
                <button
                  type="button"
                  key={option.value}
                  aria-pressed={value === option.value}
                  onClick={() => {
                    setOwn(false);
                    selectValue(option.value);
                    close();
                  }}
                >
                  {option.label}
                  {value === option.value && <Check size={18} />}
                </button>
              ))}
              {custom && (
                <button
                  type="button"
                  onClick={() => {
                    setOwn(true);
                    selectValue("");
                    close();
                    requestAnimationFrame(() =>
                      document.getElementById(id)?.focus(),
                    );
                  }}
                >
                  Outros · Escrever opção
                </button>
              )}
            </div>
          </>
        )}
      </PickerDialog>
      {own && (
        <input
          id={id}
          name={name}
          required={required}
          value={value}
          maxLength={120}
          onChange={(e) => {
            setValue(e.target.value);
            onValueChange?.(e.target.value);
          }}
          placeholder="Escreva a opção"
        />
      )}
      {!own && <input type="hidden" name={name} value={value} />}
    </div>
  );
}
