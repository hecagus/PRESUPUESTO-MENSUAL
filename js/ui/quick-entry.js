/* Fase B · Acciones rápidas de presentación; reutiliza el libro contable canónico. */
import { uuid } from '../01_consts_utils.js';
import { getState } from '../02_data.js';
import { getPersonalAccounts, recordUniversalMovement } from '../15_accounts_engine.js';
import { HOME_CATEGORIES, HOME_KINDS, householdItems } from '../23_home_semantics.js';

const ACCOUNT_KEY='hecagus-ux-recent-account-v1';
const THEME_KEY='hecagus-ux-theme-v1';
const CATEGORIES={
  expense:[...HOME_CATEGORIES],
  income:['Ingreso laboral','Ingreso extra','Reembolso','Otro']
};
const LINKABLE_HOME_KINDS=['budget','reserve','optional'];
const usableWorkSources=()=>(getState().workSources||[]).filter(s=>s&&s.active!==false&&s.status!=='paused'&&s.status!=='ended');
const linkableHouseholdItems=()=>householdItems({activeOnly:true})
  .filter(item=>LINKABLE_HOME_KINDS.includes(item.kind))
  .sort((a,b)=>LINKABLE_HOME_KINDS.indexOf(a.kind)-LINKABLE_HOME_KINDS.indexOf(b.kind)||a.name.localeCompare(b.name,'es-MX'));
