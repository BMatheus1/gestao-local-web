import { expect, it } from "vitest";
import { cloudReport } from "../src/CloudReport";
import { cashBuckets } from "../src/OverviewCashChart";
import { businessToday,initialHours } from "../src/opening-hours";
import { exportRows } from "../src/report";
import { notices } from "../src/notifications";
import type { Entity } from "../src/cloud-sync";
import { money } from "../src/domain";
import Excel from "exceljs";

it("separa virada do ano no fuso da loja e data financeira",()=>{
  expect(businessToday(initialHours(),new Date("2026-01-01T02:59:59Z"))).toBe("2025-12-31");
  expect(businessToday(initialHours(),new Date("2026-01-01T03:00:00Z"))).toBe("2026-01-01");
});
it("exporta o caixa corrigido e conserva a competência e o vencimento",async()=>{
  const records:Entity[]=[
    {collection:"bookings",id:"a",revision:6,body:{name:"Serviço",amount:15000,paid:12000,start:"2020-12-01T10:00",status:"Concluído",due:"2020-12-03"}},
    {collection:"entries",id:"p",revision:5,body:{amount:12000,date:"2020-11-30",source:"bookings",origin:"a"}},
    {collection:"entries",id:"deleted",revision:9,body:null},
    {collection:"bills",id:"removed",revision:10,body:null}
  ];
  const november=cloudReport(records,"2020-11-01","2020-11-30",12000);
  const december=cloudReport(records,"2020-12-01","2020-12-31",12000);
  expect(november.flow).toBe(12000); expect(november.revenue).toBe(0);
  expect(december.flow).toBe(0);expect(december.revenue).toBe(15000);
  expect(december.obligations).toContainEqual(expect.objectContaining({amount:3000}));
  expect(cashBuckets(records,"2020-11-30",1)[0]).toMatchObject({income:12000,outcome:0});
  const alerts=notices(records,{},0,false,new Date("2020-12-04T12:00Z"));
  expect(alerts.filter(a=>a.title==="Recebimento em atraso")).toHaveLength(1);
  expect(alerts.some(a=>a.url.includes("removed"))).toBe(false);
  for (const fmt of ["CSV","PDF","Excel"] as const) {
    const file=await exportRows(fmt,{name:"Teste"},"Novembro",november.rows);
    if(fmt==="Excel"){
      const wb=new Excel.Workbook();await wb.xlsx.load(await file.arrayBuffer());
      expect(wb.worksheets[0].getSheetValues().flat()).toContain(money(12000));
    }else if(fmt==="CSV")expect(await file.text()).toContain(money(12000));
    else expect(await file.text()).toMatch(/120,00/);
  }
});

it("mantém o crédito e o custo físico sem faturamento ou cobrança da sessão excluída",()=>{
  const records:Entity[]=[
    {collection:"bookings",id:"sessao",revision:7,body:null},
    {collection:"sales",id:"credito",revision:5,body:{kind:"bookingCredit",status:"Cancelado",amount:0,paid:3500,date:"2020-03-04"}},
    {collection:"entries",id:"pix",revision:6,body:{source:"sales",origin:"credito",amount:3500,date:"2020-01-30"}},
    {collection:"register",id:"materials:op",revision:8,body:{kind:"materialCorrection",cost:1500,date:"2020-02-03"}}
  ];
  const jan=cloudReport(records,"2020-01-01","2020-01-31",3500), feb=cloudReport(records,"2020-02-01","2020-02-29",3500);
  expect(jan.flow).toBe(3500);expect(feb.flow).toBe(0);expect(feb.revenue).toBe(0);
  expect(feb.rows).toContainEqual(["Custo histórico no período",money(1500)]);
  expect(feb.obligations).toHaveLength(1);expect(feb.obligations[0]).toMatchObject({kind:"Crédito",amount:-3500});
});
