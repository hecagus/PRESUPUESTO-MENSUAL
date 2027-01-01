import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
if(Capacitor.getPlatform()==='android'&&Capacitor.isPluginAvailable('LocalNotifications')){
  window.hecagusNativeNotifications=LocalNotifications;
  LocalNotifications.addListener('localNotificationActionPerformed',event=>{
    const token=event.notification?.extra?.rumbo;
    const action=event.actionId==='tap'?'view':event.actionId;
    if(!/^hecagus-rumbo-v1-[0-9a-f]{64}$/.test(token||'')||!['view','start','snooze','skip'].includes(action))return;
    const hash=new URLSearchParams({rumbo:token,accion:action}).toString();
    // Cualquier pantalla puede recibir el intent nativo; siempre dirigir a Hoy.
    // Recarga incluso si estaba en Hoy para que su bootstrap valide propietario.
    if(location.pathname==='/hoy.html'){location.hash=hash;location.reload();}
    else location.assign('/hoy.html#'+hash);
  });
}
