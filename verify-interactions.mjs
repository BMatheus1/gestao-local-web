import { expect } from "@playwright/test";

export async function reviewInteractions(page, go, capture) {
  await page.setViewportSize({width:1366,height:820});
  await go("/agenda");
  await page.getByLabel("Data da agenda").fill("2027-02-08");
  await expect(page.locator(".week-event")).toHaveCount(8);
  await capture("agenda-semanal");
  if (!process.env.GL_BASELINE) await reviewMoves(page,capture);
  else {
    const source=page.locator(".week-event").filter({hasText:"Marina Gomes"});
    await source.dragTo(page.locator('.week-day[data-day="2027-02-09"] .week-free[data-time="10:00"]'),{sourcePosition:{x:8,y:6},targetPosition:{x:25,y:6}});
    await expect(page.getByLabel("Novo horário")).toBeVisible();
    await capture("apos-soltar-formulario-manual");
    await page.getByRole("button",{name:"Fechar atendimento"}).click();
    await page.getByRole("button",{name:"Mensal",exact:true}).click();await capture("agenda-mensal");
    await page.setViewportSize({width:390,height:844});await capture("agenda-mobile");
  }
  await page.setViewportSize({width:1366,height:820});
  await go("/clientes");
  await page.locator(".catalogue-search input").fill("Marina de teste");
  const history = page.locator(".directory-history").first();
  await history.locator("summary").first().click();
  await history.locator(".customer-profile").scrollIntoViewIfNeeded();
  await capture("ficha-cliente");
  await history.getByText("Atendimentos, compras e pagamentos",{exact:true}).click();
  await capture("ficha-expandida");
  if(!process.env.GL_BASELINE){
    await history.getByRole("link",{name:"Contratar pacote"}).click();
    await page.getByRole("button",{name:"Contratar",exact:true}).first().click();
    await capture("contratacao");
  }
  await go("/configuracoes?secao=appearance");
  await page.getByText("Cores avançadas",{exact:true}).click();
  await page.getByRole("button",{name:"Salvar identidade"}).scrollIntoViewIfNeeded();
  await capture("aparencia");
  await page.setViewportSize({width:390,height:844});
  await page.getByRole("button",{name:"Salvar identidade"}).scrollIntoViewIfNeeded();
  await capture("aparencia-mobile");
  if(process.env.GL_BASELINE) {
    for(const [width,height] of [[390,844],[1366,768]]){
      await page.setViewportSize({width,height}); await go("/agenda?novo=1");
      await expect(page.getByRole("dialog",{name:"Novo atendimento"})).toBeVisible();
      await capture("formulario-"+width);
    }
  }
  if (!process.env.GL_BASELINE) {
    const hex=page.getByLabel("Hexadecimal principal");
    await hex.fill("#XYZ");
    await expect(page.getByText("Use # seguido de seis dígitos hexadecimais.")).toBeVisible();
    expect(await hex.evaluate(el=>el.validity.valid)).toBe(false);
    await hex.fill("#584277");
    await expect(page.getByLabel("Cor principal",{exact:true})).toHaveValue("#584277");
    await page.getByRole("button",{name:"Restaurar cores da paleta"}).click();
    await expect(hex).toHaveValue("");
    const palettes=page.locator(".theme-grid button");
    const total=await palettes.count();
    for(let i=0;i<total;i++){
      await palettes.nth(i).click();
      await expect(palettes.nth(i)).toHaveAttribute("aria-pressed","true");
    }
    await page.getByRole("button",{name:"Cancelar prévia de cores"}).click();
  }
  if (!process.env.GL_BASELINE) await auditViews(page,go,capture);

}

