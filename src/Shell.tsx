import { useRef, useState, type CSSProperties, type ReactNode } from "react";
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
  PanelLeftClose,
  PanelLeftOpen,
  Layers3,
  Ellipsis,
  X,
  UserRound,
} from "lucide-react";
export const pages = [
  ["/", "Visão geral", LayoutDashboard, ""],
  ["/agenda", "Agenda", CalendarDays, "Atendimento"],
  ["/clientes", "Clientes", Users, "Atendimento"],
  ["/servicos", "Serviços", BriefcaseBusiness, "Atendimento"],
  ["/financeiro", "Financeiro", Wallet, "Operações"],
  ["/estoque", "Estoque", Boxes, "Operações"],
  ["/vendas", "Vendas", ShoppingBag, "Operações"],
  ["/configuracoes", "Configurações", Settings, "Administração"],
] as const;
const primary = [pages[0], pages[1], pages[2], pages[4]];
type Props = {
  name: string;
  logo?: string | null;
  colors: CSSProperties;
  theme?: string;
  profile?: (menuToggle: ReactNode) => ReactNode;
  children: ReactNode;
  scope?: string;
  sync?: ReactNode;
  overview?: boolean;
};
export default function Shell({
  name,
  logo,
  colors,
  theme,
  profile,
  children,
  scope = "demo",
  sync,
  overview = false,
}: Props) {
  const key = "gestao-local:menu:" + scope;
  const [open, setOpen] = useState(
    () => localStorage.getItem(key) !== "compact",
  );
  const menu = useRef<HTMLDialogElement>(null);
  const account = useRef<HTMLDialogElement>(null);
  const { pathname } = useLocation();
  const menuToggleLabel = open ? "Recolher menu" : "Abrir menu";
  const MenuToggleIcon = open ? PanelLeftClose : PanelLeftOpen;
  function toggleMenu() {
    setOpen(!open);
    localStorage.setItem(key, open ? "compact" : "expanded");
  }
  return (
    <div
      className={
        "workspace app-shell " +
        (open ? "expanded" : "collapsed") +
        (overview ? " overview-shell" : " module-shell")
      }
      style={colors}
      data-theme={theme ?? "light"}
    >
      <a className="skip" href="#workspace-main">
        Pular para o conteúdo
      </a>
      <aside className="desktop-nav">
        <div className="shell-brand">
          <Layers3 size={22} />
          <strong>Gestão Local</strong>
        </div>
        <nav id="menu-principal" aria-label="Navegação principal">
          {["", "Atendimento", "Operações", "Administração"].map((group) => (
            <div className="nav-group" key={group}>
              {group && <p>{group}</p>}
              {pages
                .filter((p) => p[3] === group)
                .map(([path, label, Icon]) => (
                  <NavLink
                    to={path}
                    end
                    key={path}
                    title={label}
                    aria-label={label}
                  >
                    <Icon size={19} />
                    <span>{label}</span>
                  </NavLink>
                ))}
            </div>
          ))}
        </nav>
        <button
          type="button"
          className="nav-toggle"
          aria-controls="menu-principal"
          aria-expanded={open}
          aria-label={menuToggleLabel}
          title={menuToggleLabel}
          onClick={toggleMenu}
        >
          <MenuToggleIcon size={17} aria-hidden="true" />
        </button>
      </aside>
      <div className="shell-body">
        <header className="shell-header">
          <div className="establishment">
            {logo ? (
              <img alt="" src={logo} />
            ) : (
              <span className="brand-mark">
                <Layers3 size={20} />
              </span>
            )}
            <strong>{name}</strong>
          </div>
          <div className="header-actions">
            {sync}
            {profile && (
              <button
                type="button"
                className="secondary account-button"
                aria-label="Abrir menu da conta"
                onClick={() => account.current?.showModal()}
              >
                <UserRound size={19} />
                <span>Conta</span>
              </button>
            )}
          </div>
        </header>
        <main
          id="workspace-main"
          tabIndex={-1}
          aria-label={
            pages.find(([p]) => p === pathname)?.[1] ?? "Gestão Local"
          }
        >
          {children}
        </main>
      </div>
      <nav className="mobile-nav" aria-label="Navegação móvel">
        {primary.map(([path, label, Icon]) => (
          <NavLink to={path} end key={path} aria-label={label}>
            <Icon size={20} />
            <span>{path === "/" ? "Início" : label}</span>
          </NavLink>
        ))}
        <button
          type="button"
          aria-haspopup="dialog"
          onClick={() => menu.current?.showModal()}
        >
          <Ellipsis size={21} />
          <span>Mais</span>
        </button>
      </nav>
      <dialog ref={menu} className="sheet" aria-labelledby="more-title">
        <div className="sheet-title">
          <h2 id="more-title">Mais opções</h2>
          <button
            className="secondary icon-button"
            aria-label="Fechar menu"
            onClick={() => menu.current?.close()}
          >
            <X size={20} />
          </button>
        </div>
        <nav aria-label="Mais opções">
          {pages
            .filter((p) => !primary.some((m) => m[0] === p[0]))
            .map(([path, label, Icon]) => (
              <NavLink
                key={path}
                to={path}
                onClick={() => menu.current?.close()}
              >
                <Icon size={20} />
                {label}
              </NavLink>
            ))}
        </nav>
        {profile && (
          <button
            className="secondary"
            onClick={() => {
              menu.current?.close();
              account.current?.showModal();
            }}
          >
            Minha conta
          </button>
        )}
      </dialog>
      {profile && (
        <dialog ref={account} className="sheet" aria-labelledby="account-title">
          <div className="sheet-title">
            <h2 id="account-title">Minha conta</h2>
            <button
              className="secondary icon-button"
              aria-label="Fechar conta"
              onClick={() => account.current?.close()}
            >
              <X size={20} />
            </button>
          </div>
          {profile(
            <button
              type="button"
              className="nav-toggle account-nav-toggle"
              aria-controls="menu-principal"
              aria-expanded={open}
              aria-label={menuToggleLabel}
              title={menuToggleLabel}
              onClick={() => {
                toggleMenu();
                account.current?.close();
              }}
            >
              <MenuToggleIcon size={17} aria-hidden="true" />
            </button>,
          )}
          <NavLink to="/configuracoes" onClick={() => account.current?.close()}>
            Configurações e estabelecimento
          </NavLink>
        </dialog>
      )}
    </div>
  );
}
