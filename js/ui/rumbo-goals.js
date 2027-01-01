import * as Data from '../02_data.js';
import {uuid} from '../01_consts_utils.js';
import {createGoal,updateGoal,archiveGoal,confirmDailyCount,goalProgress,goalSuggestion,readTechnicalLog,dayKey} from '../domain/rumbo-goals.js';
let editing = null, editingState = null, formOwner = null;
const scope=()=>localStorage.getItem('presupuesto_state_owner_v1');
const assertCurrent=owner=>{if(owner!==scope()||localStorage.getItem('moto_finanzas_vFinal')!==JSON.stringify(Data.getState()))throw new Error('ACCOUNT_OR_STATE_CHANGED');};
const periodNames={daily:'diaria',weekly:'semanal',monthly:'mensual',total:'total'};
const eventNames={'goal-created':'Meta creada','goal-updated':'Meta editada','goal-archived':'Meta archivada','record-confirmed':'Registro confirmado','record-corrected':'Registro corregido'};
const $=id=>document.getElementById(id);
const node=(tag,text)=>{ const el=document.createElement(tag);if(text!==undefined) el.textContent=text;return el; };
const button=(text,fn)=>{const el=node('button',text);el.type='button';el.className='btn btn-outline';el.addEventListener('click',fn);return el;};
const current=()=>Data.getState().rumbo||{};
const tz=()=>Intl.DateTimeFormat().resolvedOptions().timeZone||'UTC';
function persist(next) {
  const state=Data.getState(), previous=state.rumbo;
  if(next===previous)return;
  state.rumbo=next;
  try { Data.saveData(); } catch(error) {if(previous===undefined)delete state.rumbo;else state.rumbo=previous;throw error;}
  document.dispatchEvent(new CustomEvent('budget:data-changed'));
}
function showMessage(text){if($('goalMessage'))$('goalMessage').textContent=text;}
function resetForm(){
  editing=null;editingState=null;$('goalForm')?.reset();$('goalFormHeading').textContent='Nueva meta o hábito';$('cancelGoalEdit').classList.add('hidden');syncMetric();
}
function syncMetric(){
  const manual=$('goalKind').value==='manual';$('goalMetric').querySelector('[value="minutes"]').disabled=manual;
  if(manual)$('goalMetric').value='count';
}
function safely(action){try{action();renderRumboGoals();}catch{showMessage('No se guardó el cambio. Revisa los datos y vuelve a intentar.');}}
function edit(goal){
  editing=goal.id;editingState=Data.getState();const rule=goal.revisions.at(-1);
  $('goalTitle').value=goal.title;$('goalKind').value=rule.kind;$('goalMetric').value=rule.metric;$('goalPeriod').value=rule.period;$('goalTarget').value=rule.target;
  $('goalFormHeading').textContent='Editar meta (los registros anteriores se conservan)';$('cancelGoalEdit').classList.remove('hidden');syncMetric();$('goalTitle').focus();
}
export function renderRumboGoals(){
  const zone=$('rumboGoals');if(!zone)return;
  if((editingState&&editingState!==Data.getState())||formOwner!==scope()){resetForm();showMessage('La cuenta cambió. Se canceló la edición anterior.');}
  formOwner=scope();zone.replaceChildren();for(const control of $('goalForm').elements)control.disabled=!Data.getState().profile?.onboarded;
  if(!Data.getState().profile?.onboarded){zone.textContent='Cuenta sin configurar. Espera la sincronización o configura tu perfil.';return;}
  const account=scope(),rumbo=current(), goals=Array.isArray(rumbo.goals)?rumbo.goals:[],now=Date.now(),owner=Data.getState();
  if(!goals.length)zone.append(node('p','Todavía no hay metas.'));
  for(const goal of goals){
    const rule=goal.revisions.at(-1), progress=goalProgress(goal,rumbo.items,now);
    const article=node('article');article.className='card';article.append(node('h3',goal.title),node('p',`Meta ${periodNames[rule.period]} · ${progress.count} de ${progress.target} ${rule.metric==='minutes'?'minutos':'unidades'}`),node('p',goalSuggestion(progress)));
    const bar=node('progress');bar.max=progress.target;bar.value=Math.min(progress.target,progress.count);bar.setAttribute('aria-label','Progreso confirmado');bar.style.width='100%';article.append(bar);
    const assertOwner=()=>{if(Data.getState()!==owner)throw new Error('ACCOUNT_CHANGED');assertCurrent(account);};
    if(goal.archivedAt!=null){article.append(node('p','Archivada (historial conservado).'));}
    else {
      if(rule.kind==='manual'){
        const label=node('label','Unidades confirmadas hoy (reemplaza la cifra del día, no suma dos veces):');const number=node('input');number.type='number';number.min='0';number.max='1000000';number.step='1';number.className='input-control';
        const today=dayKey(now,rule.timeZone), existing=goal.records.find(x=>x.ruleId===(rule.recordScope??rule.id)&&x.day===today);
        number.value=existing?.count??'';label.append(number);article.append(label,button('Confirmar registro',()=>safely(()=>{assertOwner();if(number.value===''||!number.checkValidity())throw new Error('INVALID');persist(confirmDailyCount(current(),goal.id,Number(number.value),Date.now(),uuid()));showMessage('Registro guardado.');})));
      }
      article.append(button('Editar',()=>safely(()=>{assertOwner();edit(goal);})),button('Archivar',()=>safely(()=>{assertOwner();persist(archiveGoal(current(),goal.id,Date.now(),uuid()));if(editing===goal.id)resetForm();showMessage('Meta archivada; historial conservado.');})));
    }
    if(goal.revisions.length>1){
      const history=node('details');history.append(node('summary','Metas anteriores (último periodo de cada versión)'));
      goal.revisions.slice(0,-1).forEach((r,i)=>{const p=goalProgress(goal,rumbo.items,now,i);history.append(node('p',`${new Date(r.effectiveAt).toLocaleDateString('es-MX')}: ${p.count}/${r.target} · ${periodNames[r.period]}`));});article.append(history);
    }
    zone.append(article);
  }
  const log=$('goalTechnicalLog');log.replaceChildren();
  for(const event of readTechnicalLog(rumbo))log.append(node('li',`${new Date(event.at).toLocaleString('es-MX')} · ${eventNames[event.event]}`));
}
export function initRumboGoals(){
  const form=$('goalForm');if(!form||form.dataset.bound)return;
  form.dataset.bound='1';$('goalKind').addEventListener('change',syncMetric);$('cancelGoalEdit').addEventListener('click',resetForm);
  form.addEventListener('submit',e=>{e.preventDefault();safely(()=>{
    if(editing&&editingState!==Data.getState())throw new Error('ACCOUNT_CHANGED');assertCurrent(formOwner);
    const rumbo=current(),previous=rumbo.goals?.find(g=>g.id===editing);
    const input={title:$('goalTitle').value,kind:$('goalKind').value,metric:$('goalMetric').value,period:$('goalPeriod').value,target:Number($('goalTarget').value),timeZone:previous?.revisions.at(-1).timeZone||tz()};
    const now=Date.now();persist(editing?updateGoal(rumbo,editing,input,now,uuid()):createGoal(rumbo,input,now,uuid()));resetForm();showMessage('Meta guardada.');
  });});
  syncMetric();renderRumboGoals();
}
