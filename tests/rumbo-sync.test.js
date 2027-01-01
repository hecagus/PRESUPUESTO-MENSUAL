import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {JSDOM} from 'jsdom';
import * as Data from '../js/02_data.js';
test('Rumbo sincronización: offline de A, reconecta, B independiente, regreso a A sin duplicar',async()=>{
  const dom=new JSDOM('<section id="syncCard"><div id="syncPanel"></div></section>',{url:'https://audit.example/'});
  globalThis.window=dom.window;globalThis.document=dom.window.document;globalThis.localStorage=dom.window.localStorage;globalThis.CustomEvent=dom.window.CustomEvent;
  Object.defineProperty(globalThis,'navigator',{value:{onLine:false},configurable:true});
  const saved=[globalThis.setTimeout,globalThis.clearTimeout,globalThis.setInterval,globalThis.clearInterval];
  globalThis.setTimeout=()=>1;globalThis.clearTimeout=()=>{};globalThis.setInterval=()=>1;globalThis.clearInterval=()=>{};
  const empty=()=>({...Data.createEmptyState(),profile:{...Data.createEmptyState().profile,onboarded:true}}),now=Date.now();
  try{
    localStorage.setItem('presupuesto_state_owner_v1','alice');
    Data.restaurar(JSON.stringify(empty()));
    const a0=structuredClone(Data.getState()),b0=empty();b0.rumbo.items=[{id:'b-study',kind:'study',remindAt:null,state:'pending',changedAt:null}];
    const cloud=new Map([['alice',{state:a0,revision:1}],['bob',{state:b0,revision:1}]]);
    localStorage.setItem('presupuesto_sync_meta_v2_alice',JSON.stringify({baseRevision:1,baseState:a0,dirty:false,lastSync:'2026-12-31'}));
    let authChange,writes=[];
    globalThis.__rumboSdk={doc:(_db,_users,uid)=>uid,onAuthStateChanged:(_auth,cb)=>{authChange=cb;return cb({uid:'alice'});},runTransaction:async(_db,fn)=>fn({get:async ref=>({exists:()=>cloud.has(ref),data:()=>cloud.get(ref)}),set:(ref,value)=>{cloud.set(ref,structuredClone(value));writes.push(ref);}})};
    let source=await readFile(new URL('../js/07_sync.js',import.meta.url),'utf8');
    source=source.replace(/from '(\.\/[^']+)'/g,(_a,p)=>`from '${new URL(p,new URL('../js/07_sync.js',import.meta.url)).href}'`);
    const begin=source.indexOf('async function loadFirebase()'),end=source.indexOf('\nasync function signIn',begin);
    source=source.slice(0,begin)+'async function loadFirebase(){firebase=globalThis.__rumboSdk;auth={};db={};return firebase;}'+source.slice(end);
    const Sync=await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);await Sync.initSync();
    Data.programarRumbo({id:'a-study',kind:'study'},'alice',now);
    const active=Data.getState().rumbo.items[0];Data.actuarRumbo(active.id,'finish',now+5000,null,active,'alice');Sync.notifyLocalChange();
    navigator.onLine=true;await Sync.syncNow();assert.equal(cloud.get('alice').state.rumbo.items.length,1);assert.equal(cloud.get('alice').state.rumbo.items[0].durationMs,5000);
    await authChange({uid:'bob'});assert.equal(localStorage.getItem('presupuesto_state_owner_v1'),'bob');assert.deepEqual(Data.getState().rumbo.items.map(i=>i.id),['b-study']);assert.deepEqual(cloud.get('bob').state.rumbo.items.map(i=>i.id),['b-study']);
    navigator.onLine=false;await authChange({uid:'alice'});assert.deepEqual(Data.getState().rumbo.items.map(i=>i.id),['a-study']);
    Data.programarRumbo({id:'a-exercise',kind:'exercise'},'alice',now+6000);Sync.notifyLocalChange();
    navigator.onLine=true;await Sync.syncNow();await Sync.syncNow();
    assert.deepEqual(cloud.get('alice').state.rumbo.items.map(i=>i.id),['a-study','a-exercise']);assert.deepEqual(cloud.get('bob').state.rumbo.items.map(i=>i.id),['b-study']);
    assert.deepEqual(writes,['alice','alice']);assert.equal(cloud.get('alice').state.movimientos.length,0);assert.equal(cloud.get('bob').state.movimientos.length,0);
  }finally{
    [globalThis.setTimeout,globalThis.clearTimeout,globalThis.setInterval,globalThis.clearInterval]=saved;delete globalThis.__rumboSdk;dom.window.close();
  }
});
