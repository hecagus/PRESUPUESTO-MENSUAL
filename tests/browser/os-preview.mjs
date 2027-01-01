import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import path from 'node:path';
const origin=process.env.ISOLATED_PREVIEW_URL?.replace(/\/$/,'')||'http://127.0.0.1:'+String(process.env.PORT||8769);
const server=process.env.ISOLATED_PREVIEW_URL||process.env.EXTERNAL_PREVIEW_SERVER?null:spawn(process.execPath,['scripts/serve-preview.mjs'],{stdio:'inherit'});
let browser;
try{
  for(let i=0;i<30;i++){try{if((await fetch(origin+'/sw.js')).ok)break;}catch{}await new Promise(r=>setTimeout(r,200));}
  const swResponse=await fetch(origin+'/sw.js');
  assert.equal(swResponse.headers.get('service-worker-allowed'),'/');assert.match(swResponse.headers.get('cache-control'),/no-store/);
  assert.match((await (await fetch(origin+'/js/firebase-config.js')).text()),/enabled:false/);
  const manifest=await (await fetch(origin+'/manifest.webmanifest')).json();assert.match(manifest.name,/Preview/);
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox','--disable-dev-shm-usage']});
  for(const width of [320,360,412]){
    const context=await browser.newContext({viewport:{width,height:800},deviceScaleFactor:1,isMobile:true,hasTouch:true,serviceWorkers:'allow',timezoneId:'America/Mexico_City'});
    const requests=[],errors=[];
    context.on('request',r=>{if(!r.url().startsWith(origin+'/')&&!r.url().startsWith('blob:')&&!r.url().startsWith('data:'))requests.push(r.url());});
    await context.addInitScript(()=>{
      if(localStorage.getItem('moto_finanzas_vFinal'))return;
      localStorage.setItem('moto_finanzas_vFinal',JSON.stringify({profile:{onboarded:true,displayName:'Sintético',transportMode:'none'},workSources:[{id:'job',name:'Trabajo ficticio',kind:'gig',compensation:'per_shift',active:true,trackDistance:false,fuelPayer:'company',fundAccountId:'fund'}],accounts:[{id:'acct-personal',name:'Caja ficticia',type:'cash',ownership:'personal',active:true},{id:'bank',name:'Banco ficticio',type:'bank',ownership:'personal',active:true},{id:'fund',name:'Fondo ficticio',type:'third_party',ownership:'third_party',active:true}],movimientos:[],turnos:[],deudas:[],wallet:{saldo:0,sobres:[]},parametros:{}}));
    });
    const page=await context.newPage();page.on('pageerror',e=>errors.push(String(e)));
    const state=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('moto_finanzas_vFinal')));
    const go=async href=>{
      await page.goto(origin+'/'+href);await page.locator('.bottom-nav a').first().waitFor();
      const sizes=await page.evaluate(()=>({width:innerWidth,scroll:document.documentElement.scrollWidth}));
      assert.ok(sizes.scroll<=sizes.width+1,href+JSON.stringify(sizes));
      assert.equal(await page.locator('.bottom-nav a').count(),5);
    };
    await go('goals.html');await page.locator('#goalTitle').fill('Estudio sintético');await page.locator('#goalTarget').fill('3');await page.getByRole('button',{name:'Guardar meta'}).click();
    assert.match(await page.locator('#rumboGoals').innerText(),/0 de 3/);
    await go('hoy.html');await page.locator('#rumboStartNow').click();
    assert.equal((await state()).rumbo.items[0].state,'active');
    await page.reload();await page.getByRole('button',{name:'Finalizar',exact:true}).click();
    assert.equal((await state()).rumbo.items[0].state,'done');
    await page.locator('#rumboKind').selectOption('exercise');await page.getByRole('button',{name:'Añadir actividad'}).click();
    await page.getByRole('button',{name:'Posponer 15 min'}).click();assert.ok((await state()).rumbo.items[1].remindAt>Date.now());
    await page.getByRole('button',{name:'Omitir',exact:true}).click();assert.equal((await state()).rumbo.items[1].state,'skipped');
    assert.equal((await state()).movimientos.length,0);
    await go('goals.html');assert.match(await page.locator('#rumboGoals').innerText(),/1 de 3/);assert.equal((await state()).movimientos.length,0);
    await go('finanzas.html');for(const href of ['ingresos','gastos','home','wallet','deudas','admin','capturas'])assert.ok(await page.locator(`a[href="${href}.html"]`).count());
    await go('ingresos.html');await page.locator('[data-quick-action="income"]').last().click();await page.locator('#quickAmount').fill('100');await page.locator('#quickDescription').fill('Ingreso sintético');
    await page.locator('.quick-entry-dialog form').evaluate(f=>{f.requestSubmit();f.requestSubmit();});await page.locator('#tablaBody .history-row').waitFor();assert.equal((await state()).movimientos.length,1);
    await go('gastos.html');await page.locator('[data-quick-action="expense"]').last().click();await page.locator('#quickAmount').fill('20');await page.locator('#quickDescription').fill('Gasto sintético');await page.locator('.quick-entry-dialog form').evaluate(f=>{f.requestSubmit();f.requestSubmit();});await page.locator('#tablaBody .history-row').waitFor();assert.equal((await state()).movimientos.length,2);
    await go('deudas.html');await page.locator('#btnDeudaNueva').click();await page.locator('[data-k="d"]').fill('Deuda sintética');await page.locator('[data-k="t"]').fill('40');await page.locator('[data-k="c"]').fill('10');await page.locator('#modalConfirm').click();
    assert.match(await page.locator('#listaDeudasAdmin').innerText(),/40\.00/);await page.locator('#abonoDeudaSelect').selectOption((await state()).deudas[0].id);page.once('dialog',d=>d.accept());await page.locator('#btnAbonoCuota').click();assert.equal((await state()).movimientos.length,3);assert.match(await page.locator('#listaDeudasAdmin').innerText(),/30\.00/);
    await go('wallet.html');assert.match(await page.locator('#valWallet').innerText(),/70\.00/);
    await go('historial.html');assert.equal(await page.locator('#tablaBody .history-row').count(),3);
    await go('admin.html');assert.equal(await page.locator('#btnDeudaNueva').count(),0);
    // actual restore modal, same synthetic snapshot, no double count
    const backup=JSON.stringify(await state());await page.locator('#btnRestoreBackup').click();await page.locator('[data-k="j"]').fill(backup);page.once('dialog',d=>d.accept());await page.locator('#modalConfirm').click();assert.equal((await state()).movimientos.length,3);assert.equal((await state()).rumbo.items.length,2);
    await go('home.html');await go('capturas.html');
    if(width===360){
      // OCR in fully integrated preview including CSP and SW, no mocked modules.
      for(const kind of ['shift','earning','deposit','balance']){
        await page.locator('#captureFile').setInputFiles(path.resolve('tests/fixtures/captures/'+kind+'.png'));
        await page.locator('#captureForm').waitFor({state:'visible',timeout:90000});assert.equal(await page.locator('#captureKind').inputValue(),kind);
        if(kind==='balance'){
          const date=await page.evaluate(()=>{const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');});
          await page.locator('#captureDate').fill(date);
        }
        if(kind==='earning'||kind==='deposit')await page.locator('[name=received]').check();
        await page.getByRole('button',{name:'Revisar antes de registrar'}).click();await page.locator('#capturePreview').waitFor({state:'visible'});
        await page.getByRole('button',{name:'Confirmar registro',exact:true}).click();await page.getByText('Registrado una sola vez.',{exact:false}).waitFor();
      }
      assert.equal((await state()).captureRegistry.length,4);console.log('OCR integrado: 4/4 capturas confirmadas');
    }
    // Real service worker intercepts offline requests; OCR shell is present too.
    await page.evaluate(()=>navigator.serviceWorker.ready);await page.waitForFunction(()=>!!navigator.serviceWorker.controller);
    await context.setOffline(true);await go('hoy.html');assert.match(await page.locator('#rumboHistory').innerText(),/Terminada/);
    await page.locator('#rumboStartNow').click();assert.equal((await state()).rumbo.items.length,3);
    await page.reload();await page.getByRole('button',{name:'Finalizar',exact:true}).click();
    await go('goals.html');assert.match(await page.locator('#rumboGoals').innerText(),/de 3/);
    await go('ingresos.html');assert.match(await page.locator('#tablaBody').innerText(),/Ingreso sintético/);
    await go('gastos.html');assert.match(await page.locator('#tablaBody').innerText(),/Gasto sintético/);
    await context.setOffline(false);await go('hoy.html');assert.equal((await state()).rumbo.items.filter(x=>x.state==='done').length,2);
    assert.deepEqual(errors,[]);assert.deepEqual(requests,[]);
    console.log(`${width}px PASS, navegación; agenda y metas; 3 movimientos canónicos antes de captura; restore y SW offline; 0 JS y 0 red externa`);
    await context.close();
  }
}finally{await browser?.close();server?.kill();}