async function reviewMoves(page,capture) {
  const client = "Marina Gomes";
  const event = page.locator(".week-event").filter({hasText:client});
  const column = day => page.locator('.week-day[data-day="2027-02-'+day+'"]');
  const undo = page.getByRole("button",{name:"Desfazer",exact:true});
  const feedback = page.locator(".move-feedback");
  async function drag(day,time,shot) {
    const source=await event.boundingBox();
    const dest=await column(day).boundingBox();
    const origin=await page.locator(".week-axis span").first().textContent();
    const minutes=value=>Number(value.slice(0,2))*60+Number(value.slice(3,5));
    const x=dest.x+dest.width/2,y=dest.y+(minutes(time)-minutes(origin))*66/60+4;
    await page.mouse.move(source.x+8,source.y+4);
    await page.mouse.down();
    await page.mouse.move(source.x+18,source.y+4,{steps:4});
    await page.mouse.move(x,y,{steps:10});
    await page.mouse.move(x+1,y);
    await expect(page.locator(".week-drop-preview")).toBeVisible();
    if(shot) await capture(shot);
    await page.mouse.up();
  }
  let commands=0;
  page.on("request",req=>{if(req.url().endsWith("/rpc/gl_reschedule"))commands++;});
  await drag("08","09:00");expect(commands).toBe(0);
  await page.context().setOffline(true);
  await drag("09","09:15","agenda-durante-arraste");
  await expect(feedback).toContainText("Aguardando sincronização");
  await expect(undo).toHaveCount(0);
  await page.context().setOffline(false);
  await expect(undo).toBeVisible({timeout:15000});
  await expect(column("09").locator(".week-event").filter({hasText:client})).toContainText("09:15");
  await capture("remarcacao-desfazer");
  await undo.click();
  await expect(feedback).toContainText("Horário restaurado");
  await drag("10","08:00","destino-invalido");
  const panel=page.getByRole("dialog",{name:"Mover atendimento"});
  await expect(panel).toContainText("Horário ocupado");
  await panel.getByRole("button",{name:"Voltar"}).click();
  await page.getByRole("button",{name:"Mensal",exact:true}).click();
  const monthEvent=page.locator('.calendar-cell[data-date="2027-02-08"] .calendar-event').filter({hasText:client});
  const day=page.locator('.calendar-cell[data-date="2027-02-10"]');
  await monthEvent.first().dragTo(day.getByRole("button",{name:/Selecionar/}));
  await expect(undo).toBeVisible({timeout:15000});
  await expect(day.locator(".calendar-event").filter({hasText:client})).toContainText("09:00");
  await capture("agenda-mensal-remarcada");
  await undo.click();
  await expect(feedback).toContainText("Horário restaurado");
  const occupied=page.locator('.calendar-cell[data-date="2027-02-15"]');
  await expect(occupied.locator(".calendar-event").filter({hasText:client})).toHaveCount(1);
  const data=await page.evaluateHandle(()=>new DataTransfer());
  await monthEvent.dispatchEvent("dragstart",{dataTransfer:data});
  await occupied.dispatchEvent("dragover",{dataTransfer:data});
  await occupied.dispatchEvent("drop",{dataTransfer:data});
  await data.dispose();
  await expect(panel).toContainText("Horário ocupado");await capture("conflito-mensal");
  await panel.locator(".move-slots button").first().click();
  await expect(undo).toBeVisible();await undo.click();
  await expect(feedback).toContainText("Horário restaurado");
  await page.setViewportSize({width:390,height:844});
  const grip=page.getByRole("button",{name:/Mover atendimento de Marina/});
  await expect(grip).toBeVisible();
  await grip.focus();await page.keyboard.press("Enter");
  await expect(panel).toBeVisible();await capture("mover-mobile");
  await panel.getByRole("button",{name:"Voltar"}).click();
  await grip.scrollIntoViewIfNeeded();
  const source=await grip.boundingBox(), target=await page.locator('.ma-date[data-date="2027-02-09"]').boundingBox();
  const device=await page.context().newCDPSession(page);
  await device.send("Emulation.setTouchEmulationEnabled",{enabled:true});
  const touch=(type,x,y)=>device.send("Input.dispatchTouchEvent",{type,touchPoints:type==="touchEnd"?[]:[{x,y}]});
  await touch("touchStart",source.x+source.width/2,source.y+source.height/2);
  await expect(page.locator(".ma-moving")).toBeVisible();
  await touch("touchMove",target.x+target.width/2,target.y+target.height/2);
  await capture("movimento-por-toque");
  await touch("touchEnd");
  await expect(undo).toBeVisible({timeout:15000});await undo.click();
  await expect(feedback).toContainText("Horário restaurado");
  for (const name of ["Semana","Mês"]) {
    await page.getByRole("button",{name,exact:true}).click();
    const source=grip.first();await source.scrollIntoViewIfNeeded();
    await source.click();
    await expect(panel).toBeVisible();
    await panel.getByRole("button",{name:"Voltar"}).click();
  }
  await page.getByRole("button",{name:"Dia",exact:true}).click();
  await device.detach();
  // Exercise a conflict arriving from another device after the local preview.
  await page.route("**/rest/v1/rpc/gl_reschedule",r=>r.fulfill({status:409,json:{code:"40001",message:"Conflito de revisão"}}),{times:1});
  await grip.click();
  await panel.getByLabel("Data e horário").fill("2027-02-09T09:15");
  await panel.getByRole("button",{name:"Mover atendimento",exact:true}).click();
  await expect(feedback).toContainText("Conflito de revisão");
  await expect(grip).toBeVisible();
  await expect(undo).toHaveCount(0);
  page.once("dialog",dialog=>dialog.accept());
  await page.getByRole("button",{name:"Manter versão remota"}).click();
}

