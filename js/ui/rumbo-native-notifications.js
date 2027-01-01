// Adaptador Android local. Se selecciona exclusivamente al detectar el runtime
// Capacitor empaquetado; la PWA continúa usando su controlador web.
import { reminders } from '../domain/rumbo.js';
import { createRumboNotifications, notificationToken, PREFIX } from './rumbo-notifications.js';

const LEDGER=PREFIX+'native-ledger';
const TYPE='rumbo-preview-action';
const ACTIONS=[{id:'start',title:'Iniciar'},{id:'snooze',title:'Posponer 15 min'},{id:'skip',title:'Omitir'}];
const readLedger=storage=>JSON.parse(storage.getItem(LEDGER)||'{}');
const allocate=(token,ledger,occupied)=>{
  let id=(parseInt(token.slice(PREFIX.length,PREFIX.length+8),16)&0x7fffffff)||1;
  const used=new Set([...Object.values(ledger).map(x=>x.id),...occupied]);
  while(used.has(id))id=id===0x7fffffff?1:id+1;
  return id;
};
export function createNativeRumboNotifications(options){
  const {getState,getScope,verifyState=()=>true,threshold=()=>null,now=Date.now,
    storage=globalThis.localStorage,subtle=globalThis.crypto?.subtle,win=globalThis.window,
    doc=globalThis.document,onStatus=()=>{},plugin=globalThis.hecagusNativeNotifications}=options;
  let queue=Promise.resolve(),permission='default',timer=null,started=false,typesRegistered=false;
  // Una sola WebView en el APK; no se ejecuta el controlador Web ni se
  // solicita permiso en background. Reusar su guardián de acciones sin envío.
  const mutex={request(_name,fn){const task=queue.then(fn);queue=task.catch(()=>{});return task;}};
  const actions=createRumboNotifications({...options,lockManager:mutex,notification:null,
    serviceWorker:null,secure:false,win,doc,onStatus:()=>{}});
  async function candidates(scope){
    if(!scope||scope!==getScope()||!verifyState())return [];
    const state=getState();
    if(!state?.profile?.onboarded)return [];
    const pending=(state.rumbo?.items||[]).filter(x=>x.state==='pending'&&x.remindAt!=null);
    const due=new Map();
    for(const item of pending){
      for(const entry of reminders([item],null,item.remindAt))due.set(entry.key,{...entry,at:item.remindAt});
    }
    const shift=state.activeActivity,limit=threshold(state);
    if(shift?.id&&limit!=null){
      const at=shift.inicio+limit;
      for(const entry of reminders([],shift,at,limit))due.set(entry.key,{...entry,at});
    }
    return Promise.all([...due.values()].map(async entry=>({...entry,token:await notificationToken(scope,entry.key,subtle)})));
  }
  async function permissionStatus(){
    const p=(await plugin.checkPermissions()).display;
    permission=p==='granted'?'granted':p==='denied'?'denied':'default';
    onStatus(permission);return permission;
  }
  function tick(){return mutex.request('native',async()=>{
    try{
      if(!plugin)return onStatus('unsupported');
      const scope=getScope(),current=await permissionStatus(),entries=await candidates(scope);
      const keep=new Set(entries.map(e=>e.token)),ledger=readLedger(storage);
      const pending=(await plugin.getPending()).notifications||[];
      const delivered=(await plugin.getDeliveredNotifications()).notifications||[];
      const removeIds=new Set();
      for(const [token,record] of Object.entries(ledger)){
        if(!scope||scope!==getScope()||!keep.has(token)||current!=='granted')removeIds.add(record.id);
      }
      const cancel=pending.filter(n=>removeIds.has(n.id)).map(n=>({id:n.id}));
      if(cancel.length){
        await plugin.cancel({notifications:cancel});
        const cancelledIds=new Set(cancel.map(n=>n.id));
        // Una alarma futura cancelada de forma confirmada puede reactivarse
        // al volver a esa cuenta; nunca volver a emitir una ocurrencia vencida.
        for(const [token,record] of Object.entries(ledger))
          if(cancelledIds.has(record.id)&&record.at>now())delete ledger[token];
        storage.setItem(LEDGER,JSON.stringify(ledger));
      }
      const remove=delivered.filter(n=>removeIds.has(n.id)).map(n=>n.id);
      if(remove.length)await plugin.removeDeliveredNotificationsById({ids:remove});
      if(current!=='granted'||!scope||scope!==getScope()||!verifyState())return;
      if(!typesRegistered){
        await plugin.registerActionTypes({types:[{id:TYPE,actions:ACTIONS}]});typesRegistered=true;
      }
      for(const entry of entries){
        if(scope!==getScope()||!verifyState())break;
        if(!(await candidates(scope)).some(e=>e.token===entry.token))continue;
        if(ledger[entry.token])continue;
        const id=allocate(entry.token,ledger,[...pending,...delivered].map(n=>n.id));
        ledger[entry.token]={id,at:entry.at};
        storage.setItem(LEDGER,JSON.stringify(ledger)); // reserva durable; sin doble envío incierto
        const notification={id,title:'HecAgus · Agenda',body:'Tienes una actividad por revisar.',
          extra:{rumbo:entry.token},isExactNotification:false,
          schedule:{at:new Date(Math.max(entry.at,now()+500)),allowWhileIdle:true},
          ...(entry.kind==='shift'?{}:{actionTypeId:TYPE})};
        await plugin.schedule({notifications:[notification]});
        if(scope!==getScope()||!(await candidates(scope)).some(e=>e.token===entry.token)){
          await plugin.cancel({notifications:[{id}]});
          await plugin.removeDeliveredNotificationsById({ids:[id]});
        }
      }
    }catch{onStatus('unavailable');}
  });}
  async function requestPermission(){
    if(!plugin)return 'unsupported';
    try{
      await plugin.requestPermissions();
      await tick();return permission;
    }catch{onStatus('unavailable');return 'unavailable';}
  }
  async function handleAction(hash){const result=await actions.handleAction(hash);await tick();return result;}
  const wake=()=>{void tick();},visible=()=>{if(!doc?.hidden)wake();};
  function start(){
    if(started)return;started=true;
    win?.addEventListener('online',wake);win?.addEventListener('storage',wake);
    doc?.addEventListener('visibilitychange',visible);
    doc?.addEventListener('budget:data-changed',wake);doc?.addEventListener('budget:remote-applied',wake);
    timer=win?.setInterval(wake,30_000);wake();
  }
  function stop(){
    if(!started)return;started=false;win?.clearInterval(timer);
    win?.removeEventListener('online',wake);win?.removeEventListener('storage',wake);
    doc?.removeEventListener('visibilitychange',visible);
    doc?.removeEventListener('budget:data-changed',wake);doc?.removeEventListener('budget:remote-applied',wake);
  }
  return {start,stop,tick,requestPermission,handleAction,status:()=>permission};
}
