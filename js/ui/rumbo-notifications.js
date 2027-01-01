// Avisos locales de la agenda. Nunca crea movimientos financieros ni almacena
// nombres, importes o credenciales en una notificación.
import { reminders, applyAction } from '../domain/rumbo.js';

export const PREFIX = 'hecagus-rumbo-v1-';
export const SNOOZE_MS = 15 * 60 * 1000;
const LEDGER_PREFIX = PREFIX + 'delivered:';
const VALID_ACTIONS = new Set(['view','start','snooze','skip']);

export function statusOf(notification, serviceWorker, lockManager, secure = true) {
  if (!secure || !notification || !serviceWorker || !lockManager?.request) return 'unsupported';
  return notification.permission === 'granted' ? 'granted' :
    notification.permission === 'denied' ? 'denied' : 'default';
}

export async function notificationToken(scope, key, subtle = globalThis.crypto?.subtle) {
  if (typeof scope !== 'string' || !scope || !subtle) throw new Error('Aviso sin ámbito seguro');
  const bytes = await subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify([scope,key])));
  return PREFIX + Array.from(new Uint8Array(bytes), n => n.toString(16).padStart(2,'0')).join('');
}

export function parseNotificationHash(hash) {
  const params = new URLSearchParams(String(hash).replace(/^#/, ''));
  const token = params.get('rumbo'), action = params.get('accion') || 'view';
  if (!new RegExp('^' + PREFIX + '[0-9a-f]{64}$').test(token || '') || !VALID_ACTIONS.has(action)) return null;
  return { token, action };
}

export function createRumboNotifications({
  getState, getScope, saveState, applyOccurrence, verifyState=()=>true, onChange=()=>{}, onStatus=()=>{},
  now=Date.now, threshold=()=>null,
  notification=globalThis.Notification, serviceWorker=globalThis.navigator?.serviceWorker,
  lockManager=globalThis.navigator?.locks, storage=globalThis.localStorage,
  subtle=globalThis.crypto?.subtle, secure=globalThis.isSecureContext,
  win=globalThis.window, doc=globalThis.document
}) {
  let timer=null, started=false;
  const status=()=>statusOf(notification,serviceWorker,lockManager,secure);
  const underLock=(fn)=>lockManager.request(PREFIX+'dispatch',fn);
  const registration=()=>serviceWorker?.getRegistration?.();
  async function candidates(scope) {
    if (!scope || scope!==getScope() || !verifyState()) return [];
    const state=getState();
    if (!state?.profile?.onboarded) return [];
    const due=reminders(state.rumbo?.items||[],state.activeActivity,now(),threshold(state));
    return Promise.all(due.map(async entry=>({...entry,token:await notificationToken(scope,entry.key,subtle)})));
  }
  async function tick() {
    const available=status();onStatus(available);
    if (available==='unsupported') return;
    try {
      return await underLock(async()=>{
        const reg=await registration();
        if (!reg?.getNotifications) return;
        const scope=getScope();
        const entries=await candidates(scope);
        const keep=new Set(entries.map(e=>e.token));
        for (const notice of await reg.getNotifications()) {
          if (notice.tag.startsWith(PREFIX) && (scope!==getScope() || !keep.has(notice.tag) || available!=='granted')) notice.close();
        }
        if (!scope || scope!==getScope() || available!=='granted') return;
        for (const entry of entries) {
          if (scope!==getScope() || status()!=='granted') break;
          if (!(await candidates(scope)).some(e=>e.token===entry.token)) continue;
          if (scope!==getScope()) break;
          const ledgerKey=LEDGER_PREFIX+entry.token;
          // Reserva duradera ANTES de enviar: si se pierde la respuesta no enviamos dos veces.
          // Fallo del navegador tras reservar puede omitir un aviso; la agenda visible sigue siendo canónica.
          if (storage.getItem(ledgerKey)!==null) continue;
          storage.setItem(ledgerKey, String(now()));
          const actions=entry.kind==='shift' ? [{action:'view',title:'Ver turno'}] : [
            {action:'start', title:'Iniciar'},
            {action:'snooze', title:'Posponer 15 min'},
            {action:'skip', title:'Omitir'}
          ];
          await reg.showNotification('HecAgus · Agenda', {
            body:'Tienes una actividad por revisar.',
            tag:entry.token, data:{rumbo:entry.token}, actions, renotify:false
          });
          if (scope!==getScope() || !(await candidates(scope)).some(e=>e.token===entry.token)) {
            for (const notice of await reg.getNotifications({tag:entry.token})) notice.close();
          }
        }
      });
    } catch { onStatus('unavailable'); }
  }
  // El hash es opaco: sólo una ocurrencia vigente del ámbito actual puede
  // resolverlo. Ninguna acción rápida actúa sobre el turno laboral financiero.
  async function handleAction(hash) {
    const parsed=parseNotificationHash(hash);
    if (!parsed || !lockManager?.request) return false;
    if (parsed.action==='view') return true;
    try {
      const changed=await underLock(async()=>{
        const scope=getScope();
        if (!scope) return false;
        const entry=(await candidates(scope)).find(e=>e.token===parsed.token);
        if (!entry || entry.kind==='shift' || scope!==getScope()) return false;
        const items=getState()?.rumbo?.items;
        if (!Array.isArray(items)) return false;
        const index=items.findIndex(i=>i.id===entry.id && i.state==='pending' &&
          JSON.stringify([i.kind,i.id,i.remindAt])===entry.key);
        if (index<0 || !verifyState()) return false;
        const old=items[index], time=now();
        if (applyOccurrence) {
          applyOccurrence(old,parsed.action,time,time+SNOOZE_MS,scope);
        } else {
          const next=applyAction(old,parsed.action,time,time+SNOOZE_MS);
          items[index]=next;
          try { saveState(); } catch (error) { items[index]=old; throw error; }
        }
        onChange();
        return true;
      });
      await tick();
      return changed;
    } catch { return false; }
  }
  async function requestPermission() {
    if (status()==='default') {
      try{ await notification.requestPermission(); }catch{ onStatus('unavailable');return 'unavailable'; }
    }
    await tick();return status();
  }
  const wake=()=>{void tick();};
  const visible=()=>{if (!doc?.hidden) wake();};
  function start() {
    if (started) return;
    started=true;
    win?.addEventListener('online',wake);
    win?.addEventListener('storage',wake);
    doc?.addEventListener('visibilitychange',visible);
    doc?.addEventListener('budget:data-changed',wake);
    doc?.addEventListener('budget:remote-applied',wake);
    doc?.addEventListener('budget:pwa-sw-ready',wake);
    timer=win?.setInterval(wake,15_000);
    wake();
  }
  function stop() {
    if (!started) return;
    started=false;win?.clearInterval(timer);
    win?.removeEventListener('online',wake);
    win?.removeEventListener('storage',wake);
    doc?.removeEventListener('visibilitychange',visible);
    doc?.removeEventListener('budget:data-changed',wake);
    doc?.removeEventListener('budget:remote-applied',wake);
    doc?.removeEventListener('budget:pwa-sw-ready',wake);
  }
  return {status,tick,start,stop,requestPermission,handleAction};
}
