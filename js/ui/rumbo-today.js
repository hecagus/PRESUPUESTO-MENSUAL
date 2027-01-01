import * as Data from '../02_data.js';
import { uuid } from '../01_consts_utils.js';
import {agendaItems,formatDuration,dateLabel} from '../domain/rumbo-state.js';
const owner=()=>localStorage.getItem('presupuesto_state_owner_v1');
const labels={study:'Estudio',exercise:'Ejercicio'};
const el=(tag,text)=>{const node=document.createElement(tag);if(text!==undefined)node.textContent=text;return node;};
const byId=id=>document.getElementById(id);
let historyCount=10;
let timer=null;
let onChange=()=>{};
let initialized=false;
const message=text=>{const node=byId('rumboStatus');if(node)node.textContent=text;};
function changed(){onChange();renderRumboToday();}
function execute(fn){
  try{fn();message('Actividad guardada.');changed();}
  catch(e){
    if(['RUMBO_ESTADO_CAMBIO','RUMBO_CUENTA_CAMBIO'].includes(e.message)){
      message('Hay una actualización de datos. Recarga antes de intentar de nuevo.');
      return;
    }
    message('No se pudo guardar. Comprueba la actividad y la fecha.');
  }
}
function button(text,handler){
  const b=el('button',text);b.type='button';b.className='btn btn-outline rumbo-button';
  b.addEventListener('click',handler);return b;
}
function row(item,account){
  const node=el('article');node.className='rumbo-item';
  node.append(el('h3',labels[item.kind]||'Actividad personal'));
  const details=el('p');
  const expected={state:item.state,changedAt:item.changedAt,remindAt:item.remindAt};
  const action=(a,until=null)=>execute(()=>Data.actuarRumbo(item.id,a,Date.now(),until,expected,account));
  if(item.state==='active'){
    details.textContent='En curso · ';
    const time=el('span',formatDuration(Date.now()-item.inicio));time.dataset.rumboStart=String(item.inicio);details.append(time);
    node.append(details,button('Finalizar',()=>action('finish')));
  }else if(item.state==='pending'){
    details.textContent=item.remindAt==null?'Sin horario':`Recordatorio: ${dateLabel(item.remindAt)}`;
    const actions=el('div');actions.className='rumbo-actions';
    actions.append(button('Iniciar',()=>action('start')),button('Posponer 15 min',()=>action('snooze',Date.now()+15*60*1000)),button('Omitir',()=>action('skip')));
    node.append(details,actions);
  }else{
    details.textContent=item.state==='done'?`Terminada · ${formatDuration(item.durationMs)} · ${dateLabel(item.fin)}`:`Omitida · ${dateLabel(item.changedAt)}`;
    node.append(details);
  }
  return node;
}
export function renderRumboToday(){
  const zone=byId('rumboItems');if(!zone)return;
  const state=Data.getState(),items=agendaItems(state),account=owner();
  const days=Array.isArray(state.rumbo?.pilotDays)?state.rumbo.pilotDays:[];
  byId('rumboPilotCount').textContent=`${Math.min(days.length,7)}/7 fechas registradas`;
  byId('rumboPilotDays').textContent=days.slice(-7).map(x=>x.id).join(', ');
  // old DOM callbacks carry the old owner and expected transition tokens
  zone.replaceChildren();
  for(const control of byId('rumboPlanForm').elements)control.disabled=!state.profile?.onboarded;
  if(!state.profile?.onboarded){zone.textContent='Cuenta sin configurar. Espera la sincronización o configura tu perfil.';byId('rumboHistory').replaceChildren();byId('rumboShift').replaceChildren();return;}
  const open=items.filter(i=>i.state==='pending'||i.state==='active').sort((a,b)=>Number(b.state==='active')-Number(a.state==='active')||(a.remindAt??Infinity)-(b.remindAt??Infinity));
  if(open.length)zone.append(...open.map(i=>row(i,account)));else zone.append(el('p','No hay actividades pendientes.'));
  const history=byId('rumboHistory');
  const completed=items.filter(i=>i.state==='done'||i.state==='skipped').sort((a,b)=>(b.changedAt??0)-(a.changedAt??0));
  history.replaceChildren(...completed.slice(0,historyCount).map(i=>row(i,account)));if(!completed.length)history.append(el('p','Aún no hay sesiones registradas.'));
  byId('rumboHistoryMore').hidden=completed.length<=historyCount;
  const shift=byId('rumboShift');shift.replaceChildren();
  if(state.activeActivity){
    const source=state.workSources.find(s=>s.id===state.activeActivity.sourceId);
    const p=el('p',`${source?.name||'Turno'} en curso · `),time=el('span',formatDuration(Date.now()-state.activeActivity.inicio));time.dataset.rumboStart=String(state.activeActivity.inicio);p.append(time);shift.append(p);
  }else shift.append(el('p','Sin turno laboral en curso.'));
}
export function initRumboToday(callback){
  if(initialized||!byId('rumboPlanForm'))return;
  initialized=true;onChange=callback;
  const form=byId('rumboPlanForm');
  function add(start){
    const account=owner(),id=uuid(),kind=byId('rumboKind').value,date=byId('rumboWhen').value;
    execute(()=>{
      const remindAt=date?new Date(date).getTime():null;
      Data.programarRumbo({id,kind,remindAt},account,start?Date.now():null);
      byId('rumboWhen').value='';
    });
  }
  form.addEventListener('submit',e=>{e.preventDefault();add(false);});
  byId('rumboStartNow').addEventListener('click',()=>add(true));
  byId('rumboHistoryMore').addEventListener('click',()=>{historyCount+=10;renderRumboToday();});
  timer=setInterval(()=>document.querySelectorAll('[data-rumbo-start]').forEach(n=>{n.textContent=formatDuration(Date.now()-Number(n.dataset.rumboStart));}),1000);
  renderRumboToday();
  return ()=>clearInterval(timer);
}
