// Objetivos personales: leen registros confirmados de agenda; no escriben dinero.
const KINDS = ['study', 'exercise', 'manual'];
const PERIODS = ['daily', 'weekly', 'monthly', 'total'];
const EVENTS = ['goal-created', 'goal-updated', 'goal-archived', 'record-confirmed', 'record-corrected'];
const fail = code => { throw new Error(code); };
const validTime = timestamp => Number.isSafeInteger(timestamp) && timestamp >= 0 && timestamp <= 8640000000000000;
const idValid = id => typeof id === 'string' && id.length > 0 && id.length <= 150;
const validZone = zone => {
  if(typeof zone !== 'string' || zone.length > 100) return false;
  try { new Intl.DateTimeFormat('en', {timeZone:zone}); return true; } catch { return false; }
};
export function dayKey(timestamp, timeZone) {
  if(!validTime(timestamp) || !validZone(timeZone)) fail('GOAL_DATE');
  const parts = new Intl.DateTimeFormat('en-CA', {timeZone, year:'numeric', month:'2-digit', day:'2-digit'}).formatToParts(new Date(timestamp));
  const part = name => parts.find(p => p.type === name)?.value;
  return [part('year'), part('month'), part('day')].join('-');
}
function periodKey(timestamp, rule) {
  if(rule.period === 'total') return 'total';
  const day = dayKey(timestamp, rule.timeZone);
  if(rule.period === 'daily') return day;
  if(rule.period === 'monthly') return day.slice(0,7);
  const monday = new Date(day + 'T00:00:00Z');
  monday.setUTCDate(monday.getUTCDate() - (monday.getUTCDay()+6)%7);
  return monday.toISOString().slice(0,10);
}
function validateRule(rule, effectiveAt) {
  const {kind, metric, period, target, timeZone} = rule;
  if(!KINDS.includes(kind) || !PERIODS.includes(period) ||
     !(kind === 'manual' ? metric === 'count' : ['count','minutes'].includes(metric)) ||
     !Number.isSafeInteger(target) || target < 1 || target > 1000000 ||
     !validZone(timeZone) || !validTime(effectiveAt)) fail('GOAL_RULE');
  return {kind, metric, period, target, timeZone, effectiveAt};
}
function titleOf(name) {
  if(typeof name !== 'string' || !name.trim() || name.trim().length > 100) fail('GOAL_NAME');
  return name.trim();
}
function withLog(rumbo, event, eventId, now) {
  if(!EVENTS.includes(event) || !idValid(eventId) || !validTime(now)) fail('GOAL_LOG');
  // Only allowlisted event codes, timestamps, opaque IDs; no titles, notes, input or errors.
  const log = Array.isArray(rumbo.log) ? rumbo.log : [];
  const entry = {id: eventId, event, at: now};
  return {...rumbo, log: [...log.filter(x => x.id !== eventId),entry].slice(-100)};
}
function findGoal(rumbo,id) {
  const goal = (rumbo.goals || []).find(g => g.id === id);
  if(!goal || goal.archivedAt != null) fail('GOAL_NOT_FOUND');
  return goal;
}
function replaceGoal(rumbo,goal) {
  return {...rumbo,goals: (rumbo.goals || []).map(g => g.id===goal.id ? goal : g)};
}
export function createGoal(rumbo, input, now, id) {
  if(!idValid(id) || (rumbo.goals || []).some(g => g.id === id)) fail('GOAL_DUPLICATE');
  const rule = {...validateRule(input, now), id, since:now, recordScope:id};
  const goal = {id, title:titleOf(input.title), createdAt:now, revisions:[rule], records:[], archivedAt:null};
  return withLog({...rumbo,goals:[...(rumbo.goals||[]),goal]},'goal-created',id,now);
}
export function updateGoal(rumbo,id,input,now,eventId) {
  const goal = findGoal(rumbo,id), previous = goal.revisions.at(-1);
  if(!idValid(eventId) || goal.revisions.some(x=>x.id===eventId) || now < previous.effectiveAt) fail('GOAL_DATE');
  const rule = {...validateRule(input,now), id:eventId};
  const sameSource = ['kind','metric','period','timeZone'].every(k=>previous[k]===rule[k]);
  rule.since = sameSource ? (previous.since ?? previous.effectiveAt) : now;
  rule.recordScope = sameSource ? (previous.recordScope ?? previous.id) : eventId;
  // Keep older periods, observations and policy intact. Only genuinely changed rules restart counting.
  const title = titleOf(input.title);
  const same = ['kind','metric','period','target','timeZone'].every(k=>previous[k]===rule[k]);
  if(same && title===goal.title) return rumbo;
  const revised = {...goal,title,revisions:same?goal.revisions:[...goal.revisions,rule]};
  return withLog(replaceGoal(rumbo,revised),'goal-updated',eventId,now);
}
export function archiveGoal(rumbo,id,now,eventId) {
  const goal = findGoal(rumbo,id);
  if(now < goal.revisions.at(-1).effectiveAt) fail('GOAL_DATE');
  return withLog(replaceGoal(rumbo,{...goal,archivedAt:now}),'goal-archived',eventId,now);
}
export function confirmDailyCount(rumbo,id,count,now,eventId) {
  const goal = findGoal(rumbo,id), rule = goal.revisions.at(-1);
  if(rule.kind !== 'manual' || !Number.isSafeInteger(count) || count < 0 || count > 1000000 || !validTime(now) || now < rule.effectiveAt) fail('GOAL_RECORD');
  const day = dayKey(now,rule.timeZone);
  const recordScope=rule.recordScope??rule.id;
  const recordId = JSON.stringify([recordScope,day]);
  const records = goal.records || [], previous = records.find(r=>r.id===recordId);
  if(previous && now < previous.at) fail('GOAL_DATE');
  if(previous?.count===count) return rumbo;
  const record = {id:recordId,ruleId:recordScope,day,at:now,count};
  return withLog(replaceGoal(rumbo,{...goal,records:[...records.filter(r=>r.id!==record.id),record]}),previous?'record-corrected':'record-confirmed',eventId,now);
}
export function goalProgress(goal, items, now, ruleIndex=goal.revisions.length-1) {
  const rule = goal.revisions[ruleIndex];
  if(!rule || now < rule.effectiveAt) return {count:0,observations:0,target:rule?.target ?? 0,unit:rule?.metric ?? 'count',status:'insufficient'};
  const end = Math.min(now, (goal.revisions[ruleIndex+1]?.effectiveAt ?? Infinity)-1, (goal.archivedAt ?? Infinity)-1);
  if(end < rule.effectiveAt) return {count:0,observations:0,target:rule.target,unit:rule.metric,status:'insufficient'};
  const period = periodKey(end,rule);
  const eligible = at => validTime(at) && at >= (rule.since ?? rule.effectiveAt) && at <= end && periodKey(at,rule) === period;
  const rows = rule.kind==='manual'
    ? (goal.records||[]).filter(r=>r.ruleId===(rule.recordScope??rule.id)&&Number.isSafeInteger(r.count)&&r.count>=0&&eligible(r.at))
    : (Array.isArray(items)?items:[]).filter(r=>r.state==='done'&&r.kind===rule.kind&&validTime(r.inicio)&&validTime(r.fin)&&r.fin>=r.inicio&&r.durationMs===r.fin-r.inicio&&eligible(r.fin));
  const unique = new Map(rows.filter(r=>idValid(r.id)).map(r=>[r.id,r]));
  const total = [...unique.values()].reduce((sum,r)=>sum+(rule.kind==='manual'?r.count:rule.metric==='minutes'?r.durationMs:1),0);
  const count = rule.metric==='minutes'?Math.floor(total/60000):total;
  return {count, observations:unique.size,target:rule.target,unit:rule.metric,status:unique.size===0?'insufficient':count>=rule.target?'met':'open'};
}
export function goalSuggestion(progress) {
  if(progress.status==='insufficient') return 'Sin registros confirmados en este periodo. No hay datos suficientes para sugerir un ritmo.';
  if(progress.status==='met') return 'Meta del periodo alcanzada según los registros confirmados.';
  const rest = progress.target-progress.count;
  return `Según los registros confirmados faltan ${rest} ${progress.unit==='minutes'?'minutos':'unidades'} para la meta del periodo.`;
}
export function readTechnicalLog(rumbo) {
  return (Array.isArray(rumbo?.log)?rumbo.log:[]).filter(x=>EVENTS.includes(x?.event)&&validTime(x.at))
    .sort((a,b)=>b.at-a.at).slice(0,100).map(({event,at})=>({event,at}));
}