async function auditViews(page,go,capture) {
  const sizes=[[320,568],[360,800],[390,844],[430,932],[768,1024],[844,390],[1024,600],[1280,720],[1366,768],[1440,900],[1920,1080]];
  const problems=[];
  async function inspect(path,width) {
    const issues=await page.evaluate(()=>{
      const visible=e=>e.getClientRects().length && getComputedStyle(e).visibility!=="hidden";
      const result=[];
      if(document.documentElement.scrollWidth>innerWidth+1)result.push("Rolagem horizontal");
      for(const el of document.querySelectorAll("dialog[open],input:not([type=hidden]),select,textarea")) {
        if(!visible(el) || el.closest("[hidden]") || el.offsetWidth<4)continue;
        const box=el.getBoundingClientRect();
        if(box.width>innerWidth+1)result.push("Largura excessiva: "+(el.name || el.tagName));
      }
      for(const a of document.querySelectorAll("main a[href]")){
        if(!visible(a)||a.closest("nav")||!/^Agendar |^Contratar |^Consultar |^Revisar no WhatsApp|^Ver pagamentos/.test(a.textContent.trim()))continue;
        if(!a.className && !a.closest("button"))result.push("Ação sem estilo: "+a.textContent);
      }
      for(const s of document.querySelectorAll(".customer-profile summary,.color-advanced summary")) {
        if(visible(s) && s.getBoundingClientRect().height>65 && s.textContent.length<40)result.push("Seção desproporcional: "+s.textContent);
      }
      return result;
    });
    problems.push(...issues.map(i=>path+" @"+width+" "+i));
  }
  for(const path of ["/agenda","/clientes","/servicos","/estoque","/financeiro","/vendas","/configuracoes?secao=appearance","/configuracoes?secao=features","/","/servicos?oferta=package","/servicos?oferta=combo"]){
    await go(path);
    for(const [width,height] of sizes){
      await page.setViewportSize({width,height});await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
      await inspect(path,width);
    }
    for(const summary of await page.locator("main details:not([open]) > summary:visible").all()){
      if(!await summary.isVisible())continue;
      await summary.evaluate(s=>{s.parentElement.open=true;});
    }
    await inspect(path+" expandido",1920);
  }
  for(const [width,height] of [[390,844],[1366,768]]){
    await page.setViewportSize({width,height});
    await go("/agenda?novo=1");
    await expect(page.getByRole("dialog",{name:"Novo atendimento"})).toBeVisible();
    await inspect("Formulário de atendimento",width);
    await capture("formulario-"+width);
  }
  expect(problems).toEqual([]);
}
