/* v2.3.0 - Cuentas reales, transferencias y movimientos universales. */
import { safeFloat, uuid, ACCOUNT_TYPES, periodIdFor } from './01_consts_utils.js';
import { getState, saveData, sanearDatos } from './02_data.js';
import { personalCash, actualPaymentDate, accountLedgerBalance, evaluateAccountOutflow } from './domain/financial-rules.js';

const EPS=0.005;
const MAX_MONEY=1e8;
const BASE_ACCOUNT_ID='acct-personal';
const text=(value,code='DESCRIPCION_INVALIDA')=>{const v=String(value??'').trim();if(!v)throw new Error(code);return v;};
const positive=(value,code='MONTO_INVALIDO')=>{const n=safeFloat(value);if(!(n>0)||n>MAX_MONEY)throw new Error(code);return n;};

function normalizeAccount(a){
  const type=ACCOUNT_TYPES[a?.type]?a.type:(a?.ownership==='third_party'?'third_party':'cash');
  const limit=type==='credit'?Math.max(0,safeFloat(a?.creditLimit)):0;
  return {
    ...a,
    name:String(a?.name||'Cuenta').trim()||'Cuenta',
    type,
    ownership:a?.ownership==='third_party'?'third_party':'personal',
    ...(type==='credit'?{creditLimit:limit}:{}),
    active:a?.active!==false,
    createdAt:a?.createdAt||null
  };
}

export function ensureAccountsEngine(){
  const state=getState();let changed=false;
  state.accounts=Array.isArray(state.accounts)?state.accounts.map(normalizeAccount):[];
  for(const m of state.movimientos||[]){
    if(m.tipo==='transferencia'){
      if(!m.fromAccountId&&m.accountId){m.fromAccountId=m.accountId;changed=true;}
      if(!m.transferId){m.transferId=m.id;changed=true;}
      if(m.affectsPersonal!==false){m.affectsPersonal=false;changed=true;}
    }
  }
  if(changed)saveData();
  return state.accounts;
}

export const accountTypeLabel=type=>ACCOUNT_TYPES[type]||'Cuenta';
export const getPersonalAccounts=({activeOnly=false}={})=>ensureAccountsEngine().filter(a=>a.ownership!=='third_party'&&(!activeOnly||a.active!==false));

export function accountBalance(accountId,now=new Date()){
  ensureAccountsEngine();return accountLedgerBalance(getState(),accountId,now);
}

export function checkAccountOutflow(accountId,amount,{now=new Date(),allowOverdraft=false}={}){
  ensureAccountsEngine();return evaluateAccountOutflow(getState(),accountId,amount,{now,allowOverdraft});
}

export function personalCashTotal(now=new Date()){ensureAccountsEngine();return personalCash(getState(),now);}

export function createPersonalAccount({name,type='bank',creditLimit=0}={}){
  ensureAccountsEngine();const state=getState();
  const n=text(name,'NOMBRE_INVALIDO');
  if(state.accounts.some(a=>a.ownership!=='third_party'&&a.name.toLowerCase()===n.toLowerCase()))throw new Error('CUENTA_DUPLICADA');
  const resolvedType=ACCOUNT_TYPES[type]&&type!=='third_party'?type:'bank';
  const limit=resolvedType==='credit'?Math.max(0,safeFloat(creditLimit)):0;
  if(resolvedType==='credit'&&limit>MAX_MONEY)throw new Error('MONTO_INVALIDO');
  const account={id:uuid(),name:n,type:resolvedType,ownership:'personal',...(resolvedType==='credit'?{creditLimit:limit}:{}),active:true,createdAt:new Date().toISOString()};
  state.accounts.push(account);saveData();return account;
}

export function setAccountActive(accountId,active){
  ensureAccountsEngine();const state=getState(),account=state.accounts.find(a=>a.id===accountId&&a.ownership!=='third_party');
  if(!account)throw new Error('CUENTA_NO_ENCONTRADA');
  if(!active&&accountId===BASE_ACCOUNT_ID)throw new Error('CUENTA_BASE');
  if(!active&&Math.abs(accountBalance(accountId))>EPS)throw new Error('CUENTA_CON_SALDO');
  account.active=Boolean(active);saveData();return account;
}

