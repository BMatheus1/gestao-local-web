import { expect } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { join } from "node:path";

// Isolated review account. The production build never imports this module.
const sampleDay = "2030-06-12";
export function seedAgenda(rows) {
  function add(collection,body) {
    const id = randomUUID();
    rows.push({id,collection,body,revision:rows.length+1});
    return id;
  }
  const clients = ["Marina Alves","Beatriz Lima","Camila de Oliveira Albuquerque e Vasconcelos"].map(name=>add("names",{kind:"client",name}));
  const services = ["Hidratação facial","Design de sobrancelhas","Avaliação personalizada e protocolo de cuidados para peles sensíveis"].map(name=>add("names",{kind:"service",name}));
  function booking(day,time,index,status="Confirmado") {
    add("bookings",{client:clients[index],service:services[index],start:day+"T"+time,name:["Hidratação facial","Design de sobrancelhas","Avaliação personalizada"][index],
      duration:30,amount:14500,paid:0,status,notes:"Preferência por atendimento pela manhã."});
  }
  booking(sampleDay,"09:00",0);
  booking(sampleDay,"11:30",1,"Agendado");
  booking("2030-06-10","14:00",1);
  booking("2030-06-11","08:00",0,"Concluído");
  for (let hour=7;hour<20;hour++) booking("2030-06-13",String(hour).padStart(2,"0")+":00",2);
}
export async function reviewAgenda(page,base,shots) {
  const button = (name, scope=page) => scope.getByRole("button",{name,exact:true});
  const detail=page.getByRole("dialog",{name:"Detalhes do atendimento",exact:true});
  const root=page.locator(".mobile-agenda");
  const sizes=[[320,568],[360,800],[390,844],[430,932],[768,1024],[844,390]];
  async function capture(name) {
    const clipped=await page.evaluate(()=>{
      const scope=document.querySelector("dialog[open]") || document.querySelector(".mobile-agenda");
      return [...scope.querySelectorAll("button,h1,h2,strong,dd,input,select,summary,.ma-event-body")].filter(el=>{
        const box=el.getBoundingClientRect();
        return box.width && (box.right>innerWidth+1 || box.left < -1 || (el.matches("button,strong,dd") && el.scrollWidth>el.clientWidth+2));
      }).map(el=>el.textContent.trim().slice(0,65));
    });
    expect(clipped,name).toEqual([]);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),name).toBe(true);
    if (shots) await page.screenshot({path:join(shots,name+".png"),animations:"disabled"});
  }
  await page.setViewportSize({width:390,height:844});
  await page.goto(base+"/agenda");
  await expect(button("Dia",root)).toHaveAttribute("aria-pressed","true");
  await expect(root.locator(".ma-date[aria-current=date]")).toHaveAttribute("aria-pressed","true");
  await button("Mês",root).click();
  await root.getByLabel("Selecionar mês e ano").fill("2030-01");
  await button("Período anterior",root).click();
  await expect(root.getByLabel("Selecionar mês e ano")).toHaveValue("2029-12");
  await button("Próximo período",root).click();
  await expect(root.getByLabel("Selecionar mês e ano")).toHaveValue("2030-01");
  await root.getByLabel("Selecionar mês e ano").fill("2030-06");
  await button("Mês",root).click();
  const selectDate = async day=>{
    const cell=root.locator('[data-date="'+day+'"]');
    if (await cell.getAttribute("aria-pressed")!=="true") await cell.click();
  };
  await selectDate(sampleDay);
  for (const [width,height] of sizes) {
    const size=width+"x"+height;
    await page.setViewportSize({width,height});
    await expect(page.getByRole("navigation",{name:"Navegação móvel"})).toBeVisible();
    for (const [label,file] of [["Dia","dia"],["Semana","semana"],["Mês","mes"]]) {
      await button(label,root).click();
      await page.evaluate(()=>window.scrollTo(0,0));
      await expect(root.locator(".ma-date[aria-pressed=true]")).toHaveAttribute("data-date",sampleDay);
      expect((await root.locator(".ma-date").first().boundingBox()).width).toBeGreaterThan(37);
      if (label==="Semana") await expect(root.locator(".ma-group")).toHaveCount(7);
      if (label==="Mês") await expect(root.locator(".ma-month-grid .ma-date").first()).toBeVisible();
      await capture(file+"-"+size);
    }
    await button("Dia",root).click();
    await root.locator(".ma-event").first().click();
    await expect(detail).toContainText("Saldo restante");
    await capture("detalhes-"+size);
    await button("Fechar atendimento",detail).click();
  }
  await page.setViewportSize({width:320,height:568});
  await selectDate("2030-06-13");
  await expect(root.locator(".ma-event")).toHaveCount(13);
  await capture("nomes-longos-dia-cheio");
  await selectDate("2030-06-14");
  await expect(root.locator(".ma-event")).toHaveCount(0);
  await capture("agenda-vazia");
  await page.setViewportSize({width:390,height:844});
  await button("Filtros da agenda",root).click();
  await expect(root.getByLabel("Serviço")).toBeVisible();
  await button("Filtros da agenda",root).click();
  await root.locator(".ma-date[aria-pressed=true]").click();
  const form=page.getByRole("dialog",{name:"Novo atendimento",exact:true});
  await expect(form.getByLabel("Início")).toHaveValue("2030-06-14T08:00");
  await form.getByLabel("Valor total").focus();
  await page.setViewportSize({width:390,height:360});
  await expect.poll(async () => {
    const box=await form.getByLabel("Valor total").boundingBox();
    return box && box.y >= 0 && box.y+box.height <= 360;
  }).toBe(true);
  await page.setViewportSize({width:390,height:844});
  await button("Fechar formulário",form).click();
  async function create(time) {
    await button(time,root).click();
    await expect(form.getByLabel("Início")).toHaveValue("2030-06-14T"+time);
    await form.getByLabel("Descrição").fill("Atendimento de validação");
    for (const [field,value] of [["Cliente","Marina Alves"],["Serviço","Hidratação facial"]]) {
      await button(field,form).click();
      await button(value,page.getByRole("dialog",{name:field,exact:true})).click();
    }
    await form.getByLabel("Valor total").fill("145,00");
    await button("Registrar operação",form).click();
    const event=root.locator(".ma-event").filter({hasText:time});
    await event.click();
    await expect(detail).toBeVisible();
  }
  await create("08:30");
  await detail.getByText("Editar atendimento",{exact:true}).click();
  await detail.getByLabel("Observações",{exact:true}).fill("Ajuste confirmado");
  await button("Salvar alterações",detail).click();
  await expect(detail.locator("dd").filter({hasText:"Ajuste confirmado"})).toBeVisible();
  await detail.getByText("Remarcar atendimento",{exact:true}).click();
  await detail.getByLabel("Novo horário").fill("2030-06-14T12:30");
  await button("Salvar novo horário",detail).click();
  await expect(detail.locator("dd").filter({hasText:"12:30"})).toBeVisible();
  await detail.getByText("Registrar pagamento",{exact:true}).click();
  await detail.getByLabel("Valor",{exact:true}).fill("45");
  await button("Salvar movimentação",detail).click();
  await expect(detail.locator(".module-facts")).toContainText("100,00");
  await expect(button("Excluir registro incorreto",detail)).toHaveCount(0);
  await button("Desmarcar atendimento",detail).click();
  await button("Cancelar atendimento",page.getByRole("dialog",{name:"Desmarcar atendimento",exact:true})).click();
  await expect(detail.locator(".badge-line")).toContainText("Cancelado");
  await expect(detail.locator(".module-facts")).toContainText(/Crédito disponível.*45,00/);
  await button("Fechar atendimento",detail).click();
  await expect(root.locator(".ma-event")).toHaveCount(0);
  await create("08:00");
  await button("Excluir registro incorreto",detail).click();
  await button("Confirmar exclusão",page.getByRole("dialog",{name:"Excluir registro incorreto",exact:true})).click();
  await expect(root.locator(".ma-event")).toHaveCount(0);
  await create("08:30");
  await button("Concluir atendimento",detail).click();
  await expect(detail.locator(".badge-line")).toContainText("Concluído");
  await button("Fechar atendimento",detail).click();
  await expect(root.locator(".ma-date[aria-pressed=true]")).toHaveAttribute("data-date","2030-06-14");
  await page.setViewportSize({width:1366,height:900});
  await expect(page.locator(".calendar")).toBeVisible();
  await expect(root).toHaveCount(0);
  console.log("Agenda mobile: 6 dimensões, 4 telas, dias vazio e cheio, contexto, criação, edição, remarcação, pagamento, crédito, conclusão e exclusão verificados.");
}
