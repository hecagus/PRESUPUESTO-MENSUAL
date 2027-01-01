// Capturas locales: sólo los campos explícitos pueden llegar al libro canónico.
import * as Data from '../02_data.js';
import {financialFreshness} from '../29_financial_freshness.js';
import {accountLedgerBalance} from './financial-rules.js';
import {periodIdFor, COMPENSATIONS, STORAGE_KEY} from '../01_consts_utils.js';

const clean=s=>String(s??'').trim();
const norm=s=>clean(s).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
const dateOnly=s=>{
  let m=clean(s).match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if(!m)return '';
  const d=new Date(+m[1],+m[2]-1,+m[3]);
  return d.getFullYear()===+m[1]&&d.getMonth()===+m[2]-1&&d.getDate()===+m[3]?clean(s):'';
};
const dateFromText=s=>{
  const a=clean(s).match(/^(\d{4})[-/]([01]\d)[-/]([0-3]\d)$/);
  const b=clean(s).match(/^([0-3]?\d)[/-]([01]?\d)[/-](\d{4})$/);
  return a?dateOnly([a[1],a[2],a[3]].join('-')):b?dateOnly([b[3],b[2].padStart(2,'0'),b[1].padStart(2,'0')].join('-')):'';
};
const amountFromText=s=>{
  const value=clean(s).replace(/^\$\s*/,'').replace(/\s*(?:MXN|pesos)$/i,'');
  if(!/^-?(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/.test(value))return '';
  return value.replaceAll(',','');
};
const validTime=s=>/^([01]\d|2[0-3]):[0-5]\d$/.test(clean(s))?clean(s):'';
export function parseCaptureText(text){
  // Labels are deliberately conservative: contradictory/repeated values require manual review.
  const found={};
  for(const line of String(text??'').split(/\r?\n/)){
    const m=line.trim().match(/^([^:]+):\s*(.+)$/);if(!m)continue;
    const key=norm(m[1]);let field,value=m[2].trim();
    if(['fecha','dia'].includes(key)){field='date';value=dateFromText(value);}
    else if(['inicio','entrada','hora de entrada'].includes(key)){field='start';value=validTime(value);}
    else if(['fin','salida','hora de salida'].includes(key)){field='end';value=validTime(value);}
    else if(['fuente','empresa','origen'].includes(key))field='source';
    else if(['cuenta','destino'].includes(key))field='account';
    else if(['km inicial','kilometraje inicial'].includes(key)){field='kmStart';value=amountFromText(value);}
    else if(['km final','kilometraje final'].includes(key)){field='kmEnd';value=amountFromText(value);}
    else if(['saldo','saldo disponible','saldo actual','ganancia','ganancia neta','deposito','importe','monto'].includes(key)){
      field='amount';value=amountFromText(value);
      const type=key.startsWith('saldo')?'balance':key.startsWith('ganancia')?'earning':key==='deposito'?'deposit':'';
      if(type)(found.kind??=new Set()).add(type);
    }else if(key==='tipo'){field='kind';value=({turno:'shift',ganancia:'earning',deposito:'deposit',saldo:'balance'})[norm(value)]||'';}
    if(field)(found[field]??=new Set()).add(value);
  }
  if(found.start&&found.end)(found.kind??=new Set()).add('shift');
  const result={},ambiguous=[];
  for(const [field,values] of Object.entries(found)){
    if(values.size===1&&[...values][0]!=='')result[field]=[...values][0];else ambiguous.push(field);
  }
  return {values:result,ambiguous};
}
export function matchCaptureLabels(parsed,state=Data.getState()){
  const values={...parsed.values},ambiguous=[...parsed.ambiguous];
  for(const [field,list,out] of [['source',state.workSources,'sourceId'],['account',state.accounts,'accountId']]){
    if(!values[field])continue;
    const matches=(list||[]).filter(x=>x.active!==false&&norm(x.name)===norm(values[field]));
    if(matches.length===1)values[out]=matches[0].id;else ambiguous.push(out);
  }
  return {values,ambiguous};
}
export async function sha256(bytes){
  if(!globalThis.crypto?.subtle)throw new Error('Cifrado local no disponible');
  const hash=await crypto.subtle.digest('SHA-256',typeof bytes==='string'?new TextEncoder().encode(bytes):bytes);
  return [...new Uint8Array(hash)].map(x=>x.toString(16).padStart(2,'0')).join('');
}
const snapshot=state=>JSON.stringify({turnos:state.turnos,movimientos:state.movimientos,fondos:state.fondosCombustibleEmpresa,cargas:state.cargasCombustible,active:state.activeActivity,accounts:state.accounts,sources:state.workSources,km:state.parametros?.ultimoKM,freshness:state.financialPlan?.freshness,captures:state.captureRegistry});
const fail=message=>{throw new Error(message);};
const number=(value,allowNegative=false)=>{
  if(clean(value)===''||!/^-?\d+(?:\.\d{1,2})?$/.test(clean(value)))fail('Importe no válido');
  const n=Number(value);if(!Number.isFinite(n)||Math.abs(n)>1e12||(!allowNegative&&n<0))fail('Importe fuera de rango');
  return n;
};
const iso=(d,t='00:00')=>new Date(d+'T'+t+':00').toISOString();
const localDay=v=>{const d=new Date(v);return Number.isFinite(d.getTime())?`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`:'';};
const registry=s=>Array.isArray(s.captureRegistry)?s.captureRegistry:[];
const persisted=()=>({raw:localStorage.getItem(STORAGE_KEY),owner:localStorage.getItem('presupuesto_state_owner_v1')});
const stateOwners=new WeakMap();
function requirePersisted(s,expected=null){
  const actual=persisted();
  if(stateOwners.has(s)&&stateOwners.get(s)!==actual.owner)fail('La cuenta cambió. Recarga antes de guardar.');
  if(!stateOwners.has(s))stateOwners.set(s,actual.owner);
  if(expected&&(actual.owner!==expected.owner||actual.raw!==expected.raw))fail('Los datos o la cuenta cambiaron en otra pestaña. Recarga antes de guardar.');
  if(actual.raw!==JSON.stringify(s))fail('Los datos cambiaron. Recarga antes de guardar.');
  return actual;
}
function requireCurrent(s,now){if(financialFreshness(s,now).stale)fail('Completa primero la auditoría financiera de siete días.');}
function sameRecordedDay(row,date){return localDay(row.fecha??row.fin)===date;}
function accountFor(s,id){const a=s.accounts.find(a=>a.id===id&&a.active!==false);if(!a)fail('Selecciona una cuenta explícita y activa.');return a;}
function sourceFor(s,id){const source=s.workSources.find(a=>a.id===id&&a.active!==false&&a.status!=='paused'&&a.status!=='ended');if(!source)fail('Selecciona una fuente laboral activa.');return source;}
function checkReplay(s,hash,key){if(registry(s).some(r=>r.id===key||r.imageHash===hash))fail('Captura ya registrada o revertida: revisa Historial.');}
export async function prepareCapture(input,imageHash,state=Data.getState(),now=new Date()){
  const before=snapshot(state),stored=requirePersisted(state);
  requireCurrent(state,now);
  if(!/^[a-f0-9]{64}$/.test(imageHash??''))fail('Selecciona una imagen válida.');
  if(!['shift','earning','deposit','balance'].includes(input.kind))fail('Selecciona el tipo de captura.');
  const date=dateOnly(input.date);if(!date||date>localDay(now))fail('Fecha inválida o futura.');
  if(input.kind==='balance'&&date!==localDay(now))fail('Confirma un saldo de hoy; la conciliación histórica requiere auditoría.');
  const kind=input.kind;
  const source=kind==='balance'?null:sourceFor(state,input.sourceId);
  const account=kind==='shift'?null:accountFor(state,input.accountId);
  const normalized={kind,date,sourceId:source?.id??null,accountId:account?.id??null};
  if(kind==='shift'){
    const start=validTime(input.start),end=validTime(input.end);
    if(!start||!end||start>=end||new Date(iso(date,end))>now)fail('Confirma las horas de inicio y fin del mismo día (fin no futuro).');
    const inicio=Date.parse(iso(date,start)),fin=Date.parse(iso(date,end));
    if(state.activeActivity||state.turnoActivo)fail('Finaliza primero el turno activo desde Trabajo.');
    if(state.turnos.some(t=>inicio<Number(t.fin)&&fin>Number(t.inicio)))fail('El turno coincide con otro registro.');
    normalized.inicio=inicio;normalized.fin=fin;
    if(source.trackDistance){
      const kmStart=number(input.kmStart),kmEnd=number(input.kmEnd);
      if(kmEnd<kmStart||kmEnd<=0)fail('Kilometraje inválido.');
      normalized.kmStart=kmStart;normalized.kmEnd=kmEnd;
    }
  }else{
    const amount=number(input.amount,kind==='balance');normalized.amount=amount;
    if(kind!=='balance'&&amount<=0)fail('Confirma un importe positivo.');
    if(kind==='balance'){
      if(account.ownership==='third_party')fail('Usa la conciliación del fondo empresarial, no un saldo personal.');
      normalized.previousBalance=accountLedgerBalance(state,account.id,now);
    } else {
      if(input.received!==true)fail('Confirma que el dinero fue efectivamente recibido; una ganancia estimada no es un ingreso.');
      if(kind==='deposit'&&account.ownership==='third_party'){
        if(source.fuelPayer!=='company'||source.fundAccountId!==account.id)fail('El fondo no pertenece a esa fuente.');
        if(state.fondosCombustibleEmpresa.some(m=>m.sourceId===source.id&&m.accountId===account.id&&Number(m.monto)===amount&&sameRecordedDay(m,date)))fail('Posible depósito duplicado.');
      }else{
        if(account.ownership==='third_party')fail('Una ganancia no puede anotarse como fondo empresarial.');
        if(kind==='deposit'&&input.external!==true)fail('Confirma que es dinero externo; usa Cuentas para transferencias propias.');
        if(state.movimientos.some(m=>m.tipo==='ingreso'&&m.sourceId===source.id&&Number(m.monto)===amount&&sameRecordedDay(m,date)))fail('Posible ingreso duplicado; revisa el turno o el pago anterior.');
        if(!COMPENSATIONS[source.compensation]?.captureOnActivity){
          const periodo=periodIdFor(source.compensation,new Date(iso(date)));
          if(state.movimientos.some(m=>m.tipo==='ingreso'&&m.sourceId===source.id&&m.periodo===periodo&&m.paymentKind==='source_period'))fail('Ese periodo ya fue pagado.');
        }
      }
    }
  }
  // Identity is semantic, not tied to file bytes; concurrent duplicate image crops share ID.
  const {previousBalance,...identity}=normalized;
  if(kind==='earning'||(kind==='deposit'&&account.ownership!=='third_party')){identity.kind='receipt';delete identity.accountId;}
  if(kind==='shift'){delete identity.kmStart;delete identity.kmEnd;}
  const id='capture-'+await sha256(JSON.stringify(identity));
  checkReplay(state,imageHash,id);
  requirePersisted(state,stored);
  if(snapshot(state)!==before||Data.getState()!==state)fail('Los datos cambiaron. Revisa nuevamente.');
  return Object.freeze({id,imageHash,normalized:Object.freeze(normalized),state,stored:Object.freeze(stored),expected:before,now:now.toISOString()});
}
function transaction(state,apply){
  const old=structuredClone(state);
  try{const result=apply();Data.sanearDatos();return result;}
  catch(err){for(const k of Object.keys(state))delete state[k];Object.assign(state,old);try{Data.saveData();}catch{}throw err;}
}
export function commitCapture(preview,now=new Date()){
  const s=Data.getState(),p=preview?.normalized;
  if(!p||s!==preview.state||snapshot(s)!==preview.expected)fail('Los datos cambiaron. Vuelve a generar la vista previa.');
  requirePersisted(s,preview.stored);requireCurrent(s,now);checkReplay(s,preview.imageHash,preview.id);
  if(p.kind==='balance'&&p.date!==localDay(now))fail('El saldo debe confirmarse hoy.');
  return transaction(s,()=>{
    const rows=[],id=preview.id,source=s.workSources.find(x=>x.id===p.sourceId),frozenTime=preview.now;
    const push=(bucket,row)=>{s[bucket].push(row);rows.push({bucket,id:row.id, expected:structuredClone(row)});};
    const previousKm=s.parametros.ultimoKM,previousKmConfigured=s.parametros.kmInicialConfigurado;
    const freshnessBefore=structuredClone(s.financialPlan?.freshness??null);
    if(p.kind==='shift'){
      const fee=source.compensation;
      push('turnos',{id,inicio:p.inicio,fin:p.fin,fecha:new Date(p.fin).toISOString(),sourceId:p.sourceId,fuente:p.sourceId,duracionMin:(p.fin-p.inicio)/60000,duracionHoras:(p.fin-p.inicio)/3600000,ganancia:null,kmInicial:p.kmStart??null,kmFinal:p.kmEnd??null,kmRecorrido:p.kmEnd==null?0:p.kmEnd-p.kmStart,compensacion:fee,periodo:periodIdFor(fee,p.fin),captureId:id});
    }else if(p.kind==='balance'){
      const delta=Math.round((p.amount-p.previousBalance)*100)/100;
      if(delta!==0)push('movimientos',{id,fecha:frozenTime,tipo:delta>0?'ingreso':'gasto',desc:'Ajuste de conciliación por captura',monto:Math.abs(delta),categoria:'Sistema',accountId:p.accountId,affectsPersonal:true,movementKind:'reconciliation',captureId:id,reconciliation:{auditedAt:frozenTime,previousBalance:p.previousBalance,confirmedBalance:p.amount}});
    }else if(p.kind==='deposit'&&s.accounts.find(a=>a.id===p.accountId).ownership==='third_party'){
      push('fondosCombustibleEmpresa',{id,fecha:iso(p.date),tipo:'deposito',desc:'Depósito empresarial confirmado',monto:p.amount,sourceId:p.sourceId,fuente:p.sourceId,accountId:p.accountId,captureId:id});
    }else{
      const fee=source.compensation,periodo=periodIdFor(fee,new Date(iso(p.date)));
      push('movimientos',{id,fecha:iso(p.date),tipo:'ingreso',desc:p.kind==='earning'?'Ganancia recibida · '+source.name:'Depósito externo · '+source.name,monto:p.amount,categoria:'Trabajo',accountId:p.accountId,affectsPersonal:true,movementKind:'universal',sourceId:p.sourceId,fuente:p.sourceId,periodo,...(!COMPENSATIONS[fee]?.captureOnActivity?{paymentKind:'source_period'}:{}),captureId:id});
    }
    s.captureRegistry=[...registry(s),{id,imageHash:preview.imageHash,kind:p.kind,status:'confirmed',date:p.date,confirmedAt:frozenTime,rows,previousKm,previousKmConfigured,kmEnd:p.kmEnd??null,freshnessBefore}];
    return {id,rows};
  });
}
export function undoCapture(id,now=new Date(),expectedOwner=localStorage.getItem('presupuesto_state_owner_v1')){
  const s=Data.getState(),r=registry(s).find(x=>x.id===id&&x.status==='confirmed');
  if(!r)fail('Captura no disponible para revertir.');
  if(localStorage.getItem('presupuesto_state_owner_v1')!==expectedOwner)fail('La cuenta cambió. Recarga antes de revertir.');
  requirePersisted(s);
  // Never remove an edited/missing or unrelated record. Reconciliation has dependencies.
  const allowed=new Set(['turnos','movimientos','fondosCombustibleEmpresa']);
  const entries=r.rows.map(({bucket,id:rowId,expected})=>{
    if(!allowed.has(bucket))fail('Registro no reconocido.');
    const row=s[bucket].find(x=>x.id===rowId&&x.captureId===r.id);
    if(!row||!expected||Object.keys(expected).some(k=>JSON.stringify(row[k])!==JSON.stringify(expected[k])))fail('El registro cambió. Revisa el historial antes de revertir.');
    return {bucket,row};
  });
  for(const {bucket,row} of entries){
    if(bucket==='movimientos'&&row.movementKind==='reconciliation'&&s.movimientos.some(m=>m.id!==row.id&&(m.accountId===row.accountId||m.fromAccountId===row.accountId||m.toAccountId===row.accountId)&&new Date(m.fecha)>=new Date(row.fecha)))fail('Existen movimientos posteriores al saldo conciliado. Revisa la cuenta.');
    if(bucket==='fondosCombustibleEmpresa'&&(accountLedgerBalance(s,row.accountId,now)-row.monto < -0.005||s.cargasCombustible.some(c=>c.accountId===row.accountId&&c.pagador==='empresa'&&new Date(c.fecha)>=new Date(row.fecha))))fail('Existe consumo del fondo posterior o saldo insuficiente; requiere conciliación manual.');
    if(bucket==='turnos'&&r.kmEnd!=null&&(s.activeActivity||s.parametros.ultimoKM!==Math.max(r.kmEnd,r.previousKm)||s.turnos.some(t=>t.id!==row.id&&t.fin>row.fin)||s.cargasCombustible.some(c=>new Date(c.fecha)>new Date(row.fin))))fail('Hay kilometraje posterior; requiere revisión manual.');
  }
  const freshness=structuredClone(s.financialPlan?.freshness??null);
  transaction(s,()=>{
    for(const {bucket,row} of entries)s[bucket]=s[bucket].filter(x=>x.id!==row.id);
    if(r.kmEnd!=null){s.parametros.ultimoKM=r.previousKm;s.parametros.kmInicialConfigurado=r.previousKmConfigured;}
    s.captureRegistry=registry(s).map(x=>x.id===id?{...x,status:'reverted',revertedAt:now.toISOString()}:x);
  });
  // Undo is not a new financial observation; preserve the previous confirmation conservatively.
  if(s.financialPlan){
    const after=v=>Boolean(v)&&new Date(v)>new Date(r.confirmedAt);
    const newerObservation=after(freshness?.lastAuditedAt)||registry(s).some(c=>c.status==='confirmed'&&c.kind!=='balance'&&after(c.confirmedAt))||[...s.movimientos.filter(m=>m.categoria!=='Sistema'),...s.turnos].some(row=>after(row.recordedAt??row.fin??row.fecha));
    s.financialPlan.freshness=newerObservation?freshness??{}:r.freshnessBefore??{};
    Data.saveData();
  }
  return id;
}
