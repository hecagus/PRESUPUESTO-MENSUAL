/* v3.0.0 - Orquestador único de UI, dominio, PWA y sincronización. */
import { $, APP_VERSION, COMPENSATIONS, uuid } from './01_consts_utils.js';
import * as Data from './02_data.js';
import { Modal, renderIndex, renderWallet, renderStats, renderAdmin } from './03_render.js';
import { initSync, notifyLocalChange } from './07_sync.js';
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
import { getPersonalAccounts, accountBalance } from './15_accounts_engine.js';
import { renderHome, initHomeEvents } from './22_home_ui.js';
import { renderActivityInsights } from './25_activity_insights.js';
import { initFinancialIntelligence,renderFinancialIntelligence } from './32_financial_intelligence_ui.js';
import { initExperienceUI } from './ui/quick-entry.js';
import { initHistoryFilters } from './ui/history-filters.js';
import { showFinancialAudit } from './30_financial_audit_ui.js';

/* El bootstrap del <head> captura lo más temprano posible; esto enlaza el resto del ciclo PWA. */
initPWA();

function renderBottomNav(){
  const nav=document.querySelector('.bottom-nav');if(!nav)return;const page=document.body.dataset.page;
  const items=[['index','index.html','▥','Inicio'],['home','home.html','⌂','Hogar'],['wallet','wallet.html','◉','Cuentas'],['admin','admin.html','▶','Actividad'],['historial','historial.html','≡','Historial']];
  nav.innerHTML=items.map(([key,href,icon,label])=>`<a href="${href}" class="nav-link ${page===key?'active':''}"${page===key?' aria-current="page"':''}><span aria-hidden="true">${icon}</span>${label}</a>`).join('');
}

const refresh=()=>{
  const page=document.body.dataset.page;
  if(page==='index'){renderIndex();renderFinancialPositionPanel();renderCalendarPreview();}
  else if(page==='home')renderHome();
  else if(page==='wallet')renderWallet();
  else if(page==='stats')renderStats();
  else if(page==='admin'){renderAdmin();renderActivityInsights();renderOperatingCosts();}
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
  CUOTA_INVALIDA:'La cuota debe ser mayor a 0.',CUOTA_MAYOR_TOTAL:'La cuota no puede ser mayor al total de la deuda.',DIA_PAGO_INVALIDO:'El día de pago debe estar dentro del rango válido (1–7 semanal, 1–31 mensual).',DEUDA_NO_ENCONTRADA:'No se encontró esa deuda.',DEUDA_ARCHIVADA:'Esa deuda ya está archivada.',DEUDA_CON_ABONOS:'Esta deuda ya tiene abonos registrados; archívala para conservar el historial.',TOTAL_MENOR_PAGADO:'El total no puede ser menor a lo que ya abonaste en esta deuda.',SALDO_EFECTIVO_INSUFICIENTE:'Saldo insuficiente en efectivo (no se permite saldo negativo). Cambia la cuenta de pago, registra un ingreso o concilia tu saldo en Inteligencia.',LIMITE_CREDITO_EXCEDIDO:'Este pago supera el límite disponible de la tarjeta de crédito.',CONFLICTO_PESTANA:'Otra pestaña guardó cambios más recientes. Recarga antes de continuar.',TURNO_NO_ACTIVO:'No hay una actividad activa para finalizar.',TURNO_YA_ACTIVO:'Ya hay una actividad en curso.',FUENTE_NO_ENCONTRADA:'No se encontró esa fuente de ingreso.',ORIGEN_COMBUSTIBLE_REQUERIDO:'Selecciona de dónde se pagó el combustible.',
  CUENTA_COMBUSTIBLE_REQUERIDA:'Selecciona con qué pagaste el combustible.',
  FONDO_NO_APLICA:'Esa fuente no usa fondos de empresa.',BACKUP_INVALIDO:'El respaldo no es un JSON válido de esta aplicación.',COBRO_DUPLICADO:'Ya existe un cobro registrado para este periodo.',RECETA_INVALIDA:'Selecciona un ingrediente válido.',
  COBRO_NO_ENCONTRADO:'No se encontró el cobro.',COBRO_CAMBIO:'El cobro cambió mientras lo revisabas. Vuelve a abrir la corrección.',
  INGREDIENTE_NO_ENCONTRADO:'No se encontró el ingrediente.',PRODUCTO_NO_ENCONTRADO:'No se encontró el producto.',CANTIDAD_INVALIDA:'Ingresa una cantidad mayor a 0.',
  FECHA_INVALIDA:'Elige una fecha válida.',FRECUENCIA_INVALIDA:'Elige una frecuencia de pago.',CUENTA_NO_ENCONTRADA:'Selecciona una cuenta activa.',
  COSTO_OPERATIVO_YA_PAGADO:'Este pago ya quedó liquidado.',COSTO_OPERATIVO_NO_ENCONTRADO:'No se encontró esa obligación de trabajo.',PAGO_OPERATIVO_NO_ENCONTRADO:'No se encontró ese vencimiento.'
};

