import ActionLink from "./components/ActionLink";
import { businessToday } from "./opening-hours";
import DirectoryFilters from "./DirectoryFilters";
import CloudRecipe from "./CloudRecipe";
import { searchKey, sortedBy, sortedNames } from "./sorting";
import { FlaskConical } from "lucide-react";
import NotificationCenter from "./NotificationCenter";
import HelpCenter from "./HelpCenter";
import CustomerProfile from "./CustomerProfile";
import CloudCalculator from "./CloudCalculator";
import CloudLoyalty from "./CloudLoyalty";
import CloudOffers, {Features, ContractCard, sessionAvailability} from "./CloudOffers";
import { History } from "lucide-react";
import { NotebookPen } from "lucide-react";
import CategorySettings, { categoryOptions } from "./CategorySettings";
import ModuleHeader from "./components/ModuleHeader";
import WorkPanel from "./components/WorkPanel";
import { Plus, Users, BriefcaseBusiness } from "lucide-react";
import { ArrowLeft, ArrowRight, ChevronRight, Cloud, Info, Layers3, Palette, RefreshCw, ShieldCheck, SlidersHorizontal, Store } from "lucide-react";
import { cents, money, today } from "./domain";
import { ConfirmAction } from "./components/ConfirmAction";
import { Pencil } from "lucide-react";
import { resaleEnabled } from "./resale";
import PremiumDashboard from "./PremiumDashboard";
import { practiceSuggestions } from "./aesthetics";
import { ValuePicker } from "./components/ValuePicker";
import Shell from "./Shell";
import { Link, NavLink, useLocation, useSearchParams } from "react-router-dom";

