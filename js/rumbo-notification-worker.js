/* Service worker clásico: importar desde sw.js con importScripts. */
self.addEventListener('notificationclick',event=>{
  const token=event.notification?.data?.rumbo;
  if(typeof token!=='string'||!/^hecagus-rumbo-v1-[0-9a-f]{64}$/.test(token))return;
  const action=event.action||'view';
  if(!['view','start','snooze','skip'].includes(action))return;
  event.notification.close();
  event.waitUntil((async()=>{
    // Preferir notificar la ventana existente sin navegar ni perder formularios.
    // Si no hay una ventana Hoy, la URL lleva un token opaco y el control de
    // vigencia/propietario ocurre en el cliente, nunca en el worker.
    const windows=await self.clients.matchAll({type:'window',includeUncontrolled:true});
    const previous=windows.find(client=>{
      const url=new URL(client.url);
      return url.origin===self.location.origin&&url.pathname==='/hoy.html';
    });
    if(previous){
      await previous.focus();
      previous.postMessage({type:'hecagus-rumbo-action',token,action});
      return;
    }
    const url=new URL('/hoy.html',self.location.origin);
    url.hash=new URLSearchParams({rumbo:token,accion:action}).toString();
    await self.clients.openWindow(url.href);
  })());
});
