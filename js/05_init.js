/* v3.0.0 - Orquestador único de UI, dominio, PWA y sincronización. */
import { $, APP_VERSION, COMPENSATIONS, uuid } from './01_consts_utils.js';
import * as Data from './02_data.js';
import { Modal, renderIndex, renderWallet, renderStats, renderAdmin, renderDebts } from './03_render.js';
import { initSync, notifyLocalChange, getBudgetScope } from './07_sync.js';
import { initPWA, promptInstall, canPromptInstall } from './08_pwa.js';
import { ensureSavingsGoals } from './11_savings_goals.js';
import { renderSavingsGoalsUI, initSavingsGoalEvents } from './12_savings_ui.js';
import { ensureFinancialLife } from './21_financial_life_v27.js';
import { renderFinancialPositionPanel, renderCalendarPreview, renderCalendarPage, initCalendarEvents } from './14_calendar_ui.js';
import { renderOperatingCosts, initOperatingCostEvents } from './ui/operating-costs.js';
import { showFuelModal } from './ui/fuel.js';
import {showSourcePayment,showIncomePeriodCorrection} from './ui/source-payments.js';
import { runAutomationEngine } from './17_automation_engine.js';
import { ensureFinancialPlatform, renderFinancialPlatform, initFinancialPlatformEvents } from './19_platform_ui.js';
import { renderHome, initHomeEvents } from './22_home_ui.js';
import { renderActivityInsights } from './25_activity_insights.js';
import { initFinancialIntelligence,renderFinancialIntelligence } from './32_financial_intelligence_ui.js';
import { initExperienceUI } from './ui/quick-entry.js';
import { initHistoryFilters } from './ui/history-filters.js';
import { showFinancialAudit } from './30_financial_audit_ui.js';
import { initRumboToday,renderRumboToday } from './ui/rumbo-today.js';
import { initRumboGoals,renderRumboGoals } from './ui/rumbo-goals.js';
import { renderOSNavigation } from './ui/os-navigation.js';
import { createRumboNotifications } from './ui/rumbo-notifications.js';
import { createNativeRumboNotifications } from './ui/rumbo-native-notifications.js';
import { initCaptures } from './ui/captures.js';

/* El bootstrap del <head> captura lo más temprano posible; esto enlaza el resto del ciclo PWA. */
initPWA();

function renderBottomNav(){renderOSNavigation();}

const refresh=()=>{
  const page=document.body.dataset.page;
  if(page==='hoy'){renderRumboToday();return;}
  if(page==='goals'){renderRumboGoals();return;}
  if(page==='index'){renderIndex();renderFinancialPositionPanel();renderCalendarPreview();}
  else if(page==='home')renderHome();
  else if(page==='wallet')renderWallet();
  else if(page==='stats')renderStats();
  else if(page==='admin'){renderAdmin();renderActivityInsights();renderOperatingCosts();}
  else if(page==='deudas')renderDebts();
  else if(page==='calendar')renderCalendarPage();
  else if(page==='inteligencia')renderFinancialIntelligence();
  /* Historial y extensiones financieras tienen un solo renderer canónico en platform_ui. */
  renderSavingsGoalsUI();renderFinancialPlatform();
};

const ERROR_MESSAGES={
  PAGO_FECHA_FUTURA:'La fecha de un pago realizado no puede estar en el futuro. Usa el vencimiento para programar un pago pendiente.',
  PAGOS_OPERATIVOS_CAMBIARON:'Los pagos cambiaron mientras revisabas la corrección. Vuelve a abrirla para comprobar las fechas y el total.',
  KM_MENOR:'⛔ El kilometraje no puede ser menor al anterior.',KM_INVALIDO:'Ingresa un kilometraje válido mayor a 0.',SALDO_INVALIDO:'El saldo inicial no puede ser negativo.',MONTO_INVALIDO:'Ingresa un monto mayor a 0.',
  LITROS_INVALIDOS:'Ingresa una cantidad de litros mayor a 0.',GANANCIA_INVALIDA:'La ganancia no puede ser negativa.',DESCRIPCION_INVALIDA:'Escribe una descripción.',NOMBRE_INVALIDO:'Escribe un nombre válido.',TOTAL_INVALIDO:'El total de la deuda debe ser mayor a 0.',
  CUOTA_INVALIDA:'La cuota debe ser mayor a 0.',TURNO_NO_ACTIVO:'No hay una actividad activa para finalizar.',TURNO_YA_ACTIVO:'Ya hay una actividad en curso.',FUENTE_NO_ENCONTRADA:'No se encontró esa fuente de ingreso.',ORIGEN_COMBUSTIBLE_REQUERIDO:'Selecciona de dónde se pagó el combustible.',
  CUENTA_COMBUSTIBLE_REQUERIDA:'Selecciona con qué pagaste el combustible.',
  FONDO_NO_APLICA:'Esa fuente no usa fondos de empresa.',BACKUP_INVALIDO:'El respaldo no es un JSON válido de esta aplicación.',COBRO_DUPLICADO:'Ya existe un cobro registrado para este periodo.',RECETA_INVALIDA:'Selecciona un ingrediente válido.',
  COBRO_NO_ENCONTRADO:'No se encontró el cobro.',COBRO_CAMBIO:'El cobro cambió mientras lo revisabas. Vuelve a abrir la corrección.',
  INGREDIENTE_NO_ENCONTRADO:'No se encontró el ingrediente.',PRODUCTO_NO_ENCONTRADO:'No se encontró el producto.',CANTIDAD_INVALIDA:'Ingresa una cantidad mayor a 0.',
  FECHA_INVALIDA:'Elige una fecha válida.',FRECUENCIA_INVALIDA:'Elige una frecuencia de pago.',CUENTA_NO_ENCONTRADA:'Selecciona una cuenta activa.',
  COSTO_OPERATIVO_YA_PAGADO:'Este pago ya quedó liquidado.',COSTO_OPERATIVO_NO_ENCONTRADO:'No se encontró esa obligación de trabajo.',PAGO_OPERATIVO_NO_ENCONTRADO:'No se encontró ese vencimiento.'
};