export function recordUniversalMovement({type,description,amount,accountId,category='Otros',sourceId=null,householdExpenseId=null,tags=[],date=new Date(),operatingPayment=null,operationId=null,enforceOverdraft=false,allowOverdraft=false}={}){
  const normalizedSourceId=sourceId||null,normalizedHouseholdId=householdExpenseId||null;
  const existing=operationId&&(getState().movimientos||[]).find(m=>m.operationId===operationId);
  if(existing){
    if(existing.accountId!==accountId||existing.monto!==safeFloat(amount)||(existing.sourceId||null)!==normalizedSourceId||(existing.householdExpenseId||null)!==normalizedHouseholdId)throw new Error('OPERACION_INCOMPATIBLE');
    return existing;
  }
  ensureAccountsEngine();const state=getState(),account=state.accounts.find(a=>a.id===accountId&&a.ownership!=='third_party'&&a.active!==false);
  if(!account)throw new Error('CUENTA_NO_ENCONTRADA');
  const tipo=type==='income'?'ingreso':type==='expense'?'gasto':null;if(!tipo)throw new Error('TIPO_MOVIMIENTO_INVALIDO');
  const workSource=normalizedSourceId?(state.workSources||[]).find(s=>s.id===normalizedSourceId)||null:null;
  if(normalizedSourceId&&!workSource)throw new Error('FUENTE_NO_ENCONTRADA');
  let householdItem=null;
  if(normalizedHouseholdId){
    if(tipo!=='gasto')throw new Error('GASTO_HOGAR_NO_ENCONTRADO');
    householdItem=(state.financialPlan?.householdExpenses||[]).find(x=>x.id===normalizedHouseholdId&&x.active!==false)||null;
    if(!householdItem||householdItem.priority==='obligatory')throw new Error('GASTO_HOGAR_NO_ENCONTRADO');
  }
  const recordedDate=actualPaymentDate(date);
  const amt=positive(amount);
  if(tipo==='gasto'&&enforceOverdraft){
    const check=evaluateAccountOutflow(state,accountId,amt,{now:recordedDate,allowOverdraft});
    if(!check.ok)throw new Error(check.code);
  }
  let periodFields={};
  if(tipo==='ingreso'&&workSource&&workSource.kind==='employment'&&['daily','weekly','biweekly','monthly'].includes(workSource.compensation)){
    const periodo=periodIdFor(workSource.compensation,recordedDate);
    const alreadyPaid=(state.movimientos||[]).some(m=>m.tipo==='ingreso'&&m.sourceId===workSource.id&&m.periodo===periodo&&m.paymentKind==='source_period'&&!m.voided);
    if(!alreadyPaid)periodFields={periodo,paymentKind:'source_period'};
  }
  const movement={
    id:operationId?`payment-${encodeURIComponent(operationId)}`:uuid(),...(operationId?{operationId}:{}),fecha:recordedDate.toISOString(),tipo,desc:text(description),monto:amt,categoria:String(category||householdItem?.category||'Otros'),
    sourceId:normalizedSourceId,fuente:normalizedSourceId||'personal',accountId,affectsPersonal:true,movementKind:'universal',
    ...periodFields,
    ...(householdItem?{householdExpenseId:householdItem.id}:{}),
    tags:Array.isArray(tags)?tags.map(x=>String(x).trim()).filter(Boolean):[],
    ...(operatingPayment?{operatingObligationId:operatingPayment.id,operatingPeriod:operatingPayment.period,operatingDueDate:operatingPayment.dueDate,operatingExpectedAmount:operatingPayment.expectedAmount,...(operatingPayment.settled===true?{operatingSettled:true}:{})}:{})
  };
  state.movimientos.push(movement);sanearDatos();return movement;
}

export function transferBetweenAccounts({fromAccountId,toAccountId,amount,note=''}={}){
  ensureAccountsEngine();const state=getState(),from=state.accounts.find(a=>a.id===fromAccountId&&a.ownership!=='third_party'&&a.active!==false),to=state.accounts.find(a=>a.id===toAccountId&&a.ownership!=='third_party'&&a.active!==false);
  if(!from||!to)throw new Error('CUENTA_NO_ENCONTRADA');if(from.id===to.id)throw new Error('TRANSFERENCIA_MISMA_CUENTA');
  const m=positive(amount);if(m>accountBalance(from.id)+EPS)throw new Error('SALDO_CUENTA_INSUFICIENTE');
  const movement={
    id:uuid(),transferId:uuid(),fecha:new Date().toISOString(),tipo:'transferencia',desc:String(note||'').trim()||`Transferencia · ${from.name} → ${to.name}`,
    monto:m,categoria:'Transferencia',fromAccountId:from.id,toAccountId:to.id,accountId:null,affectsPersonal:false,movementKind:'transfer'
  };
  state.movimientos.push(movement);saveData();return movement;
}

export function isEditableUniversalMovement(m){
  if(!m||!['ingreso','gasto'].includes(m.tipo))return false;
  if(m.categoria==='Sistema'||m.movementKind==='reconciliation'||m.goalTransfer||m.legacySavingsTransfer)return false;
  if(m.debtId||m.operatingObligationId||m.commitmentId||m.householdExpectedAmount||m.householdSettled)return false;
  return true;
}

