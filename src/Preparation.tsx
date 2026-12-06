import BrandMark from "./components/BrandMark";
import type { ReactNode } from "react";
export default function Preparation({
  message,
  children,
}: {
  message: string;
  children?: ReactNode;
}) {
  return (
    <main className="preparation">
      <section>
        <BrandMark size={52} />
        <strong>Gestão Local</strong>
        {!children && (
          <span className="preparation-progress" aria-hidden="true" />
        )}
        <p role="status">{message}</p>
        {children}
      </section>
    </main>
  );
}
