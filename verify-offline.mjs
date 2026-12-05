import {chromium,expect} from '@playwright/test'
const browser=await chromium.launch({channel:'msedge'})
try{
 const context=await browser.newContext()
 const page=await context.newPage()
 await page.goto('http://127.0.0.1:46384/configuracoes')
 await expect(page).toHaveTitle('Gestão Local')
 await page.getByLabel('Nome do estabelecimento').fill('Teste offline')
 await page.getByRole('button',{name:'Salvar identidade'}).click()
 await expect(page.getByText('Identidade salva neste dispositivo.')).toBeVisible()
 await page.evaluate(()=>navigator.serviceWorker.ready.then(()=>true))
 await page.reload()
 await page.waitForFunction(()=>!!navigator.serviceWorker.controller)
 await context.setOffline(true)
 for(const width of [360,390,768,1024,1366,1920]){
  await page.setViewportSize({width,height:850})
  for(const name of ['Estoque','Vendas','Financeiro','Agenda']){
   const link=page.getByRole('link',{name,exact:true}); if(!await link.count())await page.getByRole('button',{name:'Mais',exact:true}).click(); await link.click()
   await expect(page.getByRole('heading',{name,exact:true,level:1})).toBeVisible()
   if(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1))throw Error('Largura excedida em '+name+' @ '+width)
  }
 }
 await page.reload()
 await expect(page.getByRole('heading',{name:'Agenda',level:1})).toBeVisible()
 await context.setOffline(false)
 console.log('Rotas de estoque, vendas, financeiro e agenda acessíveis offline nas seis larguras. Recarga offline aprovada.')
}finally{await browser.close()}