const emitChange=()=>document.dispatchEvent(new CustomEvent('budget:data-changed'));
const modalOpen=()=>Boolean($('appModal')&&$('appModal').style.display==='flex');
const safe=fn=>{try{fn();runAutomationEngine();refresh();emitChange();return true;}catch(e){console.error(e);const msg=ERROR_MESSAGES[e.message]||'No se pudo completar la operación.';if(modalOpen())return msg;alert(msg);return false;}};
const sourceUsable=s=>s.active!==false&&s.status!=='paused'&&s.status!=='ended';

function finishActive(){
  const state=Data.getState(),active=state.activeActivity;if(!active)return alert(ERROR_MESSAGES.TURNO_NO_ACTIVO);const source=Data.fuenteById(active.sourceId);if(!source)return alert(ERROR_MESSAGES.FUENTE_NO_ENCONTRADA);const fields=[];
  if(source.trackDistance)fields.push({label:'KM final',key:'k',type:'number'});if(COMPENSATIONS[source.compensation]?.captureOnActivity)fields.push({label:'Ingreso de esta actividad ($)',key:'g',type:'number'});
  if(!fields.length){
    const elapsedMin=Math.max(1,Math.round(Math.max(0,Date.now()-(Number(active.inicio)||0))/60000));
    const elapsedLabel=elapsedMin>=60?`${Math.floor(elapsedMin/60)} h ${elapsedMin%60} min`:`${elapsedMin} min`;
    Modal.confirm(`Finalizar · ${source.name}`,`¿Finalizar jornada de ${source.name} (${elapsedLabel})?`,()=>safe(()=>Data.finalizarActividad({})),{confirmLabel:'Finalizar jornada'});
    return;
  }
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

function editDebtModal(id){
  const d=(Data.getState().deudas||[]).find(x=>x.id===id);if(!d)return;
  const {paid}=Data.pagosDeuda(id);
  const descNote=paid>0?`Ya tienes $${paid.toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2})} abonados; el total editado no puede ser menor a lo ya pagado.`:'';
  Modal.show(`Editar deuda · ${d.desc}`,[
    {label:'Nombre',key:'d',value:d.desc,required:true},
    {label:'Total ($)',key:'t',type:'number',min:Math.max(0.01,paid),value:d.montoTotal,required:true},
    {label:'Cuota ($)',key:'c',type:'number',min:0.01,value:d.montoCuota,required:true},
    {label:'Plan de pago',key:'f',type:'select',value:d.frecuencia||'Mensual',options:['Unico','Semanal','Quincenal','Mensual'].map(x=>({val:x,txt:x==='Unico'?'Una sola vez':x}))},
    {label:'Día de pago / vencimiento',key:'dp',type:'number',min:1,max:31,step:1,value:d.diaPago||1}
  ],v=>safe(()=>Data.editarDeuda(id,{desc:v.d,total:v.t,cuota:v.c,frecuencia:v.f,diaPago:v.dp})),{description:descNote});
}

function initAdminEvents(){
  $('btnFuel')?.addEventListener('click',fuelModal);$('btnCompanyFund')?.addEventListener('click',companyFundModal);
  $('btnGastoHogar')?.addEventListener('click',()=>{location.href='home.html';});
  initOperatingCostEvents(safe);
  $('btnDeudaNueva')?.addEventListener('click',()=>Modal.show('Nueva deuda',[{label:'Nombre',key:'d',required:true},{label:'Total',key:'t',type:'number',min:0.01,required:true},{label:'Cuota',key:'c',type:'number',min:0.01,required:true},{label:'Plan de pago',key:'f',type:'select',options:['Unico','Semanal','Quincenal','Mensual'].map(x=>({val:x,txt:x==='Unico'?'Una sola vez':x}))},{label:'Día de pago / vencimiento',key:'dp',type:'number',min:1,max:31,step:1,value:1}],d=>safe(()=>Data.nuevaDeuda(d.d,d.t,d.c,d.f,d.dp))));
  $('btnAbonoCuota')?.addEventListener('click',()=>{
    const id=$('abonoDeudaSelect')?.value;
    if(!id){Modal.confirm('Selecciona una deuda','Elige primero una deuda de la lista antes de registrar un abono.',()=>true,{confirmLabel:'Entendido'});return;}
    const debt=(Data.getState().deudas||[]).find(x=>x.id===id);
    const amount=debt?Math.min(Number(debt.montoCuota)||0,Number(debt.saldo)||0):0;
    const accounts=getPersonalAccounts({activeOnly:true});
    const fields=accounts.length>1?[{label:'Cuenta de pago',key:'accountId',type:'select',options:accounts.map(a=>({val:a.id,txt:`${a.name} · $${accountBalance(a.id).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2})}`}))}]:[];
    const operationId=uuid();let confirmedOverdraft=false;
    Modal.show('Confirmar abono',fields,v=>{
      try{
        Data.abonarDeuda(id,Date.now(),{operationId,accountId:v.accountId||accounts[0]?.id,enforceOverdraft:true,allowOverdraft:confirmedOverdraft});
        runAutomationEngine();refresh();emitChange();return true;
      }catch(e){
        if(e.message==='CONFIRMAR_SOBREGIRO'){confirmedOverdraft=true;if($('modalConfirm'))$('modalConfirm').textContent='Confirmar sobregiro';return 'Esta cuenta de débito/wallet quedaría en saldo negativo. Cambia de cuenta, registra un ingreso/concilia en Inteligencia, o pulsa «Confirmar sobregiro».';}
        return ERROR_MESSAGES[e.message]||'No se pudo registrar el abono.';
      }
    },{confirmLabel:'Registrar abono',description:`¿Registrar abono de $${amount.toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2})} para ${debt?.desc||'esta deuda'}?`});
  });
  $('btnConfigKM')?.addEventListener('click',()=>{if(Data.getState().parametros.kmInicialConfigurado)return alert('El kilometraje ya se gestiona con tus actividades.');Modal.show('Configurar kilometraje',[{label:'KM actuales',key:'k',type:'number'}],d=>safe(()=>Data.configurarKM(d.k)));});
  $('btnExportJSON')?.addEventListener('click',async()=>{const json=JSON.stringify(Data.getState(),null,2);try{await navigator.clipboard.writeText(json);alert('Respaldo copiado.');}catch{const blob=new Blob([json],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=`hecagus-finance-${new Date().toISOString().slice(0,10)}.json`;a.click();URL.revokeObjectURL(url);alert('Respaldo descargado.');}});
  $('btnRestoreBackup')?.addEventListener('click',()=>Modal.show('Restaurar respaldo',[{label:'JSON',key:'j'}],d=>safe(()=>Data.restaurar(d.j)),{confirmLabel:'Restaurar respaldo',description:'Esto reemplazará los datos actuales con el respaldo pegado.'}));
}

function initGlobalEvents(){
  $('btnInstallApp')?.addEventListener('click',async()=>{if(canPromptInstall())await promptInstall();});
}

function initDelegation(){document.addEventListener('click',e=>{const b=e.target.closest('[data-action]');if(!b||b.disabled)return;const action=b.dataset.action,id=b.dataset.id;
  if(action==='ahorro')return Modal.show('Abonar ahorro',[{label:'Monto',key:'m',type:'number'}],d=>safe(()=>Data.abonarAhorro(id,d.m)));
  if(action==='edit-debt')return editDebtModal(id);
  if(action==='delete-debt'){const d=(Data.getState().deudas||[]).find(x=>x.id===id);return Modal.confirm('Eliminar deuda',`¿Eliminar «${d?.desc||'esta deuda'}»? Solo se permite cuando no tiene abonos registrados.`,()=>safe(()=>Data.eliminarDeuda(id)),{confirmLabel:'Eliminar'});}
  if(action==='archive-debt'){const d=(Data.getState().deudas||[]).find(x=>x.id===id);return Modal.show('Archivar deuda',[{label:'Motivo (opcional)',key:'r',placeholder:'Ej. Liquidada, renegociada o cancelada'}],v=>safe(()=>Data.archivarDeuda(id,{reason:v.r})),{confirmLabel:'Archivar deuda',description:`«${d?.desc||'Esta deuda'}» dejará de aparecer como pendiente, conservando intactos todos sus abonos en Historial.`});}
  if(action==='start-source')return safe(()=>Data.iniciarActividad(id));if(action==='finish-source')return finishActive();if(action==='pay-source')return showSourcePayment(id,safe);if(action==='correct-income-period')return showIncomePeriodCorrection(id,safe);
  if(action==='new-ingredient')return newIngredient();if(action==='update-ingredient')return updateIngredient(id);if(action==='new-product')return newProduct();if(action==='recipe-item')return recipeItem(id);if(action==='sale-product')return saleProduct(id);
});}

function startTimer(){if(document.body.dataset.page!=='admin')return;window.setInterval(()=>{const t=Data.getState().activeActivity,el=$('activityTimer');if(!el)return;if(!t){el.textContent='00:00:00';return;}const diff=Math.max(0,Date.now()-t.inicio);el.textContent=`${Math.floor(diff/3600000)}h ${Math.floor((diff%3600000)/60000)}m`;},1000);}

let appStarted=false;
const returnFromAudit=()=>window.location.reload();
document.addEventListener('budget:remote-applied',()=>{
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
  if(showFinancialAudit(returnFromAudit)){initSync();return;}
  ensureSavingsGoals();ensureFinancialLife();ensureFinancialPlatform();
  renderBottomNav();initHistoryFilters(()=>{runAutomationEngine();refresh();emitChange();});initFinancialIntelligence();
  initExperienceUI(()=>{runAutomationEngine();refresh();emitChange();});
  Data.initCrossTabSync(()=>{ensureSavingsGoals();ensureFinancialLife();ensureFinancialPlatform();refresh();});
  runAutomationEngine();refresh();initDelegation();initGlobalEvents();
  initSavingsGoalEvents(refresh);initFinancialPlatformEvents(refresh);
  if(document.body.dataset.page==='home')initHomeEvents(refresh);
  if(document.body.dataset.page==='admin')initAdminEvents();
  if(document.body.dataset.page==='calendar')initCalendarEvents(refresh);
  startTimer();appStarted=true;initSync();
  document.addEventListener('visibilitychange',()=>{
    if(!document.hidden)showFinancialAudit(returnFromAudit);
  });
  console.log(`La app del HecAgus v${APP_VERSION}`);
});
