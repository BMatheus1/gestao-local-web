import type { ReactNode } from "react";

import { ChevronRight } from "lucide-react";

export default function ModuleHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description?: string;
  actions?: ReactNode;
}) {
  return (
    <header className="module-header">
      <div>
        <nav aria-label="Localização">
          <span>Gestão Local</span>
          <ChevronRight size={14} />
          <span>{title}</span>
        </nav>
        <h1>{title}</h1>
        {description && <p>{description}</p>}
      </div>
      {actions && <div className="module-actions">{actions}</div>}
    </header>
  );
}