import type { ReactNode } from "react";
import CloudRegister from "./CloudRegister";
import Preparation from "./Preparation";
import HoursEditor from "./HoursEditor";
import SystemStatus from "./SystemStatus";
import { guardUpdates, beginSync } from "./UpdateNotice";
import CloudIdentity from "./CloudIdentity";
import { identityTheme } from "./themes";
import CloudFinance from "./CloudFinance";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { liveQuery } from "dexie";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  CloudCache,
  synchronize,
  type Entity,
  type Pending,
} from "./cloud-sync";
export default function CloudDirectory({
  client,
  url,
  user,
  workspace,
  name,
  editable,
  profile,
  settings, backup, transfer, role,
}: {
  client: SupabaseClient;
  url: string;
  user: string;
  workspace: string;
  name: string;
  editable: boolean;
  profile: (menuToggle: ReactNode) => ReactNode;
  settings: ReactNode;
  backup?: ReactNode;
  transfer?: ReactNode;
  role: "owner" | "editor" | "reader";
}) {
  const page = useLocation().pathname.replace(/\/$/, "") || "/";
  const directory = page === "/clientes" || page === "/servicos",
    kind = page === "/servicos" ? "service" : "client";
  const [query, setQuery] = useState("");
  const [params, setParams] = useSearchParams();
  const [categoryFilter, setCategoryFilter] = useState("");
  const [birthdayOnly, setBirthdayOnly] = useState(false);
  const entryName = kind === "client" ? "cliente" : "serviço";
  const entryOpen = params.has("novo");
  const settingsNav = [
    ["business", "Estabelecimento", "Nome, contato e responsável", Store],
    ["appearance", "Aparência", "Logo, cores e tema", Palette],
    ["notifications","Notificações","Categorias e antecedência dos lembretes",SlidersHorizontal],
    ["features","Funcionalidades opcionais","Revenda, combos, pacotes e fidelidade",Layers3],
    ["personal", "Personalização", "Indicadores e atalhos", SlidersHorizontal],
    ["practice", "Cadastros e sugestões", "Áreas de atuação e categorias", Layers3],
    ["account", "Conta e segurança", "Conta conectada e permissões", ShieldCheck],
    ["sync", "Dados e sincronização", "Estado e transferência de dados", RefreshCw],
    ["backup", "Backup", "Cópia criptografada e Google Drive", Cloud],
    ["about", "Sobre e ajuda", "Orientações e informações do aplicativo", Info],
  ] as const;
  const selectedSettings = settingsNav.find(([id]) => id === params.get("secao"));
  const settingsPage = selectedSettings?.[0] ?? (editable ? "business" : "account");
  const identitySection = settingsPage === "business" || settingsPage === "appearance" || settingsPage === "practice";
  function openEntry() { setParams({ novo: "1" }); }
  function closeEntry() {
    setEdit(undefined);
    setSavedRecipe(undefined);
    resetForm((v) => v + 1);
    setParams((current) => {
      const next = new URLSearchParams(current);
      next.delete("novo");
      return next;
    }, { replace: true });
  }
  const [formVersion, resetForm] = useState(0);
  const [savedRecipe, setSavedRecipe] = useState<{id:string, revision:number}>();
  const db = useMemo(
    () => new CloudCache(url, user, workspace),
    [url, user, workspace],
  );
  const [syncedRecords, show] = useState<Entity[]>([]),
    [pending, queue] = useState<Pending[]>([]),
    [status, notify] = useState("");
  const [syncState,setSyncState]=useState("busy");
  const hoursDraft=pending.find(p=>!p.conflict && p.command?.action==="openingHours");
  const featuresDraft=pending.find(p=>!p.conflict && p.command?.action==="features")?.command;
  const records=useMemo(()=>{
    const deletions = new Map(pending.filter(p=>!p.conflict && p.entity.collection==="names" && p.entity.body===null).map(p=>[p.entity.id,p.entity.revision]));
    let rows = deletions.size ? syncedRecords.map(r=>r.collection==="names" && r.revision===deletions.get(r.id) && r.body
      ? {...r,body:{...r.body,kind:r.body.kind==="client" ? "removedClient" as const : "removedService" as const}} : r) : syncedRecords;
    const removals = new Map(pending.flatMap(p => {
      if (p.conflict || !p.command || !["stockDelete","catalogDelete"].includes(p.command.action)) return [];
      const collection = p.command.action === "stockDelete" ? "items" : "register";
      return [[collection + ":" + p.command.target, p.command.expected] as const];
    }));
    if (removals.size) rows=rows.map(r=>r.body && removals.get(r.collection + ":" + r.id) === r.revision
      ? {...r,body:{...r.body,state:"archived"}} : r);
    if (featuresDraft) {
      const saved=rows.find(r=>r.collection==="register" && r.id==="features");
      if ((saved?.revision ?? 0) === featuresDraft.expected) {
        const body={...saved?.body,kind:"features" as const};
        for (const key of ["resale","combo","package","loyalty"] as const) {
          if (key in featuresDraft) body[key] = String(featuresDraft[key]) === "true";
        }
        rows=[...rows.filter(r=>r!==saved),{collection:"register",id:"features",revision:saved?.revision ?? 0,body}];
      }
    }
    const settings=hoursDraft?.command?.settings;
    if(typeof settings!=="string") return rows;
    const prior=rows.find(r=>r.collection==="register" && r.id==="opening-hours");
    const local:Entity={collection:"register",id:"opening-hours",revision:prior?.revision ?? 0,body:{kind:"openingHours",hours:JSON.parse(settings)}};
    return [...rows.filter(r=>r!==prior),local];
  },[syncedRecords,pending,hoursDraft,featuresDraft]);
  const [identityChecked, checkIdentity] = useState(false);
  const [visual, setVisual] = useState<{identity?:Entity; error?:string}>();
  const [visualRetry, retryVisual] = useState(0);
  useEffect(()=>guardUpdates(db),[db]);
  useEffect(()=>{
    const ac=new AbortController();
    async function prepare() {
      const [saved,absence]=await Promise.all([db.records.get(["identity",workspace]),db.cursor.get("identity-checked")]);
      if(ac.signal.aborted) return;
      if(saved || absence || !navigator.onLine) {setVisual({identity:saved});return;}
      // Fetch only the visual identity. The ledger and reports synchronize independently.
      const {data,error}=await client.from("gl_record").select("collection,id,revision,body").eq("workspace",workspace)
        .eq("collection","identity").eq("id",workspace).limit(1).abortSignal(AbortSignal.any([ac.signal,AbortSignal.timeout(20000)]));
      if(ac.signal.aborted) return;
      if(error) throw error;
      const identity=(data as Entity[]).find(r=>r.collection==="identity" && r.id===workspace);
      await db.transaction("rw",db.records,db.cursor,async()=>{
        if(identity && ((await db.records.get(["identity",workspace]))?.revision ?? -1)<identity.revision) await db.records.put(identity);
        await db.cursor.put({id:"identity-checked",revision:identity?.revision ?? 0});
      });
      if(!ac.signal.aborted) setVisual({identity});
    }
    setVisual(undefined);
    void prepare().catch(()=>{if(!ac.signal.aborted)setVisual({error:"Não foi possível preparar o estabelecimento."});});
    return ()=>ac.abort();
  },[client,db,workspace,visualRetry]);
  const [edit, setEdit] = useState<Entity>(),
    [trigger, refresh] = useState(0);
  useEffect(
    () => () => {
      db.close();
    },
    [db],
  );
  useEffect(() => {
    const ac = new AbortController();
    let running = false,
      again = false,
      retry = 0,
      delay = 2000;
    async function run() {
      if (running) {
        again = true;
        return;
      }
      if (ac.signal.aborted) return;
      clearTimeout(retry);
      running = true;
      setSyncState("busy");const done=beginSync();
      try {
        do {
          again = false;
          await synchronize(client, db, workspace, ac.signal);
        } while (again);
        delay = 2000;
        if(ac.signal.aborted) return;
        const synced=await db.records.toArray();
        if(ac.signal.aborted) return;
        show(synced);
        checkIdentity(true);
        setSyncState("synced");notify("Sincronizado.");
      } catch (err) {
        if (!ac.signal.aborted)setSyncState("error");
        if (!ac.signal.aborted)
          notify(
            navigator.onLine
              ? "Sincronização pendente. " + String(err)
              : "Offline · alterações guardadas neste dispositivo.",
          );
        if (!ac.signal.aborted && navigator.onLine) {
          retry = window.setTimeout(run, delay);
          delay = Math.min(120000, 2 * delay);
        }
      } finally {
        done();running = false;
      }
    }
    const sub = liveQuery(async () => ({
      rows: await db.records.toArray(),
      ops: await db.queue.toArray(),
    })).subscribe((v) => {
      show(v.rows);
      queue(v.ops);
    });
    const channel = client
      .channel("revisao-" + workspace)
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "gl_workspace",
          filter: "id=eq." + workspace,
        },
        run,
      )
      .subscribe((state) => {
        if (state === "SUBSCRIBED") void run();
      });
    void run();
    addEventListener("online", run);
    addEventListener("focus", run);
    return () => {
      ac.abort();
      clearTimeout(retry);
      sub.unsubscribe();
      removeEventListener("online", run);
      removeEventListener("focus", run);
      void client.removeChannel(channel);
    };
  }, [client, db, workspace, trigger]);
  const currentService = edit?.body?.kind==="service" ? records.find(r=>r.collection==="names" && r.id===edit.id) : undefined;
  const waitingForRecipe = !!savedRecipe && savedRecipe.id===edit?.id && (currentService?.revision ?? 0)<=savedRecipe.revision &&
    !pending.some(p=>p.conflict && p.command?.action==="recipe" && p.command.target===savedRecipe.id);
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget,
      f = new FormData(form);
    const kind = String(f.get("kind"));
    const base = edit?.body?.kind === kind ? edit : undefined;
    if(waitingForRecipe) return;
    // A ficha altera a revisão do serviço sem alterar os campos abertos neste formulário.
    const serviceFields = ["kind","name","category","duration","price","cost","notes"] as const;
    const revision = base && currentService && serviceFields.every(key=>base.body?.[key]===currentService.body?.[key])
      ? currentService.revision : base?.revision ?? 0;
    const field = (key: string) => String(f.get(key) ?? "").trim();
    const name = String(f.get("name") ?? "").trim();
    if (!name) {
      notify("Informe o nome do cadastro.");
      return;
    }
    if(kind==="client" && (field("birthMonth") || field("birthDay") || field("birthYear"))){
      const date=(field("birthYear")||"2000")+"-"+field("birthMonth").padStart(2,"0")+"-"+field("birthDay").padStart(2,"0");
      const d=new Date(date+"T12:00:00Z");
      if(!Number.isFinite(d.getTime()) || d.toISOString().slice(0,10)!==date){notify("Informe um dia e mês válidos para o aniversário.");return;}
    }
    try {
      await db.enqueue({
        collection: "names",
        id: base?.id ?? crypto.randomUUID(),
        revision,
        body: {
          name,
          kind: kind === "service" ? "service" : "client",
          ...(kind === "service"
            ? {
                category: field("category"),
                duration: Number(field("duration")),
                price: cents(field("price")),
                cost: cents(field("cost")),
                notes: field("notes"),
              }
            : {
                birthday: field("birthMonth") && field("birthDay") ? [field("birthYear"),field("birthMonth").padStart(2,"0"),field("birthDay").padStart(2,"0")].filter(Boolean).join("-") : "",
                preferences:field("preferences"), returnDate:field("returnDate"),contactAllowed:f.has("contactAllowed"),
                phone: field("phone"),
                email: field("email"),
                ...(base?.body?.origin !== undefined ? { origin: base.body.origin } : {}),
                notes: field("notes"),
              }),
        },
      });
      closeEntry();
      refresh((t) => t + 1);
    } catch {
      notify("Já existe uma alteração pendente para este registro.");
    }
  }
  const notificationProps={client,workspace,user,records,pending:pending.length,failed:pending.some(p=>!!p.conflict)||syncState==="error"};
  const showResale = resaleEnabled(records);
  const features=records.find(r=>r.collection==="register" && r.id==="features");
  const offerTabs=(["combo","package"] as const).filter(type=>features?.body?.[type] || records.some(r=>r.body?.type===type || r.body?.contract?.type===type));
  const offerTab=page==="/servicos"?offerTabs.find(type=>type===params.get("oferta")):undefined;
  const send=async (cmd:import("./cloud-sync").Command)=>{await db.enqueueCommand(cmd);refresh(t=>t+1)};
  const storedIdentity = records.find((r) => r.collection === "identity");
  const identity = (storedIdentity?.revision ?? -1) >= (visual?.identity?.revision ?? -1) ? storedIdentity : visual?.identity;
  const clientBookings = useMemo(() => {
    const grouped = new Map<string, Entity[]>();
    for (const row of records) {
      const clientId = row.body?.client;
      if (row.collection !== "bookings" || !clientId) continue;
      const list = grouped.get(clientId) ?? [];
      list.push(row);
      grouped.set(clientId, list);
    }
    return grouped;
  }, [records]);

  const pendingSessionNames = useMemo(()=>{
    const protectedNames = new Set<string>();
    if (!directory) return protectedNames;
    const day=businessToday(records.find(r=>r.collection==="register" && r.id==="opening-hours")?.body?.hours);
    const completed=records.filter(r=>r.collection==="bookings" && r.body?.contractId && r.body.status==="Concluído");
    for(const sale of records) {
      const b=sale.body;
      if(sale.collection!=="sales" || !b?.contract || b.status!=="Ativo" || (b.expires && b.expires<day)) continue;
      for(const line of sessionAvailability(sale,completed)){
        if(line.free===0) continue;
        if(b.client) protectedNames.add(b.client);
        protectedNames.add(line.item);
      }
    }
    return protectedNames;
  },[directory,records]);
  const names = directory ? records.filter(r=>r.collection==="names" && r.body?.kind===kind) : [];
  const needle = searchKey(query);
  const number = needle.replace(/\D/g,"");
  const displayed = sortedBy(names.filter(r=>{
    const b=r.body!;
    if(kind==="service" && categoryFilter && b.category!==categoryFilter) return false;
    if(kind==="client" && birthdayOnly && b.birthday?.slice(-5,-3)!==today().slice(5,7)) return false;
    return [b.name,b.email,b.phone,b.category].some(value=>value && searchKey(value).includes(needle)) ||
      (!!number && /^[+\d\s().-]+$/.test(needle) && !!b.phone?.replace(/\D/g,"").includes(number));
  }), r=>r.body?.name ?? "");
  const historicalClient = page==="/clientes" && params.get("cliente") ? records.find(r=>r.collection==="names" && r.id===params.get("cliente") && r.body?.kind==="removedClient") : undefined;
  const serviceSheet = page==="/servicos" ? names.find(r=>r.id===params.get("ficha")) : undefined;
  const openRecipe = (id:string) => setParams(current=>{const next=new URLSearchParams(current);next.set("ficha",id);return next;});
  const closeRecipe = () => setParams(current=>{const next=new URLSearchParams(current);next.delete("ficha");return next;},{replace:true});
  if(!visual || visual.error) return <Preparation message={visual?.error ?? "Preparando seu estabelecimento…"}>
    {visual?.error && <><button onClick={()=>retryVisual(v=>v+1)}>Tentar novamente</button>{profile(null)}</>}
  </Preparation>;
  return (
    <Shell
      showResale={showResale}
      overview={page === "/"}
      name={identity?.body?.displayName || identity?.body?.name || name}
      logo={identity?.body?.logo}
      profile={(toggle) => <>{pending.length > 0 && <p role="status">{pending.length} operação(ões) ficam guardadas neste dispositivo até você voltar à conta e sincronizar.</p>}{profile(toggle)}</>}
      sync={
        <><NotificationCenter key={user+workspace} {...notificationProps}/><SystemStatus pending={pending.length} error={notificationProps.failed} sync={syncState}/></>
      }
      scope={user + ":" + workspace}
      colors={identityTheme(identity?.body)}
      theme={identity?.body?.theme}
    >
      {page !== "/" && (
        <ModuleHeader
          title={
            {
              "/agenda": "Agenda",
              "/clientes": "Clientes",
              "/servicos": "Serviços",
              "/financeiro": "Financeiro",
              "/estoque": "Estoque",
              "/vendas": "Vendas de produtos",
              "/configuracoes": "Configurações",
            }[page] ?? "Página não encontrada"
          }
          actions={editable && directory && !offerTab ? <button type="button" className="overview-primary" onClick={openEntry}><Plus size={17} /> Novo {entryName}</button> : undefined}
          description={
            {
              "/agenda": "Calendário, horários e atendimentos",
              "/clientes": "Cadastros e histórico de atendimento",
              "/servicos": "Catálogo, preços e fichas técnicas",
              "/financeiro": "Caixa, contas e planejamento",
              "/estoque": "Produtos, materiais e movimentações",
              "/vendas": "Pedidos, recebimentos e devoluções",
              "/configuracoes": "Identidade, conta e dados do estabelecimento",
            }[page]
          }
        />
      )}
      {page === "/" && editable && !identity && identityChecked && (
        <CloudIdentity
          name={name}
          workspace={workspace}
          db={db}
          changed={() => refresh((t) => t + 1)}
          onboarding
        />
      )}
      {page === "/" && !identityChecked && !records.some(r=>r.collection!=="identity") && navigator.onLine && <div className="dashboard-placeholder" aria-label="Carregando indicadores"><span/><span/><span/></div>}
      {page === "/" && (identityChecked || records.some(r=>r.collection!=="identity") || !navigator.onLine) && (
        <PremiumDashboard
          name={identity?.body?.displayName || identity?.body?.name || name}
          records={records}
          editable={editable}
          scope={user + ":" + workspace}
        />
      )}
      {page === "/configuracoes" && (
        <div className={"settings-layout" + (selectedSettings ? " settings-internal" : "")}>
          <nav className="settings-nav" aria-label="Seções de configurações">
            {settingsNav.filter(([id]) => editable || !["business", "appearance", "practice"].includes(id)).map(([id, label, description, Icon]) => (
              <Link key={id} to={"?secao=" + id} aria-current={settingsPage === id ? "page" : false} className={settingsPage === id ? "settings-active" : "settings-link"}>
                <span className="brand-mark"><Icon size={18} /></span>
                <span><strong>{label}</strong><small>{description}</small></span>
                <ChevronRight size={16} className="settings-chevron" />
              </Link>
            ))}
          </nav>
          <div className="settings-content">
            <NavLink to="/configuracoes" className="settings-back"><ArrowLeft size={17} /> Todas as configurações</NavLink>
            <div className="settings-section-heading">
              <h2>{settingsNav.find(([id]) => id === settingsPage)?.[1]}</h2>
              <p>{settingsNav.find(([id]) => id === settingsPage)?.[2]}</p>
            </div>
            {editable && <div hidden={!identitySection}>
              <CloudIdentity key={identity?.revision ?? 0} entity={identity} name={name} workspace={workspace} db={db}
                section={identitySection ? settingsPage : "business"} changed={() => refresh((t) => t + 1)} />
            </div>}
            {editable && settingsPage === "business" && <HoursEditor records={records} queued={Boolean(hoursDraft)}
              entity={records.find(r=>r.collection==="register" && r.id==="opening-hours")} db={db} changed={()=>refresh(t=>t+1)}/>}
            {editable && settingsPage === "practice" && identity?.body && (
              <CategorySettings identity={identity} db={db} changed={() => refresh((t) => t + 1)} />
            )}
            {settingsPage === "notifications" && <NotificationCenter key={user+workspace} settings {...notificationProps}/>}
            {settingsPage === "features" && <CloudLoyalty key={records.find(r=>r.id==="loyalty-rules")?.revision} records={records} owner={role==="owner"} send={send}/>}
            {settingsPage === "features" && <Features pending={!!featuresDraft} resale={showResale} entry={features} owner={role==="owner"} send={send}/>}
            {settingsPage === "personal" && (
              <NavLink className="settings-inline-link" to="/?painel=personalizar">Escolher indicadores e atalhos <ArrowRight size={16} /></NavLink>
            )}
            {settingsPage === "account" && (
              <div className="settings-actions">
                <p>Permissão: {{ owner: "Proprietário", editor: "Editor", reader: "Leitura" }[role]}</p>
                {settings}
                {pending.length > 0 && <p>{pending.length} operação(ões) aguardando sincronização neste dispositivo.</p>}
                {profile(null)}
              </div>
            )}
            {settingsPage === "sync" && (
              <div className="settings-actions"><button className="secondary" onClick={()=>window.dispatchEvent(new Event("gl-check-update"))}>Verificar atualização do aplicativo</button>
                <p role="status">{status || "Sincronizando…"} · {pending.length} pendente(s)</p>
                <button type="button" className="secondary" onClick={() => refresh((t) => t + 1)}>Sincronizar agora</button>
                {transfer}
              </div>
            )}
            {settingsPage === "backup" && (backup ?? <p>O backup está disponível para o proprietário do estabelecimento.</p>)}
            {settingsPage === "about" && <HelpCenter pending={pending.length} sync={syncState==="synced"?"Sincronizado":syncState==="busy"?"Sincronizando":"Pendente"}/>}
          </div>
        </div>
      )}
      {page==="/servicos" && <CloudCalculator records={records} apply={editable?async e=>{await db.enqueue(e);refresh(t=>t+1)}:undefined}/>}
      {page==="/servicos" && offerTabs.length>0 && <nav className="segmented" aria-label="Catálogo"><Link to="/servicos">Serviços</Link>{offerTabs.map(t=><Link key={t} aria-current={offerTab===t?"page":undefined} to={"?oferta="+t}>{t==="combo"?"Combos":"Pacotes"}</Link>)}</nav>}
      {offerTab && <CloudOffers key={offerTab} initialClient={params.get("cliente")??""} type={offerTab} records={records} send={editable?send:undefined} enabled={!!features?.body?.[offerTab]}/>}
      {editable && directory && !offerTab && (
        <WorkPanel title={edit ? "Editar " + entryName : "Novo " + entryName} open={entryOpen} close={entryOpen ? closeEntry : () => {}}>
        <form
          className={kind === "client" ? "directory-form client-directory-form" : "directory-form"}
          key={page + (edit?.id ?? "novo") + formVersion}
          onSubmit={save}
        >
          <fieldset>
            <input type="hidden" name="kind" value={kind} />
            {kind === "service" ? (
              <ValuePicker
                key={edit?.id ?? "new-service"}
                label="Nome do serviço"
                name="name"
                required
                custom
                defaultValue={edit?.body?.kind === kind ? edit.body.name : ""}
                options={practiceSuggestions(
                  identity?.body?.segment,
                  "service",
                  records
                    .filter(
                      (r) =>
                        r.collection === "names" && r.body?.kind === "service",
                    )
                    .map((r) => r.body?.name ?? ""),
                ).map((value) => ({ value, label: value }))}
              />
            ) : (
              <label>
                Nome
                <input
                  name="name"
                  required
                  maxLength={100}
                  defaultValue={edit?.body?.kind === kind ? edit.body.name : ""}
                />
              </label>
            )}
            <p role="status">{/^(Informe|Já existe)/.test(status) ? status : ""}</p>
            <div className="directory-fields">
              {kind === "service" ? (
                <div className="field-grid">
                  <label>
                    Categoria
                    <input
                      name="category"
                      list="service-categories"
                      maxLength={120}
                      defaultValue={edit?.body?.category}
                    />
                  </label>
                  <datalist id="service-categories">
                    {categoryOptions(
                      identity?.body?.catalog?.services ?? [],
                    ).map((category) => (
                      <option key={category} value={category} />
                    ))}
                  </datalist>
                  <label>
                    Duração em minutos
                    <input
                      type="number"
                      name="duration"
                      min={1}
                      max={1440}
                      defaultValue={edit?.body?.duration ?? 60}
                    />
                  </label>
                  <label>
                    Preço
                    <input
                      name="price"
                      inputMode="decimal"
                      defaultValue={((edit?.body?.price ?? 0) / 100)
                        .toFixed(2)
                        .replace(".", ",")}
                    />
                  </label>
                  <label>
                    Custo
                    <input
                      name="cost"
                      inputMode="decimal"
                      defaultValue={((edit?.body?.cost ?? 0) / 100)
                        .toFixed(2)
                        .replace(".", ",")}
                    />
                  </label>
                </div>
              ) : (
                <div className="field-grid client-contact-fields">
                  <label>
                    Telefone
                    <input
                      type="tel"
                      name="phone"
                      maxLength={60}
                      defaultValue={edit?.body?.phone}
                    />
                  </label>
                  <label>
                    E-mail
                    <input
                      type="email"
                      name="email"
                      maxLength={120}
                      defaultValue={edit?.body?.email}
                    />
                  </label>
                </div>
              )}
            </div>
            {kind === "client" && (
              <details className="optional-fields client-preferences">
                <summary>Preferências e lembretes</summary>
                <div className="client-preference-fields">
                  <div className="field-grid client-birthday-fields">
                    {(["Day", "Month", "Year"] as const).map((part, index) => (
                      <label key={part}>
                        {["Dia do aniversário", "Mês", "Ano (opcional)"][index]}
                        <input
                          name={"birth" + part}
                          type="number"
                          min={index === 2 ? 1000 : 1}
                          max={[31, 12, 9999][index]}
                          defaultValue={edit?.body?.birthday?.split("-").reverse()[index]}
                        />
                      </label>
                    ))}
                  </div>
                  <label>
                    Preferências de atendimento
                    <textarea name="preferences" maxLength={250} defaultValue={edit?.body?.preferences} />
                  </label>
                  <label>
                    Retorno previsto
                    <input type="date" name="returnDate" defaultValue={edit?.body?.returnDate} />
                  </label>
                  <label className="client-reminder-consent">
                    <input type="checkbox" name="contactAllowed" defaultChecked={edit?.body?.contactAllowed} />
                    Cliente aceita lembretes pelo WhatsApp
                  </label>
                </div>
              </details>
            )}
            <details className="optional-fields"><summary><NotebookPen size={17}/>Observações</summary><label>Observações<textarea name="notes" maxLength={250} defaultValue={edit?.body?.notes} /></label></details>
            {kind==="service" && edit && <button type="button" className="secondary" onClick={()=>openRecipe(edit.id)}><FlaskConical size={16}/>Ficha técnica</button>}
            {waitingForRecipe && <p role="status">Aguardando a sincronização da ficha para salvar as alterações do serviço.</p>}
            <button disabled={waitingForRecipe}>Salvar cadastro</button>
          </fieldset>
        </form>
        </WorkPanel>
      )}
      {serviceSheet && <CloudRecipe key={serviceSheet.id} service={serviceSheet} records={records} close={closeRecipe}
        enqueue={editable ? async cmd=>{
          await send(cmd);
          if(entryOpen && edit?.id===serviceSheet.id) setSavedRecipe({id:serviceSheet.id, revision:serviceSheet.revision});
        } : undefined}/>}
      {historicalClient && <section className="commercial-panel" aria-label="Histórico de cadastro excluído">
        <h2>{historicalClient.body?.name}</h2><p>Cadastro excluído · Histórico de atendimento</p>
        <CustomerProfile row={historicalClient} records={records} studio={identity?.body?.name ?? name} editable={false}/>
        <CloudLoyalty records={records} owner={false} client={historicalClient.id}/>
        {records.filter(r=>r.collection==="sales" && r.body?.contract && r.body.client===historicalClient.id).map(r=><ContractCard key={r.id} row={r} records={records}/>)}
      </section>}
      {directory && !offerTab && <DirectoryFilters client={kind==="client"} query={query} search={setQuery} birthday={birthdayOnly}
        toggleBirthday={()=>setBirthdayOnly(!birthdayOnly)} category={categoryFilter} chooseCategory={setCategoryFilter}
        categories={sortedNames([...new Set(names.flatMap(r=>r.body?.category ? [r.body.category]:[]))])}/>}
      {directory && !offerTab && names.length>0 && !displayed.length && <div className="directory-empty"><p>Nenhum resultado para estes filtros.</p><button type="button" className="secondary" onClick={()=>{setBirthdayOnly(false);setQuery("");setCategoryFilter("");}}>Limpar filtros</button></div>}
      {directory && !offerTab &&
        !records.some(
          (r) => r.collection === "names" && r.body?.kind === kind,
        ) && <section className="directory-empty"><span className="brand-mark">{kind === "client" ? <Users size={19} /> : <BriefcaseBusiness size={19} />}</span><h2>Nenhum {entryName} cadastrado</h2>{editable && <button type="button" className="secondary" onClick={openEntry}>Adicionar {entryName}</button>}</section>}
      {directory && !offerTab && displayed
          .map((r) => {
            const contracts = records.filter(x=>x.collection==="sales" && x.body?.contract && x.body.client===r.id);
            const history = clientBookings.get(r.id) ?? [];
            const active = history.filter((entry) => !["Cancelado", "Remarcado", "Arquivado", "Não compareceu"].includes(entry.body?.status ?? ""));
            const localDateTime = today() + "T" + new Date().toTimeString().slice(0,5);
            const upcoming = active.filter(e=>["Confirmado","Agendado"].includes(e.body?.status ?? "") && (e.body?.start ?? "")>=localDateTime).map(e=>e.body!.start!).sort()[0];
            const last = history.filter(e=>e.body?.status==="Concluído").map(e=>e.body?.start || e.body?.date || "").filter(Boolean).sort().at(-1);
            const showDate = (value:string) => value.slice(0,10).split("-").reverse().join("/")+(value.length>10 ? " · "+value.slice(11,16) : "");
            const balance = active.reduce((sum, entry) => sum + Math.max(0, (entry.body?.amount ?? 0) - (entry.body?.paid ?? 0)), 0);
            return (
            <article id={"cadastro-"+r.id} className="directory-row" key={r.collection + r.id}>
              <span className="avatar" aria-hidden="true">
                {r
                  .body!.name?.trim()
                  .split(/\s+/)
                  .slice(0, 2)
                  .map((s) => s[0])
                  .join("")
                  .toUpperCase()}
              </span>
              <div className="directory-information">
                <strong>{r.body!.name}</strong>
                {kind === "service" ? (
                  <small>
                    {[
                      r.body?.category,
                      r.body?.duration && r.body.duration + " min",
                      r.body?.price !== undefined ? money(r.body.price) : "",
                      r.body?.cost !== undefined ? "Custo " + money(r.body.cost) : "",
                      r.body?.price && r.body.cost !== undefined ? "Margem " + Math.round(100 * (r.body.price - r.body.cost) / r.body.price) + "%" : "",
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </small>
                ) : (
                  <><small>{[r.body?.phone,r.body?.email].filter(Boolean).join(" · ") || "Contato não informado"}</small>
                    <small>{last ? "Último atendimento: "+showDate(last) : "Sem atendimento concluído"}{upcoming && " · Próximo: "+showDate(upcoming)}{balance>0 && " · Em aberto: "+money(balance)}</small></>
                )}
                {kind==="service" && <button type="button" className="secondary service-recipe-link" onClick={()=>openRecipe(r.id)}><FlaskConical size={15}/>Ficha técnica</button>}
              </div>
              {editable && (
                <>
                  <button
                    type="button"
                    className="secondary icon-button"
                    title="Editar cadastro"
                    aria-label={"Editar " + r.body?.name}
                    onClick={() => {
                      setEdit(r);
                      openEntry();
                    }}
                  >
                    <Pencil size={17} />
                  </button>
                  <ConfirmAction
                    title={"Excluir " + r.body?.name}
                    confirmLabel="Excluir cadastro"
                    blockedReason={pendingSessionNames.has(r.id) ? "Há sessões de pacote ou combo por utilizar. Conclua as sessões ou encerre o contrato antes de excluir o cadastro." : undefined}
                    description={kind==="client" ? "A cliente sairá das listas de cadastro e de novos atendimentos. O histórico de atendimentos, pagamentos, pacotes e fidelidade será preservado." : "O serviço sairá do catálogo e dos novos atendimentos. Os registros e custos de atendimentos existentes serão preservados."}
                    action={async () => {
                      await db.enqueue({ ...r, body: null });
                      refresh((t) => t + 1);
                    }}
                  />
                </>
              )}
              {kind==="service" && <details className="directory-history"><summary>Detalhes do serviço</summary><div className="service-detail-line">
                {r.body?.notes && <p>{r.body.notes}</p>}<button type="button" className="secondary" onClick={()=>openRecipe(r.id)}><FlaskConical size={16}/>Abrir ficha técnica</button>
              </div></details>}
              {kind === "client" && (
                <details className="directory-history" open={params.get("cliente")===r.id || undefined}>
                  <summary><History size={17}/>Histórico e contato</summary>
                  <CustomerProfile packages={features?.body?.package} combos={features?.body?.combo} row={r} records={records} studio={identity?.body?.name??name} editable={editable}/>
                  <CloudLoyalty records={records} owner={role==="owner"} send={editable?send:undefined} client={r.id}/>
                  {contracts.length>0 && <details className="profile-section"><summary>Combos e pacotes · {contracts.length}</summary>{contracts.map(x=><ContractCard row={x} records={records} key={x.id} send={editable?send:undefined}/>)}</details>}
                </details>
              )}
            </article>
          ); })}
      {pending
        .filter((p) => p.conflict)
        .map((p) => (
          <article key={p.op}>
            <strong>Conflito · {p.command?.action==="reschedule" ? "Remarcação de atendimento" : p.entity.body?.name ?? "Exclusão"}</strong>
            <p>{p.conflict}</p>
            <p>
              Versão remota:{" "}
              {p.command?.action==="reschedule" ? (records.find(r=>r.collection==="bookings" && r.id===p.command?.target)?.body?.start?.slice(0,16).replace("T"," às ") ?? "Atendimento indisponível") : records.find(
                (r) =>
                  r.collection === p.entity.collection && r.id === p.entity.id,
              )?.body?.name ?? "Cadastro excluído"}
            </p>
            <button
              onClick={() => {
                if (
                  confirm(
                    "Descartar esta alteração local e manter a versão remota?",
                  )
                )
                  void db.queue.delete(p.op);
              }}
            >
              Manter versão remota
            </button>
          </article>
        ))}
      {["/financeiro", "/estoque", "/vendas", "/agenda"].includes(
        page,
      ) && !offerTab && (page !== "/vendas" || showResale) && (
        <CloudFinance
          key={page}
          page={page}
          segment={identity?.body?.segment}
          catalog={identity?.body?.catalog}
          records={records}
          db={db}
          editable={editable}
          changed={() => refresh((t) => t + 1)}
        />
      )}
      {page === "/vendas" && !showResale && <section className="module-panel"><h2>Revenda de produtos desativada</h2><p>Os recebimentos e o histórico continuam disponíveis no financeiro.</p><ActionLink to="/financeiro">Consultar financeiro</ActionLink>{role === "owner" && <ActionLink to="/configuracoes?secao=features">Configurar revenda</ActionLink>}</section>}
      {page === "/financeiro" && params.get("visao") === "planejamento" && (
        <CloudRegister db={db} records={records} editable={editable} changed={() => refresh((t) => t + 1)} />
      )}
    </Shell>
  );
}