export function editUniversalMovement(movementId,patch={}){
  ensureAccountsEngine();
  const state=getState(),m=(state.movimientos||[]).find(x=>x.id===movementId);
  if(!m)throw new Error('MOVIMIENTO_NO_ENCONTRADO');
  if(!isEditableUniversalMovement(m))throw new Error('MOVIMIENTO_NO_EDITABLE');
  if(m.voided)throw new Error('MOVIMIENTO_ANULADO');
  const nextDesc=patch.description!==undefined?text(patch.description):m.desc;
  const nextAmount=patch.amount!==undefined?positive(patch.amount):safeFloat(m.monto);
  const nextAccountId=patch.accountId!==undefined?patch.accountId:m.accountId;
  const account=state.accounts.find(a=>a.id===nextAccountId&&a.ownership!=='third_party'&&a.active!==false);
  if(!account)throw new Error('CUENTA_NO_ENCONTRADA');
  const nextSourceId=patch.sourceId!==undefined?(patch.sourceId||null):(m.sourceId||null);
  if(nextSourceId&&!(state.workSources||[]).some(s=>s.id===nextSourceId))throw new Error('FUENTE_NO_ENCONTRADA');
  const nextHouseholdId=patch.householdExpenseId!==undefined?(patch.householdExpenseId||null):(m.householdExpenseId||null);
  let householdItem=null;
  if(nextHouseholdId){
    if(m.tipo!=='gasto')throw new Error('GASTO_HOGAR_NO_ENCONTRADO');
    householdItem=(state.financialPlan?.householdExpenses||[]).find(x=>x.id===nextHouseholdId&&x.active!==false)||null;
    if(!householdItem||householdItem.priority==='obligatory')throw new Error('GASTO_HOGAR_NO_ENCONTRADO');
  }
  const nextCategory=patch.category!==undefined?String(patch.category||householdItem?.category||'Otros'):m.categoria;
  const at=new Date().toISOString();
  m.auditLog=Array.isArray(m.auditLog)?m.auditLog:[];
  m.auditLog.push({
    action:'edit',at,
    before:{desc:m.desc,monto:safeFloat(m.monto),accountId:m.accountId||null,categoria:m.categoria||null,sourceId:m.sourceId||null,householdExpenseId:m.householdExpenseId||null}
  });
  m.desc=nextDesc;m.monto=nextAmount;m.accountId=nextAccountId;m.categoria=nextCategory;
  m.sourceId=nextSourceId;m.fuente=nextSourceId||'personal';
  if(nextHouseholdId)m.householdExpenseId=nextHouseholdId;else delete m.householdExpenseId;
  m.editedAt=at;
  sanearDatos();return m;
}

export function voidUniversalMovement(movementId,{reason=''}={}){
  ensureAccountsEngine();
  const state=getState(),m=(state.movimientos||[]).find(x=>x.id===movementId);
  if(!m)throw new Error('MOVIMIENTO_NO_ENCONTRADO');
  if(!isEditableUniversalMovement(m))throw new Error('MOVIMIENTO_NO_EDITABLE');
  if(m.voided)throw new Error('MOVIMIENTO_YA_ANULADO');
  const at=new Date().toISOString(),cleanReason=String(reason||'').trim();
  m.auditLog=Array.isArray(m.auditLog)?m.auditLog:[];
  m.auditLog.push({action:'void',at,reason:cleanReason});
  m.voided=true;m.voidedAt=at;m.voidReason=cleanReason;m.affectsPersonal=false;
  sanearDatos();return m;
}

export function restoreVoidedMovement(movementId){
  ensureAccountsEngine();
  const state=getState(),m=(state.movimientos||[]).find(x=>x.id===movementId);
  if(!m)throw new Error('MOVIMIENTO_NO_ENCONTRADO');
  if(!isEditableUniversalMovement(m))throw new Error('MOVIMIENTO_NO_EDITABLE');
  if(!m.voided)throw new Error('MOVIMIENTO_NO_ANULADO');
  const at=new Date().toISOString();
  m.auditLog=Array.isArray(m.auditLog)?m.auditLog:[];
  m.auditLog.push({action:'restore',at});
  m.voided=false;m.affectsPersonal=true;delete m.voidedAt;delete m.voidReason;
  sanearDatos();return m;
}

export function recentFinancialMovements(limit=30){
  ensureAccountsEngine();const state=getState();
  return [...(state.movimientos||[])].sort((a,b)=>new Date(b.fecha)-new Date(a.fecha)).slice(0,limit).map(m=>({
    ...m,
    fromAccount:m.fromAccountId?state.accounts.find(a=>a.id===m.fromAccountId)||null:null,
    toAccount:m.toAccountId?state.accounts.find(a=>a.id===m.toAccountId)||null:null,
    account:m.accountId?state.accounts.find(a=>a.id===m.accountId)||null:null
  }));
}
