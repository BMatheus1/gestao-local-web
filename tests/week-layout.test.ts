import { describe, expect, it } from "vitest";
import { dayPeriods, daySegments, weekBounds } from "../src/week-layout";
import { initialHours } from "../src/opening-hours";

const date = "2027-02-08";
const event = (time: string, duration: number) => ({start:date+"T"+time,duration});

describe("Grade temporal semanal", () => {
  it("reserva faixas somente para intervalos que se sobrepõem", () => {
    const layout = daySegments([event("09:00",90),event("09:30",30),event("09:45",45),event("10:00",30),event("10:30",15)],date);
    expect(layout.map(e=>[e.lane,e.count])).toEqual([[0,3],[1,3],[2,3],[1,3],[0,1]]);
  });
  it("corta um atendimento à meia-noite e mostra a continuação no dia correto", () => {
    const booking = event("23:45",75);
    expect(daySegments([booking],date)[0]).toMatchObject({start:1425,end:1440});
    expect(daySegments([booking],"2027-02-09")[0]).toMatchObject({start:0,end:60});
    expect(daySegments([booking],"2027-02-10")).toEqual([]);
  });
  it("calcula a faixa pela união dos expedientes e atendimentos excepcionais", () => {
    expect(weekBounds([{periods:[{from:"09:15",to:"17:30"}], events:[{start:435,end:465},{start:1090,end:1130}]}])).toEqual({start:420,end:1140});
    expect(weekBounds([{periods:[],events:[]}])).toEqual({start:480,end:1080});
  });
  it("respeita bloqueios, feriados e intervalos de dias especiais", () => {
    const hours=initialHours();
    hours.exceptions=[{from:date,to:date,label:"Feriado",periods:[]}];
    expect(dayPeriods(hours,date,false)).toEqual([]);
    expect(dayPeriods(hours,"2027-02-09",true)).toEqual([]);
    expect(dayPeriods(undefined,date,false)).toEqual([{from:"08:00",to:"18:30"}]);
  });
});