const emitChange=()=>document.dispatchEvent(new CustomEvent('budget:data-changed'));
const safe=fn=>{try{fn();runAutomationEngine();refresh();emitChange();}catch(e){console.error(e);alert(ERROR_MESSAGES[e.message]||'No se pudo completar la operación.');}};
const sourceUsable=s=>s.active!==false&&s.status!=='paused'&&s.status!=='ended';

function finishActive(){
  const state=Data.getState(),active=state.activeActivity;if(!active)return alert(ERROR_MESSAGES.TURNO_NO_ACTIVO);const source=Data.fuenteById(active.sourceId);if(!source)return alert(ERROR_MESSAGES.FUENTE_NO_ENCONTRADA);const fields=[];
  if(source.trackDistance)fields.push({label:'KM final',key:'k',type:'number'});if(COMPENSATIONS[source.compensation]?.captureOnActivity)fields.push({label:'Ingreso de esta actividad ($)',key:'g',type:'number'});
  Modal.show(`Finalizar · ${source.name}`,fields,d=>safe(()=>Data.finalizarActividad({kmFinal:d.k,income:d.g})));
}

function fuelModal(){
  showFuelModal(safe);
}

function companyFundModal(){
  const company=Data.getState().workSources.filter(s=>sourceUsable(s)&&s.fuelPayer==='company');if(!company.length)return;const fields=[];if(company.length>1)fields.push({label:'Fuente / empresa',key:'source',type:'select',options:company.map(s=>({val:s.id,txt:s.name}))});fields.push({label:'Importe depositado ($)',key:'m',type:'number'});Modal.show('Depósito de fondo empresarial',fields,d=>safe(()=>Data.registrarFondoFuente(d.source||company[0].id,d.m)));
}

function newIngredient(){Modal.show('Nuevo ingrediente',[{label:'Ingrediente',key:'n'},{label:'Unidad (g, ml, pieza...)',key:'u'},{label:'Costo por unidad ($)',key:'c',type:'number'}],d=>safe(()=>Data.crearIngrediente(d.n,d.u,d.c)));}
function updateIngredient(id){const ingredient=Data.getState().business.ingredients.find(x=>x.id===id);if(!ingredient)return alert(ERROR_MESSAGES.INGREDIENTE_NO_ENCONTRADO);Modal.show(`Actualizar costo · ${ingredient.name}`,[{label:`Nuevo costo por ${ingredient.unit} ($)`,key:'c',type:'number',value:ingredient.costPerUnit}],d=>safe(()=>Data.actualizarCostoIngrediente(id,d.c)));}
function newProduct(){Modal.show('Nuevo producto',[{label:'Producto',key:'n'},{label:'Precio de venta ($)',key:'p',type:'number'}],d=>safe(()=>Data.crearProducto(d.n,d.p)));}
function recipeItem(productId){const ingredients=Data.getState().business.ingredients;if(!ingredients.length)return alert('Primero registra al menos un ingrediente.');Modal.show('Agregar ingrediente a receta',[{label:'Ingrediente',key:'i',type:'select',options:ingredients.map(x=>({val:x.id,txt:`${x.name} · $${x.costPerUnit}/${x.unit}`}))},{label:'Cantidad usada',key:'q',type:'number'}],d=>safe(()=>Data.agregarIngredienteProducto(productId,d.i,d.q)));}
function saleProduct(productId){Modal.show('Registrar venta',[{label:'Cantidad',key:'q',type:'number'}],d=>safe(()=>Data.registrarVentaProducto(productId,d.q)));}

