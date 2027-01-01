/* v3.0.0 - Render base sin duplicar motores financieros ni Historial. */
import { $, fmtMoney, safeFloat, SOURCE_KINDS, COMPENSATIONS, TRANSPORT_MODES, CAPABILITIES } from './01_consts_utils.js';
import { getState, getCapabilities, saldoFondoFuente, costoProducto } from './02_data.js';
import { metricasFuente, resumenPeriodoFuente, resumenGlobal, resumenNegocio } from './04_charts.js';

export const Modal={
  show(title,fields,onConfirm,{confirmLabel='Guardar',description=''}={}){
    const modal=$('appModal'),body=$('modalBody'),titleEl=$('modalTitle'),ok=$('modalConfirm'),cancel=$('modalCancel');if(!modal||!body||!titleEl||!ok||!cancel)return;
    const opener=document.activeElement;
    modal.setAttribute('role','dialog');modal.setAttribute('aria-modal','true');modal.setAttribute('aria-labelledby','modalTitle');
    titleEl.textContent=title;ok.textContent=confirmLabel;body.replaceChildren();
    if(description){const p=document.createElement('p');p.style.cssText='font-size:.88rem;color:var(--text-sec);margin:0 0 10px';p.textContent=description;body.append(p);}
    let firstInput=null;
    for(const f of fields){
      const wrap=document.createElement('div'),label=document.createElement('label'),fieldId=`modalField-${String(f.key||'field').replace(/[^a-zA-Z0-9_-]/g,'')}`;
      label.textContent=f.label;label.htmlFor=fieldId;label.style.cssText='display:block;font-size:.8rem;color:#666;margin-top:7px';
      const input=document.createElement(f.type==='select'?'select':'input');
      input.id=fieldId;input.className='input-control';input.dataset.k=f.key;
      if(f.type==='select')(f.options||[]).forEach(o=>input.add(new Option(o.txt??o.text??o.val??o.value,o.val??o.value??'')));
      else{
        input.type=f.type||'text';
        if(f.placeholder)input.placeholder=f.placeholder;
        if(input.type==='number'){input.inputMode='decimal';input.step=f.step??'any';}
        if(f.min!==undefined)input.min=String(f.min);
        if(f.max!==undefined)input.max=String(f.max);
        if(f.required)input.required=true;
      }
      if(f.value!==undefined)input.value=f.value;
      if(!firstInput)firstInput=input;
      wrap.append(label,input);body.append(wrap);
    }
    const errEl=document.createElement('p');errEl.id='modalError';errEl.className='quick-entry-error';errEl.setAttribute('role','alert');errEl.style.marginTop='10px';
    body.append(errEl);
    const close=()=>{
      modal.style.display='none';
      ok.textContent='Guardar';
      document.removeEventListener('keydown',onKeyDown);
      if(opener&&typeof opener.focus==='function')opener.focus();
    };
    const onKeyDown=e=>{if(e.key==='Escape'){e.preventDefault();close();}};
    document.addEventListener('keydown',onKeyDown);
    ok.onclick=()=>{
      errEl.textContent='';
      const values={};body.querySelectorAll('.input-control').forEach(el=>values[el.dataset.k]=el.value);
      const result=onConfirm(values);
      if(typeof result==='string'&&result){errEl.textContent=result;return;}
      if(result===false)return;
      close();
    };
    cancel.onclick=close;
    modal.style.display='flex';
    (firstInput||ok).focus?.();
  },
  confirm(title,message,onConfirm,{confirmLabel='Confirmar'}={}){
    this.show(title,[],()=>onConfirm(),{confirmLabel,description:message});
  }
};

const sourceIcon=s=>SOURCE_KINDS[s?.kind]?.icon||'💰';
const sourceKind=s=>SOURCE_KINDS[s?.kind]?.label||'Ingreso';
const compensationLabel=s=>COMPENSATIONS[s?.compensation]?.label||s?.compensation||'Variable';
const personalSources=s=>(s.workSources||[]).filter(x=>x.active!==false&&x.status!=='ended'&&x.status!=='paused');
const fixedPaySource=s=>['daily','weekly','biweekly','monthly'].includes(s.compensation);

