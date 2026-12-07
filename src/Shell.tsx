import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import BrandMark from "./components/BrandMark";
import { Link, NavLink, useLocation } from "react-router-dom";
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
  Ellipsis,
  X,
  UserRound,
  ChevronRight,
  Menu,
} from "lucide-react";
export const pages = [
  ["/", "Visão geral", LayoutDashboard, ""],
  ["/agenda", "Agenda", CalendarDays, "Atendimento"],
  ["/clientes", "Clientes", Users, "Atendimento"],
  ["/servicos", "Serviços", BriefcaseBusiness, "Atendimento"],
  ["/financeiro", "Financeiro", Wallet, "Gestão"],
  ["/estoque", "Estoque", Boxes, "Gestão"],
  ["/vendas", "Vendas", ShoppingBag, "Gestão"],
  ["/configuracoes", "Configurações", Settings, "Administração"],
] as const;
const primary = [pages[0], pages[1], pages[2], pages[4]];
const submenus: Record<string, [string, string][]> = {
  "/servicos": [["Catálogo", "/servicos"], ["Categorias", "/configuracoes?secao=practice"]],
  "/financeiro": [["A receber", "/financeiro?visao=receber"], ["Planejamento", "/financeiro?visao=planejamento"], ["Relatórios", "/financeiro?visao=relatorios"]],
  "/configuracoes": [["Aparência", "/configuracoes?secao=appearance"], ["Backup", "/configuracoes?secao=backup"]],
};
const menuDescriptions: Record<string, string> = {
  "/servicos": "Catálogo e fichas de materiais",
  "/estoque": "Produtos, materiais e compras",
  "/vendas": "Pedidos e recebimentos",
  "/configuracoes": "Estabelecimento, aparência e conta",
};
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
  showResale?: boolean;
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
  showResale,
}: Props) {
  const visiblePages = pages
    .filter(([path]) => showResale !== false || path !== "/vendas")
    .map(([path, label, Icon, group]) => [
      path, path === "/vendas" && showResale ? "Vendas de produtos" : label, Icon, group,
    ] as const);
  const key = "gestao-local:menu:" + scope;
  const [open, setOpen] = useState(
    () => {
      const saved = localStorage.getItem(key);
      return saved ? saved !== "compact" : !matchMedia("(min-width: 768px) and (max-width: 1050px)").matches;
    },
  );
  useEffect(() => {
    const medium = matchMedia("(min-width: 768px) and (max-width: 1050px)");
    const update = () => {
      if (!localStorage.getItem(key) && matchMedia("(min-width: 768px)").matches) setOpen(!medium.matches);
    };
    medium.addEventListener("change", update);
    return () => medium.removeEventListener("change", update);
  }, [key]);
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
          {logo ? <img className="shell-logo" src={logo} alt=""/> : <span className="brand-mark"><BrandMark size={21}/></span>}
          <div><strong title={name}>{name}</strong><small>Gestão Local</small></div>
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
        </div>
        <nav id="menu-principal" aria-label="Navegação principal">
          {["", "Atendimento", "Gestão", "Administração"].map((group) => (
            <div className="nav-group" key={group}>
              {group && <p>{group}</p>}
              {visiblePages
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
              {profile && pages.some(([path, , , category]) => path === pathname && category === group) && submenus[pathname] && (
                <details className="sidebar-subnav"><summary>{pathname === "/financeiro" ? "Consultas financeiras" : pathname === "/servicos" ? "Catálogo de serviços" : "Preferências"} <ChevronRight size={14} /></summary>
                  {submenus[pathname].map(([label, path]) => <Link key={path} to={path}>{label}</Link>)}
                </details>
              )}
            </div>
          ))}
        </nav>

        {profile && (
          <button type="button" className="sidebar-profile" aria-label="Abrir perfil do estabelecimento" title={name} onClick={() => account.current?.showModal()}>
            {logo ? <img src={logo} alt="" /> : <span className="brand-mark"><UserRound size={17} /></span>}
            <span className="sidebar-profile-name">{name}</span><ChevronRight size={15} />
          </button>
        )}
      </aside>
      <div className="shell-body">
        <header className="shell-header">
          <button type="button" className="mobile-menu-trigger" aria-label="Abrir navegação" onClick={() => menu.current?.showModal()}><Menu size={21} /></button>
          <div className="establishment">
            {logo ? (
              <img alt="" src={logo} />
            ) : (
              <span className="brand-mark">
                <BrandMark size={20} />
              </span>
            )}
            <strong>{name}</strong>
          </div>
          <div className="header-actions">
            {sync}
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
          aria-current={primary.some(([path]) => path === pathname) ? undefined : "page"}
          onClick={() => menu.current?.showModal()}
        >
          <Ellipsis size={21} />
          <span>Mais</span>
        </button>
      </nav>
      <dialog ref={menu} className="sheet mobile-more" aria-labelledby="more-title">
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
          {visiblePages
            .filter((p) => !primary.some((m) => m[0] === p[0]))
            .map(([path, label, Icon]) => (
              <NavLink
                key={path}
                to={path}
                aria-label={label}
                onClick={() => menu.current?.close()}
              >
                <Icon size={20} />
                <span><strong>{label}</strong><small>{menuDescriptions[path]}</small></span>
                <ChevronRight size={16} className="more-chevron" />
              </NavLink>
            ))}
          {profile && <Link to="/financeiro?visao=planejamento" aria-label="Planejamento" onClick={() => menu.current?.close()}>
            <CalendarDays size={20} /><span><strong>Planejamento</strong><small>Metas, reservas e contas futuras</small></span><ChevronRight size={16} />
          </Link>}
          {profile && <Link to="/financeiro?visao=relatorios" aria-label="Relatórios" onClick={() => menu.current?.close()}>
            <Wallet size={20} /><span><strong>Relatórios</strong><small>Resultados e exportação</small></span><ChevronRight size={16} />
          </Link>}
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
        {profile && <div className="more-account">{profile(null)}</div>}
      </dialog>
      {profile && (
        <dialog ref={account} className="sheet account-sheet" aria-labelledby="account-title">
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