let initialized=false;
const el=(tag,cls,text)=>{const node=document.createElement(tag);if(cls)node.className=cls;if(text!==undefined)node.textContent=text;return node;};
function currentTheme(){return document.documentElement.dataset.theme==='dark'?'dark':'light';}
function setTheme(value){
  document.documentElement.dataset.theme=value;
  document.documentElement.style.colorScheme=value;
  try{localStorage.setItem(THEME_KEY,value);}catch{}
  const button=document.getElementById('phaseBTheme');
  if(button){button.textContent=value==='dark'?'☀️':'🌙';button.setAttribute('aria-label',value==='dark'?'Activar tema claro':'Activar tema oscuro');button.title=value==='dark'?'Tema claro':'Tema oscuro';}
}
function openQuickEntry(type,onRecorded){
  if(!['expense','income'].includes(type))return;
  const accounts=getPersonalAccounts({activeOnly:true});
  if(!accounts.length){alert('No existe una cuenta personal activa. Abre Wallet para crear una.');return;}
  const dialog=el('dialog','quick-entry-dialog');
  dialog.setAttribute('aria-label',type==='expense'?'Registrar gasto rápido':'Registrar ingreso rápido');
  const form=el('form','quick-entry-form');form.noValidate=false;
  const heading=el('h2','',type==='expense'?'Registrar gasto':'Registrar ingreso');
  const help=el('p','quick-entry-help',type==='expense'
    ?'Movimiento real de hoy. Puedes vincularlo a un presupuesto o reserva de Hogar; las obligaciones con vencimiento se pagan en Hogar.'
    :'Movimiento real de hoy. Puedes vincularlo a una fuente laboral para reflejarlo en Trabajo y estadísticas.');
  const makeInput=(labelText,id,typeName,opts={})=>{
    const label=el('label','quick-entry-label',labelText);
    const input=el('input','input-control');input.id=id;input.name=id;input.type=typeName;input.required=true;
    if(opts.placeholder)input.placeholder=opts.placeholder;
    if(opts.step)input.step=opts.step;
    if(opts.min)input.min=opts.min;
    if(opts.inputmode)input.inputMode=opts.inputmode;
    label.append(input);return {label,input};
  };
  const amount=makeInput('Monto (MXN)','quickAmount','number',{step:'0.01',min:'0.01',inputmode:'decimal',placeholder:'0.00'});
  const description=makeInput('Concepto','quickDescription','text',{placeholder:type==='expense'?'Ej. Despensa':'Ej. Pago semanal o reembolso'});
  description.input.maxLength=120;
  const accountLabel=el('label','quick-entry-label','Cuenta personal');
  const account=el('select','input-control');account.id='quickAccount';account.name='quickAccount';
  for(const a of accounts)account.add(new Option(a.name,a.id));
  try{const id=localStorage.getItem(ACCOUNT_KEY);if(accounts.some(a=>a.id===id))account.value=id;}catch{}
  accountLabel.append(account);
  const categoryLabel=el('label','quick-entry-label','Categoría');
  const category=el('select','input-control');category.id='quickCategory';category.name='quickCategory';
  for(const name of CATEGORIES[type])category.add(new Option(name,name));
  category.value=type==='expense'?'Otros':'Otro'; // No asumir una categoría antes de que el usuario la elija.
  categoryLabel.append(category);
  let householdSelect=null,householdLabel=null,sourceSelect=null,sourceLabel=null;
  if(type==='expense'){
    const homeItems=linkableHouseholdItems();
    if(homeItems.length){
      householdLabel=el('label','quick-entry-label','Presupuesto o concepto de Hogar (opcional)');
      householdSelect=el('select','input-control');householdSelect.id='quickHousehold';householdSelect.name='quickHousehold';
      householdSelect.add(new Option('Sin vincular (gasto general)',''));
      for(const item of homeItems){
        const icon=HOME_KINDS[item.kind]?.icon||'•';
        householdSelect.add(new Option(`${icon} ${item.name} (${item.category})`,item.id));
      }
      let manualHouseholdChoice=false;
      householdSelect.addEventListener('change',()=>{
        manualHouseholdChoice=true;
        const selected=homeItems.find(x=>x.id===householdSelect.value);
        if(selected&&CATEGORIES.expense.includes(selected.category))category.value=selected.category;
      });
      category.addEventListener('change',()=>{
        if(manualHouseholdChoice)return;
        const matches=homeItems.filter(x=>x.kind==='budget'&&x.category===category.value);
        householdSelect.value=matches.length===1?matches[0].id:'';
      });
      householdLabel.append(householdSelect);
    }
  }else{
    const sources=usableWorkSources();
    if(sources.length){
      sourceLabel=el('label','quick-entry-label','Fuente laboral (opcional)');
      sourceSelect=el('select','input-control');sourceSelect.id='quickSource';sourceSelect.name='quickSource';
      sourceSelect.add(new Option('Sin fuente laboral (ingreso personal)',''));
      for(const src of sources)sourceSelect.add(new Option(src.name,src.id));
      sourceSelect.addEventListener('change',()=>{
        if(sourceSelect.value&&category.value==='Otro')category.value='Ingreso laboral';
      });
      sourceLabel.append(sourceSelect);
    }
  }
  const error=el('p','quick-entry-error');error.id='quickEntryError';error.setAttribute('role','alert');
  const actions=el('div','quick-entry-actions');
  const cancel=el('button','btn btn-outline','Cancelar');cancel.type='button';
  const confirm=el('button','btn btn-primary','Guardar movimiento');confirm.type='submit';
  actions.append(cancel,confirm);
  form.append(heading,help,amount.label,description.label,accountLabel,categoryLabel,...(householdLabel?[householdLabel]:[]),...(sourceLabel?[sourceLabel]:[]),error,actions);
  dialog.append(form);document.body.append(dialog);
  const close=()=>{if(dialog.open&&typeof dialog.close==='function')dialog.close();else dialog.remove();};
  dialog.addEventListener('close',()=>dialog.remove(),{once:true});
  cancel.addEventListener('click',close);
  const opId=uuid();let saved=false,pendingOverdraft=false;
  const submitMovement=(allowOverdraft=false)=>{
    if(saved)return;
    const number=Number(amount.input.value),desc=description.input.value.trim();
    if(!Number.isFinite(number)||number<=0||number>1e8||!desc){error.textContent='Indica un monto positivo (máximo $100,000,000) y un concepto válido.';return;}
    confirm.disabled=true;error.textContent='';
    try{
      recordUniversalMovement({
        type,description:desc,amount:number,accountId:account.value,category:category.value,
        sourceId:sourceSelect?.value||null,
        householdExpenseId:householdSelect?.value||null,
        operationId:opId,
        enforceOverdraft:type==='expense',
        allowOverdraft
      });
      saved=true;
      try{localStorage.setItem(ACCOUNT_KEY,account.value);}catch{}
      close();
      onRecorded?.();
    }catch(e){
      console.error('Captura rápida:',e);
      if(e.message==='CONFIRMAR_SOBREGIRO'){
        pendingOverdraft=true;
        error.textContent='Esta cuenta de débito/wallet quedaría en saldo negativo. Cambia de cuenta, registra un ingreso/concilia en Inteligencia, o pulsa «Confirmar sobregiro» para continuar.';
        confirm.textContent='Confirmar sobregiro';
        confirm.disabled=false;
        return;
      }
      pendingOverdraft=false;confirm.textContent='Guardar movimiento';
      error.textContent=({
        CUENTA_NO_ENCONTRADA:'La cuenta ya no está disponible.',
        GASTO_HOGAR_NO_ENCONTRADO:'El presupuesto o concepto de Hogar ya no está disponible.',
        FUENTE_NO_ENCONTRADA:'La fuente laboral ya no está disponible.',
        SALDO_EFECTIVO_INSUFICIENTE:'Saldo insuficiente en efectivo (no se permite saldo negativo). Cambia la cuenta de pago, registra un ingreso o concilia tu saldo en Inteligencia.',
        LIMITE_CREDITO_EXCEDIDO:'Este gasto supera el límite disponible de la tarjeta de crédito. Cambia la cuenta de pago o ajusta el monto.',
        CONFLICTO_PESTANA:'Otra pestaña guardó cambios más recientes. Recarga antes de volver a guardar.',
        OPERACION_INCOMPATIBLE:'El movimiento cambió. Reabre el formulario.',
        MONTO_INVALIDO:'Monto no válido.'
      })[e.message]||'No se pudo guardar. Comprueba tus datos.';
      confirm.disabled=false;
    }
  };
  account.addEventListener('change',()=>{pendingOverdraft=false;confirm.textContent='Guardar movimiento';});
  amount.input.addEventListener('input',()=>{pendingOverdraft=false;confirm.textContent='Guardar movimiento';});
  form.addEventListener('submit',event=>{
    event.preventDefault();
    submitMovement(pendingOverdraft);
  });
  if(typeof dialog.showModal==='function')dialog.showModal();else{dialog.setAttribute('open','');dialog.classList.add('quick-entry-fallback');}
  amount.input.focus();
}

export function initExperienceUI(onRecorded){
  if(initialized)return;initialized=true;
  const header=document.querySelector('.header');
  if(header){
    const toolbar=el('div','phase-b-header-tools');
    const action=el('button','phase-b-header-action','+ Gasto');action.type='button';action.setAttribute('data-quick-action','expense');action.setAttribute('aria-label','Registrar gasto');action.title='Registrar gasto';
    const theme=el('button','phase-b-theme-toggle');theme.type='button';theme.id='phaseBTheme';
    toolbar.append(action,theme);header.append(toolbar);
    theme.addEventListener('click',()=>setTheme(currentTheme()==='dark'?'light':'dark'));
    setTheme(currentTheme());
  }
  document.addEventListener('click',event=>{
    const button=event.target.closest('[data-quick-action]');
    if(!button||button.disabled)return;
    openQuickEntry(button.dataset.quickAction,onRecorded);
  });
}