export function renderIndex(){
  const s=getState(),sources=personalSources(s);
  if($('panelGreeting'))$('panelGreeting').textContent=s.profile.displayName?`Hola, ${s.profile.displayName}`:'Tu situación financiera';
  const zone=$('sourceSummaryZone');if(zone)zone.innerHTML=sources.length?sources.map(src=>{
    if(src.kind==='employment'){const r=resumenPeriodoFuente(s,src.id)||{};return `<section class="card"><strong>${sourceIcon(src)} ${src.name}</strong><small style="display:block;color:var(--text-sec);margin:4px 0">${sourceKind(src)} · ${compensationLabel(src)}</small><div style="font-size:1.15rem;font-weight:800">${r.jornadas||0} jornadas · ${(r.horas||0).toFixed(1)} h</div><small>Recibido este mes ${fmtMoney(r.receivedMonth)} · ${r.pagado?'Período cubierto':'Período pendiente'}</small></section>`;}
    const m=metricasFuente(s,src.id,{days:7}),value=src.kind==='business'?resumenNegocio(s).ingresos:m.ingresos;return `<section class="card"><strong>${sourceIcon(src)} ${src.name}</strong><small style="display:block;color:var(--text-sec);margin:4px 0">${sourceKind(src)} · ${compensationLabel(src)}</small><div style="font-size:1.15rem;font-weight:800">${fmtMoney(value)}</div><small>${m.horas>0?`${m.horas.toFixed(1)} h · ${m.km.toFixed(0)} km`:src.kind==='business'?'Ventas registradas':'Sin actividad reciente'}</small></section>`;
  }).join(''):'<section class="card"><strong>Agrega una fuente de ingreso</strong><p style="font-size:.85rem;color:var(--text-sec);margin-top:5px">La app se adapta cuando le dices cómo trabajas.</p><a href="onboarding.html?edit=1" class="btn btn-primary" style="display:block;text-align:center;text-decoration:none;margin-top:10px">Configurar</a></section>';

  const today=$('todayActivityZone');if(today){
    const now=new Date().toDateString(),turns=(s.turnos||[]).filter(t=>new Date(t.fecha).toDateString()===now);
    const turnKeys=new Set(turns.filter(t=>t.ganancia!==null&&t.ganancia!==undefined).map(t=>`${t.fecha}|${t.sourceId||''}`));
    const items=[];
    for(const t of turns){
      const src=(s.workSources||[]).find(x=>x.id===t.sourceId);
      items.push({at:new Date(t.fecha).getTime(),html:`<li><span>${sourceIcon(src)} ${src?.name||'Actividad'}</span><strong>${safeFloat(t.duracionHoras).toFixed(1)} h${safeFloat(t.kmRecorrido)>0?` · ${safeFloat(t.kmRecorrido).toFixed(0)} km`:''}${t.ganancia!==null&&t.ganancia!==undefined?` · ${fmtMoney(t.ganancia)}`:''}</strong></li>`});
    }
    for(const m of s.movimientos||[]){
      if(m.voided||m.categoria==='Sistema'||m.movementKind==='reconciliation'||m.goalTransfer||m.legacySavingsTransfer)continue;
      if(new Date(m.fecha).toDateString()!==now)continue;
      if(m.tipo==='ingreso'&&turnKeys.has(`${m.fecha}|${m.sourceId||''}`))continue;
      const icon=m.tipo==='transferencia'?'⇄':m.tipo==='ingreso'?'💵':'💸';
      const val=m.tipo==='transferencia'?`⇄ ${fmtMoney(m.monto)}`:`${m.tipo==='ingreso'?'+':'-'}${fmtMoney(m.monto)}`;
      items.push({at:new Date(m.fecha).getTime(),html:`<li><span>${icon} ${m.desc||'Movimiento'}</span><strong>${val}</strong></li>`});
    }
    for(const c of (s.cargasCombustible||[]).filter(x=>x.pagador==='empresa'&&new Date(x.fecha).toDateString()===now)){
      items.push({at:new Date(c.fecha).getTime(),html:`<li><span>⛽ Combustible empresa</span><strong>${safeFloat(c.litros).toFixed(1)} L · ${fmtMoney(c.costo)}</strong></li>`});
    }
    items.sort((a,b)=>b.at-a.at);
    today.innerHTML=items.length?items.slice(0,8).map(x=>x.html).join(''):'<li><span>Sin actividad registrada hoy</span><strong>—</strong></li>';
  }

  const alerts=$('panelAlerts');if(alerts){const debt=(s.deudas||[]).filter(d=>safeFloat(d.saldo)>0).reduce((a,d)=>a+safeFloat(d.saldo),0),active=s.activeActivity?(s.workSources||[]).find(x=>x.id===s.activeActivity.sourceId):null,items=[];if(active)items.push(`🟢 Actividad en curso: <strong>${active.name}</strong>`);if(debt>0)items.push(`💳 Deuda pendiente total: <strong>${fmtMoney(debt)}</strong>`);if(!items.length)items.push('✅ Sin alertas importantes por ahora.');alerts.innerHTML=items.map(x=>`<div style="padding:5px 0">${x}</div>`).join('');}
}

export function renderDashboardContext(){}

