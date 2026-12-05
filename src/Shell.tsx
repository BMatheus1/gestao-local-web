import { useState, type CSSProperties, type ReactNode } from "react";
import { NavLink, useLocation } from "react-router-dom";
import {
  LayoutDashboard,
  Users,
  BriefcaseBusiness,
  Wallet,
  Boxes,
  ShoppingBag,
  CalendarDays,
  Settings,
  PanelLeft,
  Layers3,
} from "lucide-react";
const pages = [
  ["/", "Visão geral", LayoutDashboard],
  ["/agenda", "Agenda", CalendarDays],
  ["/clientes", "Clientes", Users],
  ["/servicos", "Serviços", BriefcaseBusiness],
  ["/financeiro", "Financeiro", Wallet],
  ["/estoque", "Estoque", Boxes],
  ["/vendas", "Vendas", ShoppingBag],
  ["/configuracoes", "Configurações", Settings],
] as const;
export default function Shell({
  name,
  logo,
  colors,
  theme,
  profile,
  children,
}: {
  name: string;
  logo?: string | null;
  colors: CSSProperties;
  theme?: string;
  profile?: ReactNode;
  children: ReactNode;
}) {
  const [open, toggle] = useState(true);
  const { pathname } = useLocation();
  return (
    <div
      className={"workspace app-shell " + (open ? "expanded" : "collapsed")}
      style={colors}
      data-theme={theme ?? "light"}
    >
      <aside>
        <div className="shell-brand">
          <Layers3 size={23} />
          <strong>Gestão Local</strong>
        </div>
        <button
          className="nav-toggle"
          aria-controls="menu-principal"
          aria-expanded={open}
          onClick={() => toggle(!open)}
        >
          <PanelLeft size={18} />
          {open ? "Recolher menu" : "Abrir menu"}
        </button>
        <nav
          id="menu-principal"
          aria-label="Navegação principal"
          hidden={!open}
        >
          {pages.map(([path, label, Icon]) => (
            <NavLink to={path} end key={path}>
              <Icon size={18} />
              {label}
            </NavLink>
          ))}
        </nav>
      </aside>
      <div className="shell-body">
        <header className="shell-header">
          <div>
            {logo && <img alt="" src={logo} />}
            <strong>{name}</strong>
          </div>
          {profile}
        </header>
        <main
          aria-label={
            pages.find(([p]) => p === pathname)?.[1] ?? "Gestão Local"
          }
        >
          {children}
        </main>
      </div>
    </div>
  );
}
