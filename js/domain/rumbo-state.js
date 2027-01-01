import {plan,applyAction} from './rumbo.js';

// Agenda is independent from the financial ledger. Persist with the canonical
// account snapshot (including its offline backup and sync conflict handling).
export function agendaItems(state) {
  return Array.isArray(state?.rumbo?.items) ? state.rumbo.items : [];
}
export function planOccurrence(state,{id,kind,remindAt=null}) {
  if(agendaItems(state).some(item=>item.id===id)) throw new Error('RUMBO_OCURRENCIA_EXISTE');
  return [...agendaItems(state),plan(id,kind,remindAt)];
}
export function transitionOccurrence(state,id,action,now,until,expected=null) {
  const items=agendaItems(state),item=items.find(x=>x.id===id);
  if(!item) throw new Error('RUMBO_OCURRENCIA_NO_EXISTE');
  // Do not execute an outdated button after reload, account switch, or sync.
  if(expected&&(item.state!==expected.state||item.changedAt!==expected.changedAt||item.remindAt!==expected.remindAt))throw new Error('RUMBO_OCURRENCIA_CAMBIO');
  const next=applyAction(item,action,now,until);
  return items.map(x=>x.id===id?next:x);
}
export function formatDuration(ms) {
  const seconds=Math.max(0,Math.floor(ms/1000));
  const hours=Math.floor(seconds/3600),min=Math.floor(seconds%3600/60),sec=seconds%60;
  return `${hours}h ${String(min).padStart(2,'0')}m ${String(sec).padStart(2,'0')}s`;
}
export function dateLabel(ms){return new Intl.DateTimeFormat('es-MX',{dateStyle:'short',timeStyle:'short'}).format(ms);}

// A pilot day is a single calendar date with a successfully saved agenda
// action. It records no title, answer, amount, account identifier or count.
export function recordPilotDay(rumbo,now){
  const d=new Date(now);
  if(!Number.isFinite(d.getTime()))throw new RangeError('Fecha inválida');
  const id=`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
  const days=Array.isArray(rumbo?.pilotDays)?rumbo.pilotDays:[];
  return days.some(x=>x.id===id)?days:[...days,{id}].sort((a,b)=>a.id.localeCompare(b.id));
}
