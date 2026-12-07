import { useEffect, useRef, useState, type ComponentProps } from "react";
import { liveQuery } from "dexie";
import { CalendarClock, Undo2 } from "lucide-react";
import CloudCalendar from "./CloudCalendar";
import WorkPanel from "./components/WorkPanel";
import { suggestions } from "./opening-hours";
import type { CloudCache, Entity } from "./cloud-sync";
import { moveIssue } from "./agenda-move";

type Selection = { row: Entity; start: string; reversing?:boolean };
type Receipt = { op: string; row: Entity; start: string; undo: boolean };
type Props = Omit<ComponentProps<typeof CloudCalendar>, "moveAppointment" | "previewMove"> & {
  db: CloudCache; editable: boolean; changed: () => void;
};
const format = (start: string) => start.slice(0,10).split("-").reverse().join("/")+" às "+start.slice(11,16);

export default function ManagedCalendar({ db, editable, changed, ...props }: Props) {
  const { records } = props;
  const [selection, select] = useState<Selection>();
  const [receipt, track] = useState<Receipt>();
  const [undo, offerUndo] = useState<Selection>();
  const [message, notify] = useState("");
  const busy = useRef(false);
  const hours = records.find(r => r.collection === "register" && r.id === "opening-hours")?.body?.hours;

  useEffect(() => {
    if (!receipt) return;
    const {op,row,start} = receipt;
    const subscription = liveQuery(async () => ({
      pending: await db.queue.get(op),
      audit: await db.records.get(["audit",op]),
      booking: await db.records.get(["bookings",row.id])
    })).subscribe(({pending,audit,booking}) => {
      if (pending?.conflict) {
        notify("Remarcação recusada. "+pending.conflict);
      } else if (!audit) return;
      // The RPC receipt points to the audit written after the booking in the
      // same locked transaction. A newer booking revision belongs to another edit.
      else if (booking?.body?.start?.slice(0,16) === start && booking.revision < audit.revision && booking.revision > row.revision) {
        notify((receipt.undo ? "Horário restaurado para " : "Atendimento remarcado para ")+format(start)+".");
        if (!receipt.undo) offerUndo({row:booking,start:row.body!.start!.slice(0,16)});
      } else notify("O atendimento recebeu outra atualização. Confira o horário na agenda.");
      busy.current = false;
      track(undefined);
    });
    return () => subscription.unsubscribe();
  }, [receipt,db]);

  async function submit(row: Entity, start: string, exceptional=false, reversing=false) {
    if (!editable || busy.current || row.body?.start?.slice(0,16) === start) return;
    if (records.find(r => r.collection === "bookings" && r.id === row.id)?.revision !== row.revision) {
      notify("O atendimento mudou. Consulte a versão atual na agenda."); select(undefined); offerUndo(undefined); return;
    }
    const issue = moveIssue(records,row,start);
    if (issue && !(exceptional && issue === "Fora do expediente")) {
      if (reversing && issue==="Fora do expediente") select({row,start,reversing:true});
      else if (reversing) notify("Não foi possível desfazer. "+issue);
      else select({row,start});
      return;
    }
    busy.current = true;
    try {
      const op = await db.enqueueCommand({action:"reschedule",target:row.id,expected:row.revision,
        duration:row.body!.duration ?? 60,professional:row.body!.professional ?? "",start,
        ...(exceptional ? {outsideConfirmed:"yes"} : {})});
      offerUndo(undefined); select(undefined); track({op,row,start,undo:reversing});
      notify("Aguardando sincronização da remarcação."); changed();
    } catch (e) { busy.current=false; notify(String(e)); }
  }
  const find = (id:string) => records.find(r => r.collection === "bookings" && r.id === id);
  const issue = selection ? moveIssue(records,selection.row,selection.start) : "";
  const day = selection?.start.slice(0,10) ?? "";
  const slots = selection && day ? suggestions(hours,day,selection.row.body?.duration ?? 60).filter(time => !moveIssue(records,selection.row,day+"T"+time)) : [];
  return <>
    <CloudCalendar {...props} records={receipt ? records.map(r => r.collection==="bookings" && r.id===receipt.row.id && r.revision===receipt.row.revision && r.body ? {...r,body:{...r.body,start:receipt.start}} : r) : records} previewMove={(id,start) => {const row=find(id);return row ? moveIssue(records,row,start) : "Atendimento indisponível";}}
      moveAppointment={editable && !receipt ? (id,start,choose,revision) => {
        const row=find(id);
        if (!row || row.revision !== revision) {notify("O atendimento mudou. Consulte a versão atual.");return;}
        if (choose) select({row,start}); else void submit(row,start);
      } : undefined}/>
    {message && <aside className="move-feedback" role="status"><CalendarClock size={17}/><span>{message}</span>
      {editable && undo && <button type="button" onClick={()=>submit(undo.row,undo.start,false,true)}><Undo2 size={15}/>Desfazer</button>}
      {!receipt && <button type="button" aria-label="Dispensar aviso" onClick={()=>{notify("");offerUndo(undefined);}}>×</button>}</aside>}
    {selection && <WorkPanel title="Mover atendimento" open compact close={()=>select(undefined)}>
      <p>{records.find(r=>r.collection==="names" && r.id===selection.row.body?.client)?.body?.name} · {selection.row.body?.duration ?? 60} min</p>
      <label>Data e horário<input type="datetime-local" value={selection.start} readOnly={selection.reversing} onChange={e=>select({...selection,start:e.target.value})}/></label>
      {issue && <p role="status">{issue}</p>}
      {!selection.reversing && slots.length>0 && <div className="move-slots" aria-label="Horários disponíveis">{slots.map(t=><button className="secondary" key={t} onClick={()=>submit(selection.row,day+"T"+t)}>{t}</button>)}</div>}
      <footer className="dialog-actions form-actions"><button type="button" className="secondary" onClick={()=>select(undefined)}>Voltar</button>
        <button type="button" disabled={!selection.start || selection.start === selection.row.body?.start || Boolean(issue && issue!=="Fora do expediente")} onClick={()=>submit(selection.row,selection.start,issue==="Fora do expediente",selection.reversing)}>{issue==="Fora do expediente" ? "Autorizar horário excepcional" : "Mover atendimento"}</button></footer>
    </WorkPanel>}
  </>;
}