/* Accounts se renderiza una sola vez en platform_ui; aquí sólo vive el total de Wallet. */
export function renderWallet(){if(!$('valWallet'))return;const summary=resumenGlobal(getState());$('valWallet').innerHTML=`<div style="font-size:.8rem;opacity:.8">PATRIMONIO PERSONAL</div><div style="font-size:2rem;font-weight:bold">${fmtMoney(summary.saldo)}</div>`;}

/* Historial canónico vive en platform_ui para incluir movimientos, transferencias, jornadas y fondos de tercero. */
export function renderHistorial(){}

export function renderStats(){
  if(!$('statsSources'))return;const s=getState(),sources=personalSources(s),global=resumenGlobal(s);
  $('statsGeneral').innerHTML=`<div class="grid-2"><div><small>Ingresos</small><strong style="display:block">${fmtMoney(global.ingresos)}</strong></div><div><small>Gastos</small><strong style="display:block">${fmtMoney(global.gastos)}</strong></div></div>`;
  $('statsSources').innerHTML=sources.length?sources.map(src=>{const m=metricasFuente(s,src.id,{days:30}),period=resumenPeriodoFuente(s,src.id);let body='';if(src.kind==='employment')body=`${period?.jornadas||0} jornadas · ${(period?.horas||0).toFixed(1)} h · ${period?.pagado?fmtMoney(period.pago):'pago pendiente'}`;else if(src.kind==='business'){const b=resumenNegocio(s);body=`Ventas ${fmtMoney(b.ingresos)} · costos ${fmtMoney(b.costos)} · margen ${fmtMoney(b.margen)}`;}else body=`${fmtMoney(m.ingresos)} · ${m.horas.toFixed(1)} h${m.ingresoHora>0?` · ${fmtMoney(m.ingresoHora)}/h`:''}${m.ingresoKm>0?` · ${fmtMoney(m.ingresoKm)}/km`:''}`;return `<section class="card"><strong>${sourceIcon(src)} ${src.name}</strong><small style="display:block;color:var(--text-sec);margin-top:6px">${body}</small></section>`;}).join(''):'<section class="card">Configura una fuente de ingreso para obtener métricas específicas.</section>';
  const business=$('statsBusiness');if(business){const b=resumenNegocio(s);business.classList.toggle('hidden',!getCapabilities().has(CAPABILITIES.BUSINESS));business.innerHTML=`<h2>🏪 Negocio</h2><div class="grid-2"><div>Ventas<br><strong>${fmtMoney(b.ingresos)}</strong></div><div>Margen estimado<br><strong>${fmtMoney(b.margen)}</strong></div></div>`;}
}

