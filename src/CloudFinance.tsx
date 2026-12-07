import CompletedBooking from "./CompletedBooking";
import CashCorrection, { PaymentDate, PaymentFields } from "./CashCorrection";
import { businessToday, initialHours, outsideHours, hoursLabel } from "./opening-hours";
import { ReceiptText } from "lucide-react";
import { Pencil, CalendarX2, CalendarCheck2, CheckCheck, Wallet, Package, Search, SlidersHorizontal, History, Archive, Boxes, PackageX, TriangleAlert, Coins } from "lucide-react";
import { categoryOptions, type CategoryCatalog } from "./CategorySettings";
import { expenseCategories } from "./suggestions";
import { CalendarClock, ChevronRight, X } from "lucide-react";
import { ConfirmAction } from "./components/ConfirmAction";
import { practiceSuggestions } from "./aesthetics";
import { ValuePicker } from "./components/ValuePicker";
import { units } from "./suggestions";
import { useCompactAgenda } from "./components/MobileAgenda";
import {sessionAvailability} from "./CloudOffers";
import CloudCalendar from "./CloudCalendar";
import CloudProfessionals, { ProfessionalOptions } from "./CloudProfessionals";
import CloudRecipe from "./CloudRecipe";
import CloudCart from "./CloudCart";
import CloudReport from "./CloudReport";
import CloudProjection from "./CloudProjection";
import WorkPanel from "./components/WorkPanel";
import { Link, NavLink, useSearchParams } from "react-router-dom";
import { Plus } from "lucide-react";
import { convert } from "./units";
import { useEffect, useRef, useState, type FormEvent } from "react";
import type { CloudCache, Entity, Command } from "./cloud-sync";
import { money, cents, quantity, today } from "./domain";
export default function CloudFinance({
  db,
  records,
  page,
  segment,
  catalog,
  editable,
  changed,
}: {
  db: CloudCache;
  records: Entity[];
  page: string;
  segment?: string;
  catalog?: CategoryCatalog;
  editable: boolean;
  changed: () => void;
}) {
  const allowed =
    page === "/agenda"
      ? ["booking"]
      : page === "/estoque"
        ? ["item", "buy"]
        : page === "/vendas"
          ? ["sell"]
          : ["expense", "aporte", "retirada", "prolabore"];
  const [params, setParams] = useSearchParams();
  const financeView = params.get("visao") ?? "resumo";
  const [financeRange, setFinanceRange] = useState(() => {
    const now = today();
    return { from: now.slice(0, 7) + "-01", to: now };
  });
  const mobileAgenda = useCompactAgenda() && page === "/agenda";
  const [showHistory, setShowHistory] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [cartOpen, setCartOpen] = useState(false);
  const [recordId, setRecordId] = useState<string|undefined>(params.get("registro")??"");
  useEffect(()=>{if(params.get("registro"))setRecordId(params.get("registro")!)},[params]);
  const [action, choose] = useState(allowed[0]),
    [message, notify] = useState(""),
    [busy, lock] = useState(false);
  const [formVersion, resetForm] = useState(0);
  const [appointment, setAppointment] = useState<string|undefined>(params.get("atendimento")??"");
  const [dropStart, setDropStart] = useState<string>();
  const [newProfessional, setNewProfessional] = useState("");
  const [newService, setNewService] = useState("");
  const [bookingClient,setBookingClient]=useState(params.get("cliente")??"");
  const [contractId,setContractId]=useState(params.get("contrato")??"");
  const calendarDay = params.has("novo") ? today() + "T09:00" : "";
  const [newStart, setStart] = useState(calendarDay);
  const contracts=records.filter(r=>r.collection==="sales" && r.body?.contract && r.body.client===bookingClient && r.body.status==="Ativo" && (!r.body.expires || r.body.expires>=(newStart.slice(0,10)||today())));
  const contract=contracts.find(r=>r.id===contractId);
  const sessions=contract?sessionAvailability(contract,records):[];
  const selectedDuration = contract?.body?.contract?.together ? contract.body.contract.duration : records.find(r => r.collection === "names" && r.id === newService)?.body?.duration ?? 60;
  const dialog = useRef<HTMLDialogElement>(null);
  const requestNew = params.has("novo");
  useEffect(() => {
    if (!editable || !requestNew) return;
    if (page === "/vendas") setCartOpen(true);
    else setFormOpen(true);
  }, [editable, page, requestNew]);
  function closeOperation() {
    setFormOpen(false);
    setCartOpen(false);
    if (params.has("novo")) setParams((current) => {
      const next = new URLSearchParams(current);
      next.delete("novo");
      next.delete("cliente");
      next.delete("contrato");
      return next;
    }, { replace: true });
  }
  useEffect(()=>{if(params.get("atendimento"))setAppointment(params.get("atendimento")!)},[params]);
  const [accountFilter, setAccountFilter] = useState("all");
  const [category, setCategory] = useState("");
  const [filter, setFilter] = useState("");
  useEffect(()=>{const id=params.get("produto");if(id)document.getElementById("produto-"+id)?.scrollIntoView({block:"center"})},[params,records]);
  const matches = (name?: string) =>
    (name ?? "")
      .toLocaleLowerCase("pt-BR")
      .includes(filter.trim().toLocaleLowerCase("pt-BR"));
  const items = records.filter(
    (r) => r.collection === "items" && r.body && r.body.state !== "archived",
  );
  const [stockState, setStockState] = useState("");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const stockStatus = (item: Entity) => {
    const quantity = item.body?.quantity ?? 0;
    if (!quantity) return "Sem estoque";
    return quantity < (item.body?.minimum ?? 0) ? "Estoque baixo" : "Disponível";
  };
  const visibleItems = items.filter(item => matches(item.body?.name) &&
    (!category || category === item.body?.category) && (!stockState || stockStatus(item) === stockState));
  const stockMoves = records.filter(r => r.collection === "moves" && r.body);
  const stockFilters = <>
    <label>Categoria<select value={category} onChange={e => setCategory(e.target.value)}><option value="">Todas as categorias</option>
      {categoryOptions(items.map(r => r.body?.category)).map(value => <option key={value}>{value}</option>)}
    </select></label>
    <label>Situação<select value={stockState} onChange={e => setStockState(e.target.value)}><option value="">Todas as situações</option>
      {["Disponível", "Estoque baixo", "Sem estoque"].map(value => <option key={value}>{value}</option>)}
    </select></label>
  </>;
  const charges = records.filter(
    (r) => ["bookings", "bills", "sales"].includes(r.collection) && r.body,
  );
  const chargeIndex = new Map(charges.map(r => [r.collection + ":" + r.id, r]));
  const activeRecord = recordId ? chargeIndex.get(recordId) : undefined;
  const professionals = records.filter((r) => r.collection === "register" && r.body?.kind === "professional");
  const movements = records.filter((r) => r.collection === "entries" && r.body);
  const periodMovements = movements.filter(({ body }) => {
    const date = body?.date?.slice(0, 10);
    return Boolean(date && financeRange.from && financeRange.to && date >= financeRange.from && date <= financeRange.to);
  });
  const cash = movements.reduce(
    (v, r) =>
      v +
      (["bills", "retirada", "prolabore"].includes(String(r.body!.source))
        ? -1
        : 1) *
        Number(r.body!.amount),
    0,
  );
  const hours = records.find(r=>r.collection==="register" && r.id==="opening-hours")?.body?.hours;
  const day = businessToday(hours ?? initialHours());
  const [cashFilters, setCashFilters] = useState<Record<string,string>>({});
  const filterCash = (key:string, value:string) => setCashFilters(previous=>({...previous,[key]:value}));
  function cashField(entry:Entity, key:string) {
    const b=entry.body!, source=b.source??"", linked=chargeIndex.get(source+":"+b.origin)?.body;
    if(key==="category")return b.category||linked?.category||"";
    if(key==="client")return linked?.clientName||records.find(r=>r.collection==="names"&&r.id===linked?.client)?.body?.name||"";
    if(key==="method")return b.method||"";
    if(key==="type")return (b.amount??0)*(["bills","retirada","prolabore"].includes(source)?-1:1)<0?"Saída":"Entrada";
    if (linked?.kind==="bookingCredit") return "Crédito da cliente";
    return ({bookings:"Atendimento",sales:"Venda ou contrato",bills:"Conta a pagar",aporte:"Aporte",retirada:"Retirada",prolabore:"Pró-labore"} as Record<string,string>)[source]||source;
  }
  function correction(entry:Entity, origin?:Entity) {
    return editable && <CashCorrection row={entry} origin={origin} linked={entry.collection==="bills"?movements.filter(m=>m.body?.source==="bills"&&m.body.origin===entry.id):undefined} day={day} send={enqueue}/>;
  }
  async function enqueue(cmd: Command) {
    if ((cmd.action==="booking" || cmd.action==="reschedule") && typeof cmd.start==="string") {
      const start=cmd.start, duration=Number(cmd.duration);
      const begin=Date.parse(start+"Z"), gap=hours?.gap ?? 0;
      const conflict=records.some(r=>r.collection==="bookings" && r.id!==cmd.target && r.body?.start &&
        ["Agendado","Confirmado","Em atendimento"].includes(r.body.status ?? "") &&
        (r.body.professional || "")===(cmd.professional || "") &&
        begin < Date.parse(r.body.start+"Z")+((r.body.duration ?? 60)+gap)*60000 &&
        begin+(duration+gap)*60000 > Date.parse(r.body.start+"Z"));
      if(conflict) throw Error("Horário ocupado ou intervalo entre atendimentos insuficiente.");
      if(hours && outsideHours(hours,start,duration)) {
        if(!window.confirm("O atendimento fica fora do expediente ("+hoursLabel(hours,start.slice(0,10))+"). Autorizar este horário excepcional?")) throw Error("Escolha outro horário para continuar.");
        cmd.outsideConfirmed="yes";
      }
    }
    await db.enqueueCommand(cmd);
    changed();
    notify(
      "Operação na fila. Os saldos refletem o último estado confirmado pelo servidor.",
    );
  }
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    lock(true);
    const form = event.currentTarget,
      f = new FormData(form),
      field = (k: string) => String(f.get(k) ?? "");
    try {
      const trade = action === "buy" || action === "sell";
      const cmd: Command = {
        action,
        target: trade ? field("item") : crypto.randomUUID(),
        date: action === "booking" ? field("start").slice(0,10) : field("date") || day,
      };
      if (field("paymentDate")) cmd.paymentDate=field("paymentDate");
      if(action==="booking") { cmd.initialPaid=field("initialPaid")?cents(field("initialPaid")):0; if(f.has("completed")) cmd.completed="yes"; }
      if (trade && !cmd.target) throw Error("Selecione um produto.");
      if (!trade && !field("name").trim() && !(action==="booking" && newService)) throw Error("Informe a descrição.");
      if (trade) {
        cmd.quantity = convert(
          quantity(field("quantity")),
          field("unit"),
          items.find((r) => r.id === cmd.target)?.body?.unit ?? "un",
        );
        cmd.paid = cents(field("paid"));
      } else cmd.name = field("name") || (action==="booking" ? contract?.body?.name ?? records.find(r=>r.id===newService)?.body?.name ?? "" : "");
      if (field("due")) cmd.due = field("due");
      if (action === "item") {
        cmd.unit = field("unit");
        cmd.use = field("use");
        cmd.brand = field("brand");
        cmd.minimum = field("minimum") ? quantity(field("minimum")) : 0;
      }
      if (action === "item" || action === "expense")
        cmd.category = field("category");
      if (action === "booking") {
        if (contractId && !contract) throw Error("O contrato não está disponível. Confira a cliente e a validade.");
        if (contract) cmd.contractId=contract.id;
        cmd.client = field("client");
        cmd.service = field("service");
        if (!cmd.client || !cmd.service)
          throw Error("Selecione cliente e serviço.");
        cmd.start = field("start");
        cmd.duration = Number(field("duration"));
        cmd.professional = field("professional");
      }
      if (action !== "sell") cmd.amount = action==="booking" && contract ? 0 : cents(field("amount"));
      await enqueue(cmd);
      form.reset();
      resetForm((v) => v + 1);
      setStart("");
      setNewProfessional("");setBookingClient("");setNewService("");setContractId("");
      closeOperation();
    } catch (err) {
      notify(String(err));
    } finally {
      lock(false);
    }
  }
  const selected = charges.find(
    (r) => r.id === appointment && r.collection === "bookings",
  );
  const selectedId=selected?.id;
  useEffect(() => {
    const sheet=dialog.current;
    if(!sheet)return;
    if(selectedId && !sheet.open){sheet.showModal();sheet.scrollTop=0;}
    if(!selectedId && sheet.open)sheet.close();
  }, [selectedId]);
  function renderCharge(r: Entity) {
    const paymentHistory = r.collection === "bookings" ? movements.filter(
      ({ body }) => body?.source === "bookings" && body.origin === r.id,
    ).sort((a, b) => (a.body?.date ?? "").localeCompare(b.body?.date ?? "") ||
      a.revision - b.revision) : [];
    const booking = r.collection === "bookings";
    const activeBooking = booking && ["Agendado", "Confirmado", "Em atendimento"].includes(r.body?.status ?? "");
    const cancelled = r.body?.status === "Cancelado";
    const paid = r.body?.paid ?? 0;
    const deletable = booking && ["Agendado", "Confirmado", "Cancelado"].includes(r.body?.status ?? "") && !paid && !paymentHistory.length && r.body?.materialCost === undefined && !records.some((x) => x.collection === "moves" && x.body?.origin === r.id);
    const changeStatus = (status: string) => enqueue({ action: "status", collection: "bookings", target: r.id, expected: r.revision, status });
    return (
      <article
        className="finance-record"
        id={r.collection + r.id}
        tabIndex={-1}
        key={r.collection + r.id}
      >
        <strong>{r.body!.name}{r.collection === "sales" && r.body?.kind !== "bookingCredit" && (r.body?.status === "Cancelado" || r.body?.cancelled) && " · Cancelada"}</strong>
        {r.body?.kind === "bookingCredit" && <p>Crédito disponível para devolução · {money(paid)}</p>}
        {r.collection === "bookings" && (
          <div className="badge-line">
            <span>{r.body?.status}</span>
            <span>
              {cancelled ? (paid ? "Crédito registrado" : "Sem saldo") : paid >= (r.body?.amount ?? 0)
                ? "Quitado"
                : r.body?.paid
                  ? "Pago em parte"
                  : "Sem recebimento"}
            </span>
          </div>
        )}
        {r.collection === "bookings" && (
          <dl className="module-facts">
            {r.body?.professional && (
              <div>
                <dt>Profissional</dt>
                <dd>{professionals.find((p) => p.id === r.body?.professional)?.body?.name ?? "Cadastro indisponível"}</dd>
              </div>
            )}
            <div>
              <dt>Cliente</dt>
              <dd>
                {records.find(
                  (x) => x.collection === "names" && x.id === r.body?.client,
                )?.body?.name ?? "—"}
              </dd>
            </div>
            <div>
              <dt>Serviço</dt>
              <dd>
                {records.find(
                  (x) => x.collection === "names" && x.id === r.body?.service,
                )?.body?.name ?? "—"}
              </dd>
            </div>
            {r.body?.start && (
              <div>
                <dt>{new Date(r.body.start).toLocaleDateString("pt-BR")} · Horário</dt>
                <dd>
                  {r.body.start.slice(11, 16)}–
                  {new Date(
                    new Date(r.body.start).getTime() +
                      (r.body.duration ?? 60) * 60000,
                  ).toLocaleTimeString("pt-BR", {
                    hour: "2-digit",
                    minute: "2-digit",
                  })}{" "}
                  · {r.body.duration ?? 60} min
                </dd>
              </div>
            )}
            <div><dt>Observações</dt><dd>{r.body?.notes || "Sem observações"}</dd></div>
            <div>{r.body?.contractId&&<><dt>Contrato</dt><dd>{records.find(x=>x.collection==="sales"&&x.id===r.body?.contractId)?.body?.name}</dd></>}</div>
            <div><dt>Valor</dt><dd>{money(r.body?.amount ?? 0)}</dd></div>
            <div><dt>Sinal e pagamentos recebidos</dt><dd>{money(paid)}</dd></div>
            <div><dt>{cancelled ? "Crédito disponível" : "Saldo restante"}</dt><dd>{money(cancelled ? paid : (r.body?.amount ?? 0) - paid)}</dd></div>
          </dl>
        )}
        {booking && r.body?.status==="Concluído" && <CompletedBooking row={r} records={records} send={editable?enqueue:undefined}/>}
        {booking && editable && <div className="booking-actions">
          {activeBooking && <ConfirmAction icon={CalendarX2} title="Desmarcar atendimento" triggerLabel="Desmarcar atendimento" confirmLabel={mobileAgenda ? "Cancelar atendimento" : "Confirmar desmarcação"}
            description={`O horário será liberado e o atendimento ficará no histórico como cancelado. ${paid ? `O valor recebido de ${money(paid)} ficará como crédito. Para devolver, registre o estorno no atendimento.` : "A previsão de recebimento será retirada."}`}
            action={() => changeStatus("Cancelado")} />}
          {activeBooking && r.body?.status === "Agendado" && <button className="secondary" onClick={() => changeStatus("Confirmado").catch(err => notify(String(err)))}><CalendarCheck2 size={17}/>Confirmar</button>}
          {r.body?.contractId && r.body.status==="Concluído" && <details><summary>Corrigir baixa da sessão</summary><form onSubmit={async e=>{e.preventDefault();const f=new FormData(e.currentTarget);try{await enqueue({action:"status",collection:"bookings",target:r.id,expected:r.revision,status:"Cancelado",reason:String(f.get("reason"))})}catch(err){notify(String(err))}}}><p>A sessão voltará ao contrato. Materiais já utilizados continuam no histórico físico.</p><label>Motivo<input name="reason" required maxLength={250}/></label><button>Confirmar correção</button></form></details>}
          {activeBooking && <button className="secondary" onClick={() => changeStatus("Concluído").catch(err => notify(String(err)))}><CheckCheck size={17}/>Concluir atendimento</button>}

        </div>}
        {activeBooking && editable && <details><summary><Pencil size={17}/>Editar atendimento</summary>
          <form key={r.revision} onSubmit={async e => {
            e.preventDefault();
            const fields = new FormData(e.currentTarget);
            try { await enqueue({action: "bookingEdit", target: r.id, expected: r.revision, name: String(fields.get("name")).trim(), notes: String(fields.get("notes")).trim()}); }
            catch (error) { notify(String(error)); }
          }}>
            <label>Descrição<input name="name" required maxLength={120} defaultValue={r.body?.name} /></label>
            <label>Observações<textarea name="notes" maxLength={250} defaultValue={r.body?.notes} /></label>
            <button>Salvar alterações</button>
          </form>
        </details>}
        {r.collection === "bookings" && (
          <details>
            <summary><ReceiptText size={17}/>Histórico de recebimentos</summary>
            {paymentHistory.length ? (
              <ul>
                {paymentHistory.map((entry) => { const {id,body}=entry; return (
                  <li key={id}>
                    {body?.date?.slice(0, 10).split("-").reverse().join("/")} ·{" "}
                    {(body?.amount ?? 0) < 0 ? "Estorno" : "Recebimento"} · {money(body?.amount ?? 0)}
                    {correction(entry,r)}
                  </li>
                );})}
              </ul>
            ) : <p>Nenhuma movimentação registrada.</p>}
          </details>
        )}
        {r.collection === "sales" && r.body?.kind !== "bookingCredit" && (
          <dl className="module-facts">
            <div>
              <dt>Custo histórico após devoluções</dt>
              <dd>
                {money(
                  (r.body?.cost ?? 0) +
                    (r.body?.adjustments ?? []).reduce((n, a) => n + a.cost, 0),
                )}
              </dd>
            </div>
            <div>
              <dt>Lucro bruto</dt>
              <dd>
                {money(
                  (r.body?.amount ?? 0) -
                    (r.body?.cost ?? 0) -
                    (r.body?.adjustments ?? []).reduce((n, a) => n + a.cost, 0),
                )}
              </dd>
            </div>
          </dl>
        )}
        {!booking && r.body?.kind !== "bookingCredit" && <p>
          {r.body?.start &&
            new Date(r.body.start).toLocaleString("pt-BR", {
              dateStyle: "short",
              timeStyle: "short",
            })}{" "}
          · Total {money(Number(r.body!.amount))} · Pago{" "}
          {money(Number(r.body!.paid))} · {cancelled ? "Crédito" : "Saldo"}{" "}
          {money(cancelled ? paid : Number(r.body!.amount) - paid)}{" "}
          {r.body!.due &&
            Number(r.body!.paid) < Number(r.body!.amount) &&
            !["Cancelado", "Arquivado"].includes(r.body!.status ?? "") && (
              <strong>
                {r.body!.due < today()
                  ? "Vencido"
                  : r.body!.due === today()
                    ? "Vence hoje"
                    : "A vencer"}{" "}
                · {r.body!.due}
              </strong>
            )}
        </p>}
        {r.collection === "bills" && r.body?.status === "Cancelado" && (
          <span className="badge-line">
            <span>Cancelada</span>
          </span>
        )}
        {editable && r.collection === "bills" && r.body?.item && r.body.status !== "Cancelado" && <details>
          <summary>Devolver itens da compra</summary>
          <p>Informe a quantidade devolvida ou lançada por engano. A baixa preserva os custos das vendas anteriores. Registre o estorno separadamente quando o fornecedor devolver o dinheiro.</p>
          <form onSubmit={async e => {
            e.preventDefault();
            const form=e.currentTarget, data=new FormData(form);
            try {
              await enqueue({action:"purchaseReturn",target:r.id,expected:r.revision,quantity:quantity(String(data.get("quantity"))),reason:String(data.get("reason")),date:String(data.get("date"))});
              form.reset();
            } catch(err) { notify(String(err)); }
          }}>
            <label>Data da devolução física<input type="date" name="date" defaultValue={day} max={day} required/></label>
            <label>Quantidade a devolver<input name="quantity" inputMode="decimal" required /></label>
            <label>Motivo<input name="reason" maxLength={250} required /></label>
            <button>Confirmar devolução ao fornecedor</button>
          </form></details>}
        {r.collection==="bills" && !r.body?.item && !r.body?.stockPurchase && correction(r)}
        {editable &&
          r.collection === "bills" &&
          !r.body?.paid &&
          !r.body?.item &&
          !r.body?.stockPurchase &&
          r.body?.status !== "Cancelado" && (
            <ConfirmAction
              title="Cancelar despesa"
              confirmLabel="Cancelar despesa"
              description="A despesa sairá das contas em aberto. O registro continuará no histórico."
              action={() =>
                enqueue({
                  action: "expenseCancel",
                  target: r.id,
                  expected: r.revision,
                })
              }
            />
          )}
        {editable &&
          r.body?.status !== "Arquivado" &&
          (r.body?.status !== "Cancelado" || r.collection === "bookings" || (r.collection === "sales" && paid>0) || (r.collection === "bills" && r.body.item && paid > 0)) && (
            <>
              {!r.body?.contractId && (!cancelled || paid > 0) && <details open={!booking}><summary><Wallet size={17}/>{cancelled ? "Registrar estorno" : "Registrar pagamento"}</summary><form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const form = e.currentTarget,
                    f = new FormData(form);
                  try {
                    await enqueue({
                      action: "payment",
                      target: r.id,
                      collection: r.collection,
                      amount:
                        cents(String(f.get("amount"))) *
                        (f.get("mode") === "refund" ? -1 : 1),
                      expected: r.revision,
                      date: String(f.get("paymentDate")), method:String(f.get("method")??""),
                    });
                    form.reset();
                  } catch (err) {
                    notify(String(err));
                  }
                }}
              >
                <label>
                  Valor
                  <input name="amount" inputMode="decimal" required />
                </label>
                <PaymentFields day={day} appointment={r.body?.start?.slice(0,10)} refundOnly={cancelled || !!r.body?.cancelled}/>
                <button>Salvar movimentação</button>
              </form></details>}
              {r.collection === "sales" && !r.body?.contract && !r.body?.cancelled && (
                <details><summary>Cancelar venda completa</summary>
                  <form onSubmit={async event=>{
                    event.preventDefault();
                    const fields=new FormData(event.currentTarget);
                    try { await enqueue({action:"saleCredit",target:r.id,expected:r.revision,date:String(fields.get("date"))}); }
                    catch(err){notify(String(err));}
                  }}>
                    <p>Os itens restantes voltarão ao estoque. O valor recebido ficará como crédito até o registro do estorno.</p>
                    <label>Data da devolução física<input type="date" name="date" required max={day} defaultValue={day}/></label>
                    <button>Confirmar cancelamento</button>
                  </form>
                </details>
              )}
              {r.collection === "sales" && r.body?.kind !== "bookingCredit" && !r.body?.contract && (
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const form = e.currentTarget,
                      fields = new FormData(form);
                    try {
                      await enqueue({
                        action: "return",
                        target: r.id,
                        item: String(fields.get("item")),
                        quantity: quantity(String(fields.get("quantity"))),
                        allowance: cents(String(fields.get("allowance"))),
                        expected: r.revision,
                        date: String(fields.get("date")),
                      });
                      form.reset();
                    } catch (err) {
                      notify(String(err));
                    }
                  }}
                >
                  <label>
                    Data da devolução física<input type="date" name="date" max={day} defaultValue={day} required/>
                  </label><label>
                    Item devolvido
                    <select required name="item">
                      {(
                        r.body!.lines ??
                        (r.body!.item
                          ? [
                              {
                                item: r.body!.item,
                                name: r.body!.name,
                                quantity: r.body!.quantity ?? 0,
                                returned: 0,
                              },
                            ]
                          : [])
                      )
                        .filter((l) => l.quantity > (l.returned ?? 0))
                        .map((l) => (
                          <option key={l.item} value={l.item}>
                            {l.name}
                          </option>
                        ))}
                    </select>
                  </label>
                  <label>
                    Quantidade devolvida
                    <input required name="quantity" />
                  </label>
                  <label>
                    Abatimento em reais
                    <input required name="allowance" defaultValue="0" />
                  </label>
                  <button>Registrar devolução física</button>
                </form>
              )}
              {r.collection === "bookings" &&
                r.body?.status === "Concluído" &&
                r.body.materialCost === undefined && (
                  <button
                    onClick={async () => {
                      try {
                        const svc = records.find(
                          (x) =>
                            x.collection === "names" &&
                            x.id === r.body?.service,
                        );
                        if (!svc?.body?.pricing?.recipe.length)
                          throw Error(
                            "Configure primeiro a ficha de materiais do serviço.",
                          );
                        if (
                          confirm(
                            "Baixar os materiais da ficha deste atendimento?",
                          )
                        )
                          await enqueue({
                            action: "consume",
                            target: r.id,
                            expected: r.revision,
                            serviceRevision: svc.revision,
                            date: today(),
                          });
                      } catch (err) {
                        notify(String(err));
                      }
                    }}
                  >
                    Consumir materiais da ficha
                  </button>
                )}
              {r.collection === "bookings" &&
                ["Agendado", "Confirmado"].includes(r.body?.status ?? "") && (
                  <details key={dropStart ?? r.revision} open={dropStart ? true : undefined}>
                    <summary><CalendarClock size={17}/>Remarcar atendimento</summary>
                    <form
                      onSubmit={async (e) => {
                        e.preventDefault();
                        const data = new FormData(e.currentTarget);
                        try {
                          await enqueue({
                            action: "reschedule",
                            target: r.id,
                            expected: r.revision,
                            start: String(data.get("start")),
                            duration: Number(data.get("duration")),
                            professional: String(data.get("professional") ?? ""),
                          });
                          setDropStart(undefined);
                        } catch (error) {
                          notify(String(error));
                        }
                      }}
                    >
                      <label>
                        Novo horário
                        <input
                          name="start"
                          type="datetime-local"
                          required
                          defaultValue={dropStart ?? r.body?.start?.slice(0, 16)}
                        />
                      </label>
                      <label>
                        Duração em minutos
                        <input
                          name="duration"
                          type="number"
                          required
                          min={1}
                          max={1440}
                          defaultValue={r.body?.duration ?? 60}
                        />
                      </label>
                      {professionals.length > 0 && (
                        <label>
                          Profissional
                          <select aria-label="Profissional" name="professional" defaultValue={r.body?.professional ?? ""}>
                            <ProfessionalOptions records={professionals} current={r.body?.professional} />
                          </select>
                        </label>
                      )}
                      <button>Salvar novo horário</button>
                    </form>
                  </details>
                )}
              {r.collection === "bookings" && r.body?.status!=="Concluído" && (!cancelled || !paid) && (
                <details><summary><Pencil size={17}/>Valor e arquivamento</summary><form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    try {
                      await enqueue({
                        action: "amend",
                        target: r.id,
                        collection: "bookings",
                        expected: r.revision,
                        amount: cents(
                          String(
                            new FormData(e.currentTarget).get("newAmount"),
                          ),
                        ),
                      });
                    } catch (err) {
                      notify(String(err));
                    }
                  }}
                >
                  {!cancelled && <label>
                    Novo valor do atendimento
                    <input name="newAmount" required />
                  </label>}
                  {!cancelled && <button>Corrigir valor</button>}
                  {!paid && <ConfirmAction
                    icon={Archive}
                    title="Arquivar atendimento"
                    triggerLabel="Arquivar"
                    description="O atendimento sairá da agenda e permanecerá no histórico. Quite ou estorne saldos conforme as regras do atendimento."
                    action={() =>
                      enqueue({
                        action: "archive",
                        target: r.id,
                        collection: "bookings",
                        expected: r.revision,
                      })
                    }
                  />}
                </form></details>
              )}

            </>
          )}
        {editable && <div className="booking-maintenance">{deletable && <ConfirmAction title="Excluir registro incorreto" triggerLabel="Excluir registro incorreto" confirmLabel="Excluir registro" description="O registro será removido da agenda e dos dispositivos sincronizados. A exclusão fica registrada na auditoria." action={async () => { await enqueue({action: "bookingDelete", target: r.id, expected: r.revision}); dialog.current?.close(); setRecordId(undefined); }} />}</div>}
      </article>
    );
  }
  return (
    <>
        {editable && page !== "/servicos" && (
          <div className="operation-toolbar">
            <button type="button" className="overview-primary" onClick={() => {
              if (page === "/vendas") setCartOpen(true);
              else {
                choose(allowed[0]);
                if (page === "/agenda" && !newStart) setStart(today() + "T09:00");
                setFormOpen(true);
              }
            }}><Plus size={17} /> {page === "/agenda" ? "Novo atendimento" : page === "/estoque" ? "Novo produto" : page === "/vendas" ? "Nova venda" : "Nova despesa"}</button>
            {page === "/estoque" && <button type="button" className="secondary" onClick={() => { choose("buy"); setFormOpen(true); }}>Registrar compra</button>}
            {page === "/vendas" && <button type="button" className="secondary" onClick={() => { choose("sell"); setFormOpen(true); }}>Venda rápida</button>}
            {page === "/financeiro" && <><NavLink className="secondary" to="?visao=receber">Registrar recebimento</NavLink><button type="button" className="secondary" onClick={() => { choose("aporte"); setFormOpen(true); }}>Outros lançamentos</button></>}
          </div>
        )}
      {page === "/financeiro" && (
        <>
          <nav className="view-tabs" aria-label="Visões do financeiro">
            {[["resumo","Resumo"],["receber","A receber"],["pagar","A pagar"],["contas","Lançamentos"],["planejamento","Planejamento"],["relatorios","Relatórios"]].map(([id,label]) => (
              <Link key={id} to={"?visao=" + id} className={financeView === id ? "view-active" : "view-link"} aria-current={financeView === id ? "page" : false}>{label}</Link>
            ))}
          </nav>
          {financeView === "resumo" && <div className="module-metrics finance-metrics">
            {[
              ["Saldo disponível", cash],
              ["Recebimentos no período", periodMovements.filter(r => ["sales", "bookings"].includes(r.body?.source ?? "")).reduce((s,r) => s+(r.body?.amount ?? 0),0)],
              ["Despesas pagas no período", periodMovements.filter(r => r.body?.source === "bills").reduce((s,r)=>s+(r.body?.amount ?? 0),0)],
              ["A receber", charges.filter(r => r.collection !== "bills" && !["Cancelado","Arquivado","Não compareceu"].includes(r.body?.status ?? "")).reduce((s,r)=>s+Math.max(0,(r.body?.amount ?? 0)-(r.body?.paid ?? 0)),0)],
              ["A pagar", charges.filter(r => r.collection === "bills" && r.body?.status !== "Cancelado").reduce((s,r)=>s+Math.max(0,(r.body?.amount ?? 0)-(r.body?.paid ?? 0)),0)],
            ].map(([label,value]) => <div key={label}><span>{label}</span><strong>{money(Number(value))}</strong></div>)}
          </div>}
          {["resumo", "relatorios"].includes(financeView) && <CloudReport records={records} cash={cash} range={financeRange} onRange={setFinanceRange} />}
          {financeView === "planejamento" && <CloudProjection records={records} cash={cash} />}
        </>
      )}
      <section className={page === "/estoque" ? "module-workspace stock-workspace" : "module-workspace"}>
        {page === "/estoque" && (
          <>
            <div className="stock-metrics">
              {([
                ["Valor do estoque", money(items.reduce((sum, r) => sum + (r.body?.value ?? 0), 0)), Coins],
                ["Produtos cadastrados", items.length, Boxes],
                ["Estoque baixo", items.filter(r => stockStatus(r) === "Estoque baixo").length, TriangleAlert],
                ["Sem estoque", items.filter(r => !r.body?.quantity).length, PackageX],
              ] as const).map(([label, value, Icon]) => <div key={label}><Icon size={19}/><span>{label}</span><strong>{value}</strong></div>)}
            </div>
            <div className="stock-filters">
              <label className="stock-search"><Search size={17}/><input aria-label="Pesquisar registros" type="search" placeholder="Pesquisar produtos" value={filter} onChange={e => setFilter(e.target.value)}/></label>
              <div className="stock-desktop-filters">{stockFilters}</div>
              <button className="secondary stock-mobile-filter" onClick={() => setFiltersOpen(true)}><SlidersHorizontal size={16}/>Filtros{category || stockState ? " •" : ""}</button>
            </div>
            <WorkPanel title="Filtrar produtos" open={filtersOpen} close={() => setFiltersOpen(false)}>
              {stockFilters}<button onClick={() => setFiltersOpen(false)}>Ver produtos</button>
            </WorkPanel>
          </>
        )}
        <datalist id="inventory-units">
          {units.map((unit) => (
            <option key={unit} value={unit} />
          ))}
        </datalist>
        {(page === "/vendas" || (page === "/financeiro" && ["contas","receber","pagar"].includes(financeView))) && (
          <label>
            Pesquisar registros
            <input
              type="search"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
            />
          </label>
        )}

        {page === "/agenda" && (
          <CloudCalendar
            compact={mobileAgenda}
            records={records}
            onAppointment={setAppointment}
            moveAppointment={editable ? (id, proposed) => {
              setDropStart(proposed);
              setAppointment(id);
            } : undefined}
            create={
              editable
                ? (date, time = "09:00", professional = "", service = "") => {
                    choose("booking");
                    setStart(date + "T" + time);
                    setNewProfessional(professional);
                    setNewService(service);
                    setFormOpen(true);
                    if (!mobileAgenda) requestAnimationFrame(() =>
                      document.getElementById("cloud-start")?.focus(),
                    );
                  }
                : undefined
            }
          />
        )}
        {editable && page === "/agenda" && <Link className="hours-settings-link" to="/configuracoes?secao=business#horarios"><SlidersHorizontal size={16}/>Configurações da agenda</Link>}
        {editable && page === "/agenda" && <CloudProfessionals records={professionals} enqueue={enqueue} />}
        {editable && page !== "/servicos" && (
          <WorkPanel title={page === "/agenda" ? "Novo atendimento" : page === "/estoque" ? "Cadastro e compra" : page === "/vendas" ? "Venda rápida" : "Novo lançamento"} open={formOpen} close={formOpen ? closeOperation : () => {}}>
            <form key={formVersion} onSubmit={save}>
              <fieldset disabled={busy}>
                <label>
                  Operação
                  <select
                    value={action}
                    onChange={(e) => choose(e.target.value)}
                  >
                    {Object.entries({
                      booking: "Confirmar atendimento",
                      expense: "Registrar despesa",
                      item: "Cadastrar produto",
                      buy: "Comprar produto",
                      sell: "Vender produto",
                      aporte: "Aporte",
                      retirada: "Retirada",
                      prolabore: "Pró-labore",
                    })
                      .filter(([k]) => allowed.includes(k))
                      .map(([k, v]) => (
                        <option value={k} key={k}>
                          {v}
                        </option>
                      ))}
                  </select>
                </label>
                {!["booking","item"].includes(action) && <label>{action==="buy"?"Data da compra":action==="expense"?"Data de competência":"Data da movimentação"}<input name="date" type="date" defaultValue={day} max={action==="expense"?undefined:day} required/></label>}
                {action==="booking" && <>
                  <label><input type="checkbox" name="completed"/>Atendimento já realizado</label>
                  {!contract && <><label>Valor já recebido<input inputMode="decimal" name="initialPaid" defaultValue="0"/></label><PaymentDate day={day} appointment={newStart.slice(0,10)}/></>}
                </>}
                {action === "sell" || action === "buy" ? (
                  <>
                    <ValuePicker
                      label="Produto"
                      name="item"
                      required
                      options={items.map((r) => ({
                        value: r.id,
                        label: r.body?.name ?? r.id,
                      }))}
                    />
                    <label>
                      Quantidade
                      <input required name="quantity" />
                    </label>
                    <label>
                      {action === "buy" ? "Pago agora" : "Recebido agora"}
                      <input name="paid" defaultValue="0" required />
                    </label><PaymentDate day={day}/>
                  </>
                ) : action === "item" || action === "expense" ? (
                  <ValuePicker
                    key={action}
                    label={
                      action === "item"
                        ? "Produto ou material"
                        : "Descrição da despesa"
                    }
                    name="name"
                    required
                    custom
                    options={practiceSuggestions(
                      segment,
                      action,
                      action === "item"
                        ? items.map((r) => r.body?.name ?? "")
                        : charges
                            .filter((r) => r.collection === "bills")
                            .map((r) => r.body?.name ?? ""),
                    ).map((value) => ({ label: value, value }))}
                  />
                ) : (
                  <label>
                    Descrição
                    <input required={action!=="booking" || !newService} name="name" maxLength={120} placeholder={action==="booking" ? contract?.body?.name??records.find(r=>r.id===newService)?.body?.name : undefined} />
                  </label>
                )}
                {["buy", "sell", "item"].includes(action) && (
                  <label>
                    Unidade
                    <input
                      name="unit"
                      list="inventory-units"
                      placeholder={
                        action === "item"
                          ? "un, kg, g, l ou ml"
                          : "Unidade do produto"
                      }
                      maxLength={16}
                    />
                  </label>
                )}
                {["buy", "sell", "expense", "booking"].includes(action) && (
                  <label>
                    Vencimento
                    <input
                      type="date"
                      name="due"
                      defaultValue={today()}
                      required
                    />
                  </label>
                )}
                {action === "booking" && (
                  <>
                    {contracts.length>0 && <label>Forma de atendimento<select value={contract?.id??""} onChange={e=>{setContractId(e.target.value);setNewService("")}}><option value="">Serviço avulso</option>{contracts.map(r=><option key={r.id} value={r.id}>{r.body?.contract?.type==="package"?"Sessão de pacote":"Serviço de combo"} · {r.body?.name}</option>)}</select></label>}
                    {contract&&<p>{sessions.map(l=>l.name+" · "+l.free+" disponível(is)").join(" / ")}</p>}
                    {(["client", "service"] as const).map((kind) => (
                      <ValuePicker
                        key={kind==="service"?kind+(contract?.id??""):kind}
                        label={kind === "client" ? "Cliente" : "Serviço"}
                        name={kind}
                        defaultValue={kind === "client" ? bookingClient : newService}
                        onValueChange={kind === "service" ? setNewService : (id)=>{setBookingClient(id);setContractId("");}}
                        required
                        options={records
                          .filter(
                            (r) =>
                              r.collection === "names" && r.body?.kind === kind && (kind==="client" || !contract || sessions.some(l=>l.item===r.id && l.free>0)),
                          )
                          .map((r) => ({
                            value: r.id,
                            label: r.body?.name ?? r.id,
                          }))}
                      />
                    ))}
                    {professionals.length > 0 && (
                      <label>
                        Profissional
                        <select aria-label="Profissional" name="professional" value={newProfessional} onChange={(e) => setNewProfessional(e.target.value)}>
                          <ProfessionalOptions records={professionals} />
                        </select>
                      </label>
                    )}
                    <label>
                      Início
                      <input
                        id="cloud-start"
                        name="start"
                        required
                        type="datetime-local"
                        value={newStart}
                        onChange={(e) => setStart(e.target.value)}
                      />
                    </label>
                    <label>
                      Duração em minutos
                      <input
                        name="duration"
                        type="number"
                        required
                        min="1"
                        max="1440"
                        key={newService}
                        defaultValue={selectedDuration}
                      />
                    </label>
                  </>
                )}
                {(action === "item" || action === "expense") && (
                  <ValuePicker
                    key={action + "-category"}
                    label="Categoria"
                    name="category"
                    custom
                    options={categoryOptions(
                      action === "item"
                        ? (catalog?.items ?? [])
                        : [
                            ...expenseCategories.filter((v) => v !== "Outros"),
                            ...(catalog?.expenses ?? []),
                          ],
                    ).map((value) => ({ value, label: value }))}
                  />
                )}
                {action === "item" && (
                  <div className="field-grid">
                    <label>
                      Classificação
                      <select name="use">
                        <option>Uso misto</option>
                        <option>Revenda</option>
                        <option>Consumo interno</option>
                        <option>Equipamento</option>
                      </select>
                    </label>
                    <label>
                      Marca
                      <input name="brand" maxLength={100} />
                    </label>
                    <label>
                      Estoque mínimo
                      <input
                        name="minimum"
                        inputMode="decimal"
                        placeholder="Opcional"
                      />
                    </label>
                  </div>
                )}
                {action !== "sell" && (
                  <label>
                    {action === "item" ? "Preço unitário" : "Valor total"}
                    <input key={action==="booking" && contract?"session":"charge"} required name="amount" inputMode="decimal" defaultValue={action==="booking" && contract?"0":undefined} readOnly={action==="booking" && !!contract}/>
                  </label>
                )}
                <button>Registrar operação</button>
              </fieldset>
            </form>
            <p role="status">{message}</p>
          </WorkPanel>
        )}
        {editable && page === "/servicos" && (
          <CloudRecipe records={records} enqueue={enqueue} />
        )}
        {editable && page === "/vendas" && (
          <WorkPanel title="Nova venda" open={cartOpen} close={cartOpen ? closeOperation : () => {}}>
          {cartOpen && <CloudCart day={day}
            items={items}
            clients={records.filter(
              (r) => r.collection === "names" && r.body?.kind === "client",
            )}
            enqueue={enqueue}
            done={closeOperation}
          />}
          </WorkPanel>
        )}
        {(page === "/financeiro" && ["contas","receber","pagar"].includes(financeView)) && (
          <label>
            Filtrar por categoria
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
            >
              <option value="">Todas</option>
              {categoryOptions(
                charges.map(
                  (r) => r.body?.category,
                ),
              ).map((value) => (
                <option key={value}>{value}</option>
              ))}
            </select>
          </label>
        )}
        {page === "/estoque" && <div className="stock-heading"><h3>Produtos</h3><span>{visibleItems.length}</span></div>}
        {page === "/estoque" && !visibleItems.length && <div className="stock-empty"><Package size={26}/>
          <h3>{items.length ? "Nenhum produto encontrado" : "Seu estoque começa aqui"}</h3>
          <p>{items.length ? "Experimente outra busca ou ajuste os filtros." : "Cadastre um produto ou material para acompanhar quantidades e custos."}</p>
          {editable && !items.length && <button className="secondary" onClick={() => { choose("item"); setFormOpen(true); }}>Cadastrar primeiro produto</button>}
        </div>}
        {page === "/estoque" && visibleItems
            .map((r) => (
              <article id={"produto-"+r.id} key={r.id} className="inventory-card">
                <div className="stock-product-head">
                  <div>
                    <h3>{r.body!.name}</h3>
                    <p>
                      {[r.body?.category || "Sem categoria", r.body?.brand, r.body?.use]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                  </div>
                  <div>
                    <strong>
                      {(r.body?.quantity ?? 0) / 1000} {r.body?.unit ?? "un"}
                    </strong>
                    <p>Custo total {money(r.body?.value ?? 0)}</p>
                  </div>
                </div>
                <span className="stock-status" data-low={stockStatus(r) !== "Disponível"}>{stockStatus(r)}</span>
                {editable && (
                  <div className="inventory-actions">
                    <details>
                      <summary>
                        <Pencil size={15} /> Editar cadastro
                      </summary>
                      <form
                        className="field-grid"
                        onSubmit={async (e) => {
                          e.preventDefault();
                          const f = new FormData(e.currentTarget);
                          const read = (k: string) =>
                            String(f.get(k) ?? "").trim();
                          try {
                            await enqueue({
                              action: "itemEdit",
                              target: r.id,
                              expected: r.revision,
                              name: read("name"),
                              category: read("category"),
                              brand: read("brand"),
                              amount: cents(read("price")),
                              minimum: read("minimum")
                                ? quantity(read("minimum"))
                                : 0,
                            });
                          } catch (err) {
                            notify(String(err));
                          }
                        }}
                      >
                        <label>
                          Nome
                          <input
                            required
                            name="name"
                            maxLength={120}
                            defaultValue={r.body?.name}
                          />
                        </label>
                        <label>
                          Categoria
                          <input
                            name="category"
                            maxLength={80}
                            defaultValue={r.body?.category}
                          />
                        </label>
                        <label>
                          Marca
                          <input
                            name="brand"
                            maxLength={100}
                            defaultValue={r.body?.brand}
                          />
                        </label>
                        <label>
                          Preço
                          <input
                            name="price"
                            inputMode="decimal"
                            defaultValue={((r.body?.price ?? 0) / 100)
                              .toFixed(2)
                              .replace(".", ",")}
                          />
                        </label>
                        <label>
                          Estoque mínimo
                          <input
                            name="minimum"
                            inputMode="decimal"
                            defaultValue={
                              r.body?.minimum
                                ? String(r.body.minimum / 1000).replace(
                                    ".",
                                    ",",
                                  )
                                : ""
                            }
                          />
                        </label>
                        <button>Salvar produto</button>
                      </form>
                    </details>
                    {!r.body?.quantity &&
                      !r.body?.value &&
                      !records.some(
                        (m) =>
                          m.collection === "moves" && m.body?.item === r.id,
                      ) && (
                        <ConfirmAction
                          title={"Arquivar " + r.body?.name}
                          description="O produto sairá do catálogo. O servidor verifica se há movimentações ou vínculos antes de arquivar."
                          action={() =>
                            enqueue({
                              action: "itemArchive",
                              target: r.id,
                              expected: r.revision,
                            })
                          }
                        />
                      )}
                  </div>
                )}
              </article>
            ))}
        {page === "/estoque" && (
          <details>
            <summary><History size={18}/><span>Histórico de movimentações<small>Entradas, saídas e ajustes de estoque</small></span><b className="history-count">{stockMoves.length}</b></summary>
            {!stockMoves.length && <p className="empty-state">Nenhuma movimentação registrada.</p>}
            <div className="module-rows">
              {stockMoves
                .sort((a, b) =>
                  (b.body?.date ?? "").localeCompare(a.body?.date ?? ""),
                )

                .map((r) => (
                  <div key={r.id}>
                    <span>
                      <strong>
                        {items.find((i) => i.id === r.body?.item)?.body?.name ??
                          "Produto"}
                      </strong>
                      <small>{r.body?.date}</small>
                    </span>
                    <b>{(r.body?.quantity ?? 0) / 1000}</b>
                  </div>
                ))}
            </div>
          </details>
        )}
        {(page === "/agenda" || page === "/vendas" || (page === "/financeiro" && ["contas","receber","pagar"].includes(financeView))) && (
          mobileAgenda ? <button type="button" className="secondary ma-history" aria-expanded={showHistory} onClick={() => setShowHistory(!showHistory)}><History size={17}/>Histórico de atendimentos<ChevronRight size={16}/></button> : <h3>
            {page === "/agenda"
              ? "Histórico de atendimentos"
              : page === "/vendas"
                ? "Histórico de vendas"
                : "Contas a pagar e a receber"}
          </h3>
        )}
        {page === "/financeiro" && financeView === "contas" && <details><summary><History size={17}/>Histórico de caixa <b className="history-count">{movements.length}</b></summary>
          <details><summary>Filtrar movimentações</summary><div className="field-grid">
          {(["from","to","source","category","client","method","type"] as const).map((key,i)=><label key={key}>{["De","Até","Origem","Categoria","Cliente","Forma de pagamento","Tipo"][i]}
          {i<2?<input type="date" value={cashFilters[key]??""} onChange={e=>filterCash(key,e.target.value)}/>:<select value={cashFilters[key]??""} onChange={e=>filterCash(key,e.target.value)}><option value="">Todos</option>
          {Array.from(new Set(movements.map(m=>cashField(m,key)).filter(Boolean))).sort().map(v=><option key={v}>{v}</option>)}</select>}</label>)}</div></details>
          <details><summary>Histórico de correções</summary>
            {records.filter(r=>r.collection==="audit" && ["entryEdit","entryDelete","expenseEdit","expenseDelete","completedEdit","completedDelete","completedReopen","completedReconcile"].includes(r.body?.action??"")).sort((a,b)=>b.revision-a.revision).map(r=>{
              const b=r.body!;
              return <p key={r.id}><strong>{b.action?.endsWith("Delete")?"Exclusão":b.action==="completedReopen"?"Reabertura":"Edição"} · {b.before?.name || b.name || chargeIndex.get(b.source+":"+b.origin)?.body?.name || b.source}</strong><br/>
                {money(b.before?.amount??0)} em {b.before?.date?.split("-").reverse().join("/")} → {b.after?money(b.after.amount??0)+" em "+b.after.date?.split("-").reverse().join("/"):"Excluído"}
                {b.at && " · "+new Date(b.at).toLocaleString("pt-BR")}{b.reason && " · "+b.reason}</p>;
            })}
          </details>
          {!movements.length && <p>Nenhuma movimentação registrada.</p>}
          <div className="module-rows">{movements.filter(m=>Object.entries(cashFilters).every(([k,v])=>!v || (k==="from"?(m.body?.date??"")>=v:k==="to"?(m.body?.date??"")<=v:cashField(m,k)===v))).sort((a,b) => (b.body?.date ?? "").localeCompare(a.body?.date ?? "") || b.revision-a.revision).filter(r => matches(r.body?.name) || matches(chargeIndex.get(r.body?.source + ":" + r.body?.origin)?.body?.name) || matches(r.body?.source)).map(r => {
            const charge = chargeIndex.get(r.body?.source + ":" + r.body?.origin);
            const expense = ["bills","retirada","prolabore"].includes(r.body?.source ?? "");
            const sourceLabel: Record<string,string> = { bills:"Pagamento", sales:"Venda", bookings:"Atendimento", aporte:"Aporte", retirada:"Retirada", prolabore:"Pró-labore" };
            return <div className="cash-history-row" key={r.id}><span><strong>{r.body?.name || charge?.body?.name || sourceLabel[r.body?.source ?? ""] || "Lançamento"}</strong><small>{[r.body?.date?.slice(0,10).split("-").reverse().join("/"),cashField(r,"type"),cashField(r,"source"),cashField(r,"category"),r.body?.method,"Confirmado"].filter(Boolean).join(" · ")}</small></span><b>{money((expense ? -1 : 1)*(r.body?.amount ?? 0))}</b>{correction(r,charge)}{charge && <button type="button" className="secondary" onClick={() => setRecordId(charge.collection + ":" + charge.id)}>Ver origem</button>}</div>;
          })}</div>
        </details>}
        {page === "/financeiro" && financeView === "contas" && (
          <label>
            Filtrar contas
            <select
              value={accountFilter}
              onChange={(e) => setAccountFilter(e.target.value)}
            >
              <option value="all">Todas</option>
              <option value="receive">A receber</option>
              <option value="pay">A pagar</option>
              <option value="due">Vencidas</option>
            </select>
          </label>
        )}
        {charges
          .filter((r) => matches(r.body?.name) && (page !== "/financeiro" || !category || r.body?.category === category))
          .filter(
            (r) =>
              (page === "/financeiro" && (financeView === "contas" || (financeView === "receber" && r.collection !== "bills" && r.body?.kind !== "bookingCredit") || (financeView === "pagar" && (r.collection === "bills" || r.body?.kind === "bookingCredit")))) ||
              (page === "/agenda" && (!mobileAgenda || showHistory) && r.collection === "bookings") ||
              (page === "/vendas" && r.collection === "sales" && r.body?.kind!=="bookingCredit"),
          )
          .filter(
            (r) =>
              page !== "/financeiro" ||
              financeView !== "contas" || accountFilter === "all" ||
              (accountFilter === "pay" && (r.collection === "bills" || r.body?.kind === "bookingCredit")) ||
              (accountFilter === "receive" && r.collection !== "bills" && r.body?.kind !== "bookingCredit") ||
              (accountFilter === "due" &&
                !["Cancelado", "Arquivado"].includes(r.body?.status ?? "") &&
                Boolean(
                  r.body?.due &&
                    r.body.due < today() &&
                    (r.body.paid ?? 0) < (r.body.amount ?? 0),
                )),
          )
          .map((r) =>
            page === "/agenda" ? (
              <button
                key={r.id}
                type="button"
                className="appointment-row secondary"
                onClick={() => setAppointment(r.id)}
              >
                <CalendarClock size={20} />
                <span>
                  <strong>{r.body?.name}</strong>
                  <small>
                    {r.body?.start?.replace("T", " ")} · {r.body?.status}
                  </small>
                </span>
                <ChevronRight size={18} />
              </button>
            ) : (
              <button key={r.collection + r.id} type="button" className="appointment-row secondary ledger-row" onClick={() => setRecordId(r.collection + ":" + r.id)}>
                <span><strong>{r.body?.name}{r.body?.kind !== "bookingCredit" && (r.body?.cancelled || r.body?.status === "Cancelado") && " · Cancelada"}</strong>
                  <small>{[r.body?.category, r.body?.date?.slice(0,10).split("-").reverse().join("/"), r.body?.kind === "bookingCredit" ? "Crédito da cliente" : (r.body?.paid ?? 0) >= (r.body?.amount ?? 0) ? "Quitado" : "Em aberto"].filter(Boolean).join(" · ")}</small></span>
                <b>{money((r.body?.kind === "bookingCredit" ? r.body.paid : r.body?.amount) ?? 0)}</b><ChevronRight size={17} />
              </button>
            ),
          )}
        {page === "/agenda" && (
          <dialog
            className="sheet work-panel appointment-sheet"
            ref={dialog}
            aria-labelledby="appointment-title"
            onClose={(event) => {
              if (event.target !== event.currentTarget) return;
              setAppointment(undefined);
              setDropStart(undefined);
            }}
          >
            <div className="sheet-title">
              <h2 id="appointment-title">Detalhes do atendimento</h2>
              <button
                type="button"
                className="secondary icon-button"
                aria-label="Fechar atendimento"
                onClick={() => dialog.current?.close()}
              >
                <X size={18} />
              </button>
            </div>
            {selected && renderCharge(selected)}
            <p role="status">{message}</p>
          </dialog>
        )}

        <WorkPanel title={page === "/vendas" ? "Detalhes da venda" : "Detalhes da conta"} open={Boolean(activeRecord)} close={() => setRecordId(undefined)}>
          {activeRecord && renderCharge(activeRecord)}
          <p role="status">{message}</p>
        </WorkPanel>
        <p role="status">{message}</p>
      </section>
    </>
  );
}
