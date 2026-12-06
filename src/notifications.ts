import type { Entity } from "./cloud-sync";
import { businessToday, outsideHours } from "./opening-hours";
import { pointBalance } from "./CloudLoyalty";
export const categories = [
  "Agenda",
  "Clientes",
  "Financeiro",
  "Estoque",
  "Sistema",
] as const;
export type Category = (typeof categories)[number];
export type Preferences = Partial<Record<Category | "birthdays", boolean>> & {
  lead?: number;
  birthdayDays?: number;
};
export type Notice = {
  id: string;
  category: Category;
  title: string;
  detail: string;
  date: string;
  url: string;
};
export function notices(
  records: Entity[],
  prefs: Preferences,
  pending: number,
  failed: boolean,
  now = new Date(),
): Notice[] {
  const hours = records.find(
    (r) => r.id === "opening-hours" && r.collection === "register",
  )?.body?.hours;
  const date = businessToday(hours, now),
    clock = now.toLocaleTimeString("en-GB", {
      timeZone: hours?.zone,
      hour: "2-digit",
      minute: "2-digit",
    });
  const dayStart = Date.parse(date + "T00:00Z"),
    instant = Date.parse(date + "T" + clock + "Z"),
    result: Notice[] = [];
  const delta = (d: string) =>
    (Date.parse(d.slice(0, 10) + "T00:00Z") - dayStart) / 86400000;
  const add = (
    category: Category,
    key: string,
    title: string,
    detail: string,
    when: string,
    url: string,
  ) => {
    if (prefs[category] !== false)
      result.push({ id: key, category, title, detail, date: when, url });
  };
  const features = records.find(
    (r) => r.collection === "register" && r.id === "features",
  )?.body;
  const ruleRecord = records.find(
      (r) => r.collection === "register" && r.id === "loyalty-rules",
    ),
    rules = ruleRecord?.body;
  const lots = records.filter((r) => r.body?.kind === "pointLot");
  for (const r of records) {
    const b = r.body;
    if (!b) continue;
    const name = b.name ?? "",
      clientUrl = "/clientes?cliente=" + r.id + "#cadastro-" + r.id;
    if (
      r.collection === "bookings" &&
      b.start &&
      ["Agendado", "Confirmado", "Em atendimento"].includes(b.status ?? "")
    ) {
      const time = (Date.parse(b.start.slice(0, 16) + "Z") - instant) / 60000,
        url = "/agenda?atendimento=" + r.id;
      const key = "booking/" + r.id + "/" + b.start;
      if (
        b.start.slice(0, 10) === date ||
        (time >= 0 && time <= (prefs.lead ?? 30))
      ) {
        const title =
          time < 0 && b.status !== "Em atendimento"
            ? "Atendimento atrasado"
            : time >= 0 && time <= (prefs.lead ?? 30)
              ? "Próximo atendimento"
              : b.status === "Agendado"
                ? "Confirmação pendente"
                : "Atendimento do dia";
        add("Agenda", key + "/" + title, title, name, b.start, url);
      }
      if (
        hours &&
        delta(b.start) >= 0 &&
        delta(b.start) <= 7 &&
        outsideHours(hours, b.start, b.duration ?? 60)
      )
        add(
          "Agenda",
          key + "/hours",
          "Atendimento fora do expediente",
          name,
          b.start,
          url,
        );
    }
    if (
      r.collection === "items" &&
      b.state !== "archived" &&
      (b.quantity ?? 0) < Math.max(1, b.minimum ?? 0)
    ) {
      const zero = !b.quantity;
      add(
        "Estoque",
        "stock/" + r.id + "/" + (zero ? "zero" : "low"),
        zero ? "Produto sem estoque" : "Estoque baixo",
        name,
        b.date ?? date,
        "/estoque?produto=" + r.id,
      );
    }
    if (
      ["sales", "bills", "bookings"].includes(r.collection) &&
      !["Cancelado", "Arquivado", "Não compareceu"].includes(b.status ?? "")
    ) {
      const bill = r.collection === "bills";
      let paid = b.paid ?? 0,
        left = Math.max(0, (b.amount ?? 0) - paid);
      const parts = b.parts?.length
        ? b.parts
        : [
            {
              amount: b.amount ?? 0,
              date: b.due ?? b.date ?? b.start?.slice(0, 10) ?? "",
            },
          ];
      parts.forEach((p, i) => {
        const used = Math.min(paid, p.amount);
        paid -= used;
        const open = Math.min(left, p.amount - used);
        left -= open;
        if (!open || !p.date || delta(p.date) > 3) return;
        add(
          "Financeiro",
          "due/" + r.collection + "/" + r.id + "/" + i + "/" + p.date,
          delta(p.date) < 0
            ? bill
              ? "Conta a pagar vencida"
              : "Recebimento em atraso"
            : parts.length > 1
              ? "Parcela próxima do vencimento"
              : bill
                ? "Conta a pagar"
                : "Recebimento pendente",
          name,
          p.date,
          "/financeiro?visao=contas&registro=" + r.collection + ":" + r.id,
        );
      });
    }
    if (b.kind === "client") {
      if (prefs.birthdays && b.birthday) {
        const md = b.birthday.slice(-5);
        let when = date.slice(0, 4) + "-" + md;
        if (when < date) when = Number(date.slice(0, 4)) + 1 + "-" + md;
        if (
          delta(when) <= (prefs.birthdayDays ?? 0) &&
          new Date(when + "T12:00Z").toISOString().slice(0, 10) === when
        )
          add(
            "Clientes",
            "birthday/" + r.id + "/" + when,
            "Aniversário",
            name,
            when,
            clientUrl,
          );
      }
      if (b.returnDate && delta(b.returnDate) >= 0 && delta(b.returnDate) <= 3)
        add(
          "Clientes",
          "follow/" + r.id + "/" + b.returnDate,
          "Retorno previsto",
          name,
          b.returnDate,
          clientUrl,
        );
      if (
        features?.loyalty &&
        rules?.threshold &&
        pointBalance(
          lots.filter((x) => x.body?.client === r.id),
          date,
        ) >= rules.threshold
      )
        add(
          "Clientes",
          "reward/" + r.id + "/" + (ruleRecord?.revision ?? 0),
          "Recompensa disponível",
          name,
          date,
          clientUrl,
        );
    }
    if (
      b.contract &&
      b.expires &&
      b.status === "Ativo" &&
      delta(b.expires) >= 0 &&
      delta(b.expires) <= 7
    )
      add(
        "Clientes",
        "expiry/" + r.id + "/" + b.expires,
        "Contrato próximo do vencimento",
        name,
        b.expires,
        "/clientes?cliente=" + b.client + "#cadastro-" + b.client,
      );
  }
  if (pending)
    add(
      "Sistema",
      "sync/pending",
      "Operações pendentes",
      String(pending) + " aguardando sincronização",
      date,
      "/configuracoes?secao=sync",
    );
  if (failed)
    add(
      "Sistema",
      "sync/error",
      "Verifique a sincronização",
      "Consulte os detalhes e as operações pendentes.",
      date,
      "/configuracoes?secao=sync",
    );
  return result.sort(
    (a, b) => b.date.localeCompare(a.date) || a.title.localeCompare(b.title),
  );
}