export function renderAdmin(){
  if(!$('activitySourceZone'))return;const s=getState(),sources=personalSources(s),caps=getCapabilities(),active=s.activeActivity?(s.workSources||[]).find(x=>x.id===s.activeActivity.sourceId):null;
  if($('activityStatus'))$('activityStatus').innerHTML=active?`<strong style="color:#16a34a">🟢 ${active.name}</strong>`:'Sin actividad en curso';
  $('activitySourceZone').innerHTML=!active?sources.filter(x=>x.trackTime).map(src=>`<button class="btn btn-success" style="margin-top:8px" data-action="start-source" data-id="${src.id}">${sourceIcon(src)} Iniciar ${src.name}</button>`).join('')||'<small>No tienes fuentes con seguimiento de jornada.</small>':`<button class="btn btn-danger" data-action="finish-source" data-id="${active.id}">⏹ Finalizar ${active.name}</button>`;

  const pay=$('sourcePaymentZone');if(pay){const fixed=sources.filter(fixedPaySource);pay.parentElement.classList.toggle('hidden',!fixed.length);pay.innerHTML=fixed.map(src=>{const r=resumenPeriodoFuente(s,src.id);return `<div style="padding:8px 0;border-bottom:1px solid #e2e8f0"><div style="display:flex;justify-content:space-between;gap:8px;align-items:center"><span><strong>${sourceIcon(src)} ${src.name}</strong><br><small>${compensationLabel(src)} · ${r?.pagado?'registrado':'pendiente'}</small></span><button class="btn ${r?.pagado?'btn-outline':'btn-primary'}" style="width:auto" data-action="pay-source" data-id="${src.id}" ${r?.pagado?'disabled':''}>${r?.pagado?'✓ Cobrado':'Registrar pago'}</button></div>${s.movimientos.some(m=>m.sourceId===src.id&&m.paymentKind==='source_period')?`<button class="btn btn-outline" style="margin-top:6px" data-action="correct-income-period" data-id="${src.id}">Corregir período de un cobro</button>`:''}</div>`;}).join('');}

  const fuelCard=$('fuelCard');if(fuelCard){fuelCard.classList.toggle('hidden',!caps.has(CAPABILITIES.FUEL));const company=sources.find(x=>x.fuelPayer==='company'),fuel=company?saldoFondoFuente(company.id):null;if($('fuelFundSummary'))$('fuelFundSummary').innerHTML=company?`<strong>${company.name}</strong> · fondo disponible ${fmtMoney(fuel.disponible)}<br><small>Depositado ${fmtMoney(fuel.depositado)} · usado ${fmtMoney(fuel.utilizado)}</small>`:'<small>El combustible se paga desde tu cuenta personal.</small>';if($('btnCompanyFund'))$('btnCompanyFund').classList.toggle('hidden',!company);}
  if($('kmActual'))$('kmActual').textContent=`${s.parametros.ultimoKM} km`;if($('transportCard'))$('transportCard').classList.toggle('hidden',!caps.has(CAPABILITIES.TRANSPORT));if($('transportLabel'))$('transportLabel').textContent=TRANSPORT_MODES[s.profile.transportMode]?.label||'Sin transporte';

  const activeDebts=(s.deudas||[]).filter(d=>!d.archived&&d.active!==false&&safeFloat(d.saldo)>0);
  const ul=$('listaDeudasAdmin');if(ul)ul.innerHTML=activeDebts.map(d=>{
    const hasPayments=(s.movimientos||[]).some(m=>m.debtId===d.id&&m.tipo==='gasto'&&!m.voided);
    return `<li style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap"><span>${d.desc}<small style="display:block;color:var(--text-sec)">Cuota ${fmtMoney(Math.min(safeFloat(d.montoCuota),safeFloat(d.saldo)))} · ${d.frecuencia||'Mensual'}</small></span><span style="display:flex;align-items:center;gap:6px"><strong>${fmtMoney(d.saldo)}</strong><button type="button" class="btn btn-outline" style="width:auto;padding:3px 7px;font-size:.75rem" data-action="edit-debt" data-id="${d.id}">Editar</button>${hasPayments?`<button type="button" class="btn btn-outline" style="width:auto;padding:3px 7px;font-size:.75rem" data-action="archive-debt" data-id="${d.id}">Archivar</button>`:`<button type="button" class="btn btn-outline" style="width:auto;padding:3px 7px;font-size:.75rem" data-action="delete-debt" data-id="${d.id}">Eliminar</button>`}</span></li>`;
  }).join('')||'<li style="text-align:center;color:var(--text-sec)">Sin deudas registradas</li>';
  const sel=$('abonoDeudaSelect');if(sel){sel.innerHTML='<option value="">Seleccionar...</option>';activeDebts.forEach(d=>sel.add(new Option(`${d.desc} (${fmtMoney(Math.min(safeFloat(d.montoCuota),safeFloat(d.saldo)))})`,d.id)));}

  const business=$('businessZone');if(business){const enabled=caps.has(CAPABILITIES.BUSINESS);business.parentElement.classList.toggle('hidden',!enabled);if(enabled){const ingredients=s.business.ingredients||[],products=s.business.products||[];const ingredientList=ingredients.length?`<div style="margin-top:12px"><strong>Ingredientes / insumos</strong>${ingredients.map(i=>`<div style="display:flex;justify-content:space-between;gap:8px;align-items:center;padding:7px 0;border-bottom:1px solid #e2e8f0"><span>${i.name}<br><small>${fmtMoney(i.costPerUnit)} / ${i.unit}</small></span><button class="btn btn-outline" style="width:auto" data-action="update-ingredient" data-id="${i.id}">Actualizar costo</button></div>`).join('')}</div>`:'<small style="display:block;margin-top:10px;color:var(--text-sec)">Agrega ingredientes para empezar a costear recetas.</small>';const productList=products.length?`<div style="margin-top:14px"><strong>Productos</strong>${products.map(p=>`<div style="padding:8px 0;border-bottom:1px solid #e2e8f0"><strong>${p.name}</strong><br><small>Costo ${fmtMoney(costoProducto(p.id))} · venta ${fmtMoney(p.salePrice)} · margen ${fmtMoney(safeFloat(p.salePrice)-costoProducto(p.id))}</small><div class="grid-2" style="margin-top:6px"><button class="btn btn-outline" data-action="recipe-item" data-id="${p.id}">Receta</button><button class="btn btn-success" data-action="sale-product" data-id="${p.id}">Venta</button></div></div>`).join('')}</div>`:'<small style="display:block;margin-top:10px;color:var(--text-sec)">Crea productos y recetas para calcular costos y margen automáticamente.</small>';business.innerHTML=`<div class="grid-2"><button class="btn btn-outline" data-action="new-ingredient">+ Ingrediente</button><button class="btn btn-primary" data-action="new-product">+ Producto</button></div>${ingredientList}${productList}`;}}
}
