import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { expect } from "@playwright/test";

const monday = "2027-02-08";
const artists = ["Aurora", "Bianca", "Cecília"];
const clients = ["Marina Gomes de Albuquerque e Silva","Isadora Vieira","Clara Oliveira","Lívia Santos","Rafaela Dias","Gabriela Ramos","Bruna Reis","Laura Nunes"];
export function seedWeek(rows) {
  const add = (collection, id, body) => { rows.push({collection,id,body,revision:rows.length+1}); return id; };
  const team = artists.map(name=>add("register",randomUUID(),{kind:"professional",name,state:"active"}));
  const people = clients.map(name=>add("names",randomUUID(),{kind:"client",name}));
  const service = add("names",randomUUID(),{kind:"service",name:"Design e coloração de sobrancelhas",duration:45,price:8500});
  const sessions = [{from:"08:30",to:"12:00"},{from:"13:00",to:"18:00"}];
  const hours = {zone:"America/Sao_Paulo",gap:15,week:[sessions,sessions,sessions,sessions,sessions,[{from:"09:00",to:"13:00"}],[]],exceptions:[{from:"2027-02-11",to:"2027-02-11",label:"Feriado municipal",periods:[]}]};
  const existing = rows.find(r=>r.id==="opening-hours");
  if(existing) existing.body={kind:"openingHours",hours};
  else add("register","opening-hours",{kind:"openingHours",hours});
  add("register",randomUUID(),{kind:"blockedDay",state:"active",date:"2027-02-12",description:"Folga da equipe"});
  for(const [i,[date,time,duration,professional,status]] of [
    ["08","09:00",90,0,"Confirmado"],["08","09:30",60,1,"Agendado"],["08","14:00",60,1,"Agendado"],["09","08:45",30,2,"Concluído"],["09","13:30",60,0,"Confirmado"],["10","11:00",15,1,"Agendado"],["10","07:30",45,0,"Confirmado"],["13","10:00",90,0,"Confirmado"]
  ].entries()){
    const day="2027-02-"+date;
    add("bookings",randomUUID(),{name:"Atendimento",start:day+"T"+time,date:day,duration,professional:team[professional],client:people[i],service,status,amount:8500,paid:0});
  }
  for (let d=1; d<=6; d++) {
    const day="2027-02-0"+d;
    const starts=d===6 ? ["09:00","09:30","10:30","11:30"] : ["08:30","09:00","09:45","10:30","11:00","13:00","13:30","14:15","15:00","16:00","16:30"];
    starts.forEach((time,i) => add("bookings",randomUUID(),{
      name:"Atendimento", start:day+"T"+time, date:day, duration:[45,30,60][i%3],
      professional:team[i%3], client:people[(i+d)%people.length], service, status:["Confirmado","Agendado","Concluído"][i%3], amount:8500, paid:0,
    }));
  }
}
export async function reviewWeek(page,base,shots,rows){
  await page.goto(base+"/agenda");
  await page.setViewportSize({width:1366,height:768});
  await expect(page.getByLabel("Filtrar por profissional").locator("option").filter({hasText:"Aurora"})).toHaveCount(1);
  await page.getByLabel("Data da agenda").fill(monday);
  const capture=async(name)=>{if(shots){await page.evaluate(()=>document.fonts.ready);await page.screenshot({path:join(shots,name+".png"),animations:"disabled"});}};
  if(process.env.GL_AGENDA_BEFORE){
    const setDate=day=>page.getByLabel("Data da agenda").fill(day);
    await expect(page.locator(".calendar-event").filter({hasText:clients[0]})).toBeVisible();await capture("antes-agenda-semanal-1366");
    await setDate("2027-02-01");await expect(page.locator(".calendar-event")).toHaveCount(59);await capture("antes-agenda-semanal-muitos");
    await setDate("2027-02-15");await expect(page.locator(".calendar-event")).toHaveCount(0);await capture("antes-agenda-semanal-vazia");
    await setDate(monday);await page.setViewportSize({width:390,height:844});
    await expect(page.locator(".ma-event")).toHaveCount(3);await capture("antes-agenda-mobile-dia");
    await page.locator(".ma-event").first().click();await capture("antes-agenda-mobile-detalhe");
    await page.getByRole("button",{name:"Fechar atendimento"}).click();
    await page.getByRole("button",{name:"Semana",exact:true}).click();await capture("antes-agenda-mobile-semana");
    await page.getByRole("button",{name:"Mês",exact:true}).click();await capture("antes-agenda-mobile-mes");
    return;
  }
  const week=page.getByRole("region",{name:"Grade de horários da semana"});
  const events=week.locator(".week-event");
  await expect(events).toHaveCount(8);
  await capture("depois-agenda-semanal-1366");
  const col = day => week.locator('[data-day="'+day+'"]');
  const available = (day,time) => week.getByRole("button",{name:"Agendar em "+day+" às "+time,exact:true});
  const overlap = await Promise.all([events.filter({hasText:clients[0]}).boundingBox(),events.filter({hasText:clients[1]}).boundingBox()]);
  expect(overlap[0].x + overlap[0].width).toBeLessThanOrEqual(overlap[1].x);
  expect(overlap[0].height / overlap[1].height).toBeCloseTo(1.5,1);
  expect(overlap[1].y-overlap[0].y).toBeCloseTo(overlap[1].height/2,0);
  await expect(col("2027-02-11")).toContainText("Feriado");
  await expect(col("2027-02-12")).toContainText("Folga");
  for(const day of ["2027-02-11","2027-02-12","2027-02-14"])await expect(col(day).locator(".week-free")).toHaveCount(0);
  await expect(events.filter({hasText:clients[6]})).toHaveAttribute("title",/Fora do expediente/);
  await expect(available(monday,"12:00")).toHaveCount(0);
  const hit=await available(monday,"11:00").boundingBox(), column=await col(monday).boundingBox();
  expect(hit.width).toBeGreaterThan(column.width-3);
  const staff=page.getByLabel("Filtrar por profissional");
  await staff.selectOption({label:"Aurora"});
  await page.locator(".calendar-filters").getByLabel("Serviço",{exact:true}).selectOption({label:"Design e coloração de sobrancelhas"});
  await expect(available(monday,"10:30")).toHaveCount(0);
  await expect(available(monday,"11:00")).toBeVisible();
  await available(monday,"11:00").click();
  const form=page.getByRole("dialog",{name:"Novo atendimento"});
  await expect(form.getByLabel("Início")).toHaveValue(monday+"T11:00");
  await expect(form.getByLabel("Profissional",{exact:true}).locator("option:checked")).toHaveText("Aurora");
  await expect(form.locator('[name="duration"]')).toHaveValue("45");
  await form.getByRole("button",{name:"Fechar formulário"}).click();
  await staff.selectOption("");
  await page.locator(".calendar-filters").getByLabel("Serviço",{exact:true}).selectOption("");
  await events.filter({hasText:clients[0]}).click();
  const details = page.getByRole("dialog",{name:"Detalhes do atendimento"});
  await expect(details).toContainText(clients[0]);
  await details.getByRole("button",{name:"Fechar atendimento"}).click();
  const options = col(monday).locator(".week-free");
  await options.first().focus();
  await page.keyboard.press("ArrowDown");
  await expect(options.nth(1)).toBeFocused();
  const headerY=(await week.locator(".week-days").boundingBox()).y;
  await week.evaluate(element=>{element.scrollTop=100;});
  expect((await week.locator(".week-days").boundingBox()).y).toBeCloseTo(headerY,0);
  await week.evaluate(element=>{element.scrollTop=0;});
  await events.filter({hasText:clients[0]}).dragTo(available("2027-02-09","10:00"),{sourcePosition:{x:8,y:6},targetPosition:{x:25,y:6}});
  await expect(page.getByRole("button",{name:"Desfazer",exact:true})).toBeVisible();
  await page.getByRole("button",{name:"Desfazer",exact:true}).click();
  await expect(page.locator(".move-feedback")).toContainText("Horário restaurado");
  const add=page.getByRole("button",{name:"Mostrar horários adicionais"});
  await add.click();
  await expect(week.locator(".week-axis span")).toHaveCount(24);
  await page.getByRole("button",{name:"Voltar ao expediente"}).click();
  await expect(week.locator(".week-axis span").first()).toHaveText("07:00");
  await page.getByRole("button",{name:"Período anterior"}).click();
  await expect(events).toHaveCount(59);
  await capture("agenda-semanal-muitos");
  await page.getByRole("button",{name:"Próximo período"}).click();
  await page.getByRole("button",{name:"Próximo período"}).click();
  await expect(page.getByText("Nenhum atendimento nesta semana")).toBeVisible();
  await capture("agenda-semanal-vazia");
  await page.getByRole("button",{name:"Período anterior"}).click();
  await page.setViewportSize({width:900,height:850});
  await expect(week).toBeVisible();
  expect(await week.evaluate(w=>w.scrollWidth>w.clientWidth)).toBe(true);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
  await page.setViewportSize({width:390,height:844});
  await expect(page.locator(".mobile-agenda")).toBeVisible();
  await expect(week).toHaveCount(0);
  await expect(page.locator(".ma-event").first()).toContainText(clients[0]);
  await capture("agenda-mobile-dia");
  await page.getByRole("button",{name:"Filtros da agenda"}).click();
  await staff.selectOption({label:"Aurora"});
  const mobileService=page.locator(".calendar-filters").getByLabel("Serviço",{exact:true});
  await mobileService.selectOption({label:"Design e coloração de sobrancelhas"});
  await expect(page.locator(".ma-slots")).toContainText("45 min");
  await expect(page.locator(".ma-slots").getByRole("button",{name:"10:30",exact:true})).toHaveCount(0);
  await page.locator(".ma-slots").getByRole("button",{name:"11:00",exact:true}).click();
  await expect(form.getByLabel("Início")).toHaveValue(monday+"T11:00");
  await form.getByRole("button",{name:"Fechar formulário"}).click();
  await staff.selectOption("");await mobileService.selectOption("");
  await page.getByRole("button",{name:"Filtros da agenda"}).click();
  await page.locator(".ma-event").first().click();
  await expect(details).toContainText(clients[0]);
  await capture("agenda-mobile-detalhe");
  await details.getByRole("button",{name:"Fechar atendimento"}).click();
  await page.getByRole("button",{name:"Semana",exact:true}).click();
  await expect(page.locator(".ma-group")).toHaveCount(7);
  await capture("agenda-mobile-semana");
  await page.getByRole("button",{name:"Mês",exact:true}).click();
  await expect(page.locator(".ma-month-grid .ma-date").first()).toBeVisible();
  await capture("agenda-mobile-mes");
  for(const [width,height] of [[320,568],[360,800],[430,932],[768,900],[844,390]]){
    await page.setViewportSize({width,height});
    await expect(page.locator(".mobile-agenda")).toBeVisible();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
  }
  await page.setViewportSize({width:1366,height:768});
  console.log("Agenda semanal: posições e simultaneidade, duração, feriado, folga, domingo, pausa, exceção, filtros, horários de criação e detalhes verificados. Mobile diário, semanal, mensal e paisagem verificados.");
}