function initAdminEvents(){
  $('btnFuel')?.addEventListener('click',fuelModal);$('btnCompanyFund')?.addEventListener('click',companyFundModal);
  $('btnGastoHogar')?.addEventListener('click',()=>{location.href='home.html';});
  initOperatingCostEvents(safe);
  $('btnDeudaNueva')?.addEventListener('click',()=>Modal.show('Nueva deuda',[{label:'Nombre',key:'d'},{label:'Total',key:'t',type:'number'},{label:'Cuota',key:'c',type:'number'},{label:'Plan de pago',key:'f',type:'select',options:['Unico','Semanal','Quincenal','Mensual'].map(x=>({val:x,txt:x==='Unico'?'Una sola vez':x}))},{label:'Día de pago / vencimiento',key:'dp',type:'number',value:1}],d=>safe(()=>Data.nuevaDeuda(d.d,d.t,d.c,d.f,d.dp))));
  $('btnAbonoCuota')?.addEventListener('click',()=>{const id=$('abonoDeudaSelect')?.value;if(!id)return alert('Selecciona una deuda.');if(confirm('¿Confirmar abono?')){const operationId=uuid();safe(()=>Data.abonarDeuda(id,Date.now(),{operationId}));}});
  $('btnConfigKM')?.addEventListener('click',()=>{if(Data.getState().parametros.kmInicialConfigurado)return alert('El kilometraje ya se gestiona con tus actividades.');Modal.show('Configurar kilometraje',[{label:'KM actuales',key:'k',type:'number'}],d=>safe(()=>Data.configurarKM(d.k)));});
  $('btnExportJSON')?.addEventListener('click',async()=>{const json=JSON.stringify(Data.getState(),null,2);try{await navigator.clipboard.writeText(json);alert('Respaldo copiado.');}catch{const blob=new Blob([json],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=`hecagus-finance-${new Date().toISOString().slice(0,10)}.json`;a.click();URL.revokeObjectURL(url);alert('Respaldo descargado.');}});
  $('btnRestoreBackup')?.addEventListener('click',()=>Modal.show('Restaurar respaldo',[{label:'JSON',key:'j'}],d=>{if(!confirm('Esto reemplazará los datos actuales. ¿Continuar?'))return;safe(()=>Data.restaurar(d.j));}));
}

function initGlobalEvents(){
  $('btnInstallApp')?.addEventListener('click',async()=>{if(canPromptInstall())await promptInstall();});
}

function initDelegation(){document.addEventListener('click',e=>{const b=e.target.closest('[data-action]');if(!b||b.disabled)return;const action=b.dataset.action,id=b.dataset.id;
  if(action==='ahorro')return Modal.show('Abonar ahorro',[{label:'Monto',key:'m',type:'number'}],d=>safe(()=>Data.abonarAhorro(id,d.m)));
  if(action==='start-source')return safe(()=>Data.iniciarActividad(id));if(action==='finish-source')return finishActive();if(action==='pay-source')return showSourcePayment(id,safe);if(action==='correct-income-period')return showIncomePeriodCorrection(id,safe);
  if(action==='new-ingredient')return newIngredient();if(action==='update-ingredient')return updateIngredient(id);if(action==='new-product')return newProduct();if(action==='recipe-item')return recipeItem(id);if(action==='sale-product')return saleProduct(id);
});}

function startTimer(){if(document.body.dataset.page!=='admin')return;window.setInterval(()=>{const t=Data.getState().activeActivity,el=$('activityTimer');if(!el)return;if(!t){el.textContent='00:00:00';return;}const diff=Math.max(0,Date.now()-t.inicio);el.textContent=`${Math.floor(diff/3600000)}h ${Math.floor((diff%3600000)/60000)}m`;},1000);}

const noticeStatus={
  granted:'Avisos activos mientras la app puede ejecutarse.',
  default:'Puedes activar los avisos si lo deseas.',
  denied:'Permiso denegado. Puedes cambiarlo en los ajustes del navegador.',
  unsupported:'Este navegador no admite avisos locales seguros.',
  unavailable:'No fue posible comprobar los avisos; la agenda sigue disponible.'
};
let notices;
const persisted=()=>localStorage.getItem('moto_finanzas_vFinal')===JSON.stringify(Data.getState());
async function startWithSync(){
  const host=$('rumboNotifications');
  if(host){
    host.innerHTML='<h2>Avisos</h2><p id="rumboNoticeStatus" aria-live="polite"></p><button id="rumboNoticeEnable" type="button" class="btn btn-outline">Activar avisos</button><p><small>Con la app cerrada el navegador no garantiza nuevas alarmas. Las actividades vencidas se conservan y se comprueban al volver.</small></p>';
  }
  const native=Boolean(globalThis.hecagusNativeNotifications);
  if(native&&host)host.querySelector('small').textContent='Android usa alarmas locales; no son exactas y pueden retrasarse por ahorro de batería. Forzar la detención de la app puede cancelarlas.';
  const makeNotifications=native?createNativeRumboNotifications:createRumboNotifications;
  notices=makeNotifications({
    getState:Data.getState,getScope:getBudgetScope,verifyState:persisted,
    applyOccurrence:(old,action,now,until,scope)=>{
      if(scope!==getBudgetScope())throw new Error('RUMBO_CUENTA_CAMBIO');
      return Data.actuarRumbo(old.id,action,now,until,old,localStorage.getItem('presupuesto_state_owner_v1'));
    },
    onChange:()=>{refresh();emitChange();},
    onStatus:status=>{if($('rumboNoticeStatus'))$('rumboNoticeStatus').textContent=native&&status==='granted'?'Alarmas locales Android activas.':noticeStatus[status];if($('rumboNoticeEnable'))$('rumboNoticeEnable').disabled=status!=='default';}
  });
  $('rumboNoticeEnable')?.addEventListener('click',()=>notices.requestPermission());
  notices.start();
  const ready=initSync();
  document.addEventListener('budget:owner-changed',()=>notices.tick());
  const handle=async hash=>{
    await ready;
    if(!await notices.handleAction(hash)&&$('rumboStatus'))$('rumboStatus').textContent='Este aviso ya cambió o no corresponde a esta cuenta; revisa Hoy.';
  };
  if(document.body.dataset.page==='hoy'){
    navigator.serviceWorker?.addEventListener('message',event=>{
      const msg=event.data;if(msg?.type!=='hecagus-rumbo-action')return;
      void handle(new URLSearchParams({rumbo:msg.token,accion:msg.action}).toString());
    });
    if(location.hash.startsWith('#rumbo=')){await handle(location.hash);history.replaceState(null,'',location.pathname+location.search);}
  }
}

let appStarted=false;
const returnFromAudit=()=>window.location.reload();
document.addEventListener('budget:remote-applied',()=>{
  if(['hoy','goals'].includes(document.body.dataset.page)){refresh();return;}
  if(showFinancialAudit(returnFromAudit,true))return;
  // A previous local account may have been stale; initialize the full app
  // only after the canonical cloud account has been loaded.
  if(!appStarted){window.location.reload();return;}
  ensureSavingsGoals();ensureFinancialLife();ensureFinancialPlatform();
  const applied=runAutomationEngine();refresh();if(applied)notifyLocalChange();
});
document.addEventListener('DOMContentLoaded',()=>{
  Data.loadData();
  if(!Data.getState().profile.onboarded){window.location.replace('onboarding.html');return;}
  if(['hoy','goals'].includes(document.body.dataset.page)){
    renderBottomNav();if(document.body.dataset.page==='hoy')initRumboToday(emitChange);else initRumboGoals();appStarted=true;startWithSync();
    document.addEventListener('budget:owner-changed',refresh);
    window.addEventListener('storage',e=>{if(e.key==='moto_finanzas_vFinal'||e.key==='presupuesto_state_owner_v1'){window.location.reload();}});
    return;
  }
  if(showFinancialAudit(returnFromAudit)){startWithSync();return;}
  ensureSavingsGoals();ensureFinancialLife();ensureFinancialPlatform();
  renderBottomNav();initHistoryFilters();initFinancialIntelligence();
  initExperienceUI(()=>{runAutomationEngine();refresh();emitChange();});
  if(document.body.dataset.page==='captures')initCaptures(()=>{runAutomationEngine();refresh();emitChange();});
  runAutomationEngine();refresh();initDelegation();initGlobalEvents();
  initSavingsGoalEvents(refresh);initFinancialPlatformEvents(refresh);
  if(document.body.dataset.page==='home')initHomeEvents(refresh);
  if(['admin','deudas'].includes(document.body.dataset.page))initAdminEvents();
  if(document.body.dataset.page==='calendar')initCalendarEvents(refresh);
  startTimer();appStarted=true;startWithSync();
  document.addEventListener('visibilitychange',()=>{
    if(!document.hidden)showFinancialAudit(returnFromAudit);
  });
  console.log(`La app del HecAgus v${APP_VERSION}`);
});
