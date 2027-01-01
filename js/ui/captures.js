import {getState} from '../02_data.js';
import {parseCaptureText,matchCaptureLabels,sha256,prepareCapture,commitCapture,undoCapture} from '../domain/captures.js';
const $=id=>document.getElementById(id);
const text=(el,value)=>{el.textContent=value;};
const label={shift:'Turno',earning:'Ganancia',deposit:'Depósito',balance:'Saldo conciliado'};
const base=new URL('../../vendor/ocr/',import.meta.url);
let loader;
export async function recognizeCapture(blob,progress=()=>{}){
  if(!globalThis.Tesseract){
    loader??=new Promise((resolve,reject)=>{
      const script=document.createElement('script');script.src=new URL('tesseract.min.js',base).href;script.onload=resolve;script.onerror=()=>{loader=null;script.remove();reject(new Error('OCR local no disponible'));};document.head.append(script);
    });
    await loader;
  }
  const worker=await globalThis.Tesseract.createWorker('spa',1,{workerPath:new URL('worker.min.js',base).href,corePath:new URL('tesseract-core-lstm.wasm.js',base).href,langPath:base.href.replace(/\/$/,''),workerBlobURL:false,cacheMethod:'none',logger:m=>{if(m.status==='recognizing text')progress(Math.round(m.progress*100));}});
  try{return (await worker.recognize(blob)).data.text;}finally{await worker.terminate();}
}
export function initCaptures(refresh=()=>{}){
  const form=$('captureForm');if(!form||form.dataset.initialized)return;form.dataset.initialized='true';
  const status=$('captureStatus'),image=$('captureImage'),previewBox=$('capturePreview'),file=$('captureFile');
  let imageHash=null,preview=null,serial=0,revision=0,url=null,owner=getState(),ownerId=localStorage.getItem('presupuesto_state_owner_v1');
  const invalidate=()=>{revision++;preview=null;previewBox.hidden=true;};
  const fields=()=>{const kind=form.elements.kind.value,source=getState().workSources.find(s=>s.id===form.elements.sourceId.value),account=getState().accounts.find(s=>s.id===form.elements.accountId.value);
    const shown={source:kind!=='balance',account:kind!=='shift',times:kind==='shift',km:kind==='shift'&&source?.trackDistance,money:kind!=='shift',receive:['earning','deposit'].includes(kind),external:kind==='deposit'&&account?.ownership!=='third_party'};
    for(const el of form.querySelectorAll('[data-capture-field]'))el.hidden=!shown[el.dataset.captureField];
  };
  const options=()=>{for(const [name,list] of [['sourceId',getState().workSources],['accountId',getState().accounts]]){const input=form.elements[name],current=input.value;input.replaceChildren(new Option('Seleccionar…',''));for(const x of (list||[]).filter(x=>x.active!==false&&x.status!=='paused'&&x.status!=='ended'))input.add(new Option(x.name,x.id));input.value=current;fields();}};
  const renderHistory=()=>{const list=$('captureHistory');list.replaceChildren();for(const row of [...(getState().captureRegistry||[])].reverse()){
    const li=document.createElement('li'),desc=document.createElement('span');desc.textContent=`${label[row.kind]||'Captura'} · ${row.date} · ${row.status==='reverted'?'Revertida':'Confirmada'}`;li.append(desc);if(row.status==='confirmed'){const btn=document.createElement('button');btn.type='button';btn.className='btn btn-outline';btn.textContent='Deshacer este registro';btn.addEventListener('click',()=>{if(!confirm('¿Revertir sólo este registro?'))return;try{undoCapture(row.id,new Date(),ownerId);text(status,'Captura revertida.');invalidate();renderHistory();refresh();}catch(e){text(status,e.message);}});li.append(btn);}list.append(li);}};
  const reset=()=>{serial++;imageHash=null;invalidate();form.reset();form.hidden=true;if(url)URL.revokeObjectURL(url);url=null;image.hidden=true;image.removeAttribute('src');file.value='';owner=getState();ownerId=localStorage.getItem('presupuesto_state_owner_v1');options();renderHistory();};
  document.addEventListener('budget:owner-changed',()=>{reset();text(status,'Cambió la cuenta; elige la captura de nuevo.');});
  document.addEventListener('budget:remote-applied',()=>{reset();text(status,'Datos actualizados; selecciona la captura otra vez.');});
  document.addEventListener('budget:sync-complete',()=>{if(owner!==getState())reset();});
  file.addEventListener('change',async()=>{const blob=file.files[0];const token=++serial;invalidate();imageHash=null;form.reset();form.hidden=true;options();if(url)URL.revokeObjectURL(url);image.hidden=true;if(!blob)return;
    if(!/^image\/(png|jpeg|webp)$/.test(blob.type)||blob.size>12*1024*1024){text(status,'Elige PNG/JPEG/WebP de hasta 12 MB.');return;}
    owner=getState();ownerId=localStorage.getItem('presupuesto_state_owner_v1');url=URL.createObjectURL(blob);image.src=url;image.hidden=false;text(status,'Leyendo imagen sólo en este dispositivo…');
    try{const hash=await sha256(await blob.arrayBuffer());if(token!==serial||owner!==getState())return;imageHash=hash;
      let recognized='';try{recognized=await recognizeCapture(blob,p=>{if(token===serial)text(status,'Leyendo imagen: '+p+'%');});}catch{if(token===serial)text(status,'OCR no disponible; completa manualmente los campos de tu captura.');}
      if(token!==serial||owner!==getState())return;
      const result=matchCaptureLabels(parseCaptureText(recognized));for(const [k,v] of Object.entries(result.values))if(form.elements[k]&&typeof v==='string')form.elements[k].value=v;
      const message=recognized?(result.ambiguous.length?'Se detectaron datos ambiguos; confirma los campos sin valor.':'Revisa los campos reconocidos; completa sólo los ausentes.'):'OCR no disponible o sin texto legible; captura los datos explícitos.';
      text(status,message);form.hidden=false;fields();
    }catch(e){if(token===serial)text(status,e.message);}
  });
  form.addEventListener('input',()=>{invalidate();fields();});
  form.addEventListener('submit',async e=>{e.preventDefault();invalidate();try{if(!imageHash||owner!==getState()||ownerId!==localStorage.getItem('presupuesto_state_owner_v1'))throw Error('Selecciona de nuevo la captura.');const input=Object.fromEntries(new FormData(form)),token=serial,rev=revision;
    input.received=form.elements.received.checked;input.external=form.elements.external.checked;
    const candidate=await prepareCapture(input,imageHash);if(token!==serial||rev!==revision||owner!==getState())return;preview=candidate;const p=preview.normalized;
    const account=getState().accounts.find(a=>a.id===p.accountId),source=getState().workSources.find(s=>s.id===p.sourceId);
    text($('captureDetails'),[label[p.kind],p.date,source?.name,account?.name,p.kind==='shift'?`${((p.fin-p.inicio)/60000)} min; sin ingreso automático.`:p.kind==='balance'?`Saldo observado: $${p.amount}; ajuste: $${(p.amount-p.previousBalance).toFixed(2)}. No constituye ingreso ni gasto real.`:`$${p.amount} efectivamente recibidos.`].filter(Boolean).join(' · '));
    previewBox.hidden=false;text(status,'Verifica la vista previa y confirma sólo si coincide.');
  }catch(err){text(status,err.message);}});
  $('captureConfirm').addEventListener('click',()=>{try{if(!preview)throw Error('Genera una vista previa.');commitCapture(preview);reset();text(status,'Registrado una sola vez. Puedes deshacer en esta página.');refresh();}catch(e){text(status,e.message);invalidate();}});
  options();renderHistory();
}
