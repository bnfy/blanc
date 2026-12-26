import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import crypto from 'node:crypto';
import fs from 'node:fs';
import {sessionBytes} from '../tests/lib/import-fixture.mjs';
import {importBundle} from './build-import-bundle.mjs';
const plain=value=>JSON.parse(JSON.stringify(value));
const tracker=JSON.parse(fs.readFileSync(new URL('../tracker.json',import.meta.url),'utf8'));
const bundle=importBundle(tracker.bundleTag??tracker.shippingTag);
function importer(){
 const calls=[];
 const denied=name=>(...args)=>{calls.push(name);throw Error('Forbidden host call: '+name);};
 const host={platform:'darwin',env:{},log(){},setTimer(){},monotonicNow:()=>performance.now(),
  randomBytes:n=>new Uint8Array(crypto.randomBytes(n)),
  parseUrl(value,base){try{const u=new URL(value,base);return Object.fromEntries(['href','protocol','username','password','host','hostname','port','pathname','search','hash'].map(k=>[k,u[k]]));}catch{return null;}},
  ...Object.fromEntries(['loadStores','writeStore','persistDesktopStore','fetch','protect','unprotect','emit'].map(k=>[k,denied(k)]))};
 const context=vm.createContext({__host:host});vm.runInContext(bundle,context);
 return {device:{stores:{},calls,context},call:(owner,op,...args)=>{let result;context.__call('desktop.import',JSON.stringify([owner,op,args]),(ok,json)=>{assert.equal(ok,true,json);result=JSON.parse(json);});return result;}};
}
test('desktop parser preserves duplicates, source order, pins and group membership in bare V8',()=>{
 const {call,device}=importer();
 const rows=[{url:'https://example.test/a?private=1',title:'First',pinned:true,group:'Work'},
  {url:'https://example.test/a?private=1',title:'Duplicate',group:'Work'},
  {url:'https://example.test/b',title:'Second window',window:2}];
 const projected=call('one','open',sessionBytes(rows).toString('base64'),'Chrome — Default');
 assert.equal(projected.error,undefined);assert.equal(projected.candidates.length,3);
 assert.deepEqual(projected.candidates.map(c=>c.title),rows.map(r=>r.title));
 assert.equal(projected.candidates[0].pinned,true);
 assert.ok(!JSON.stringify(projected).includes('https://'));assert.ok(!JSON.stringify(projected).includes('private=1'));
 const proposed=call('one','suggest',projected.sessionId);assert.equal(proposed.proposal.groups[0].name,'Work');
 const plan=call('one','plan',projected.sessionId,{generation:projected.generation,...proposed.proposal},[]);
 assert.deepEqual(plan.tabs.map(t=>t.url),rows.map(r=>r.url));assert.deepEqual(plan.tabs.map(t=>t.groupName),['Work','Work',null]);
 assert.equal(call('two','plan',projected.sessionId,{generation:projected.generation,...proposed.proposal},[]).error,'forbidden');
 assert.equal(call('one','plan',projected.sessionId,{generation:'stale',...proposed.proposal},[]).error,'stale-generation');
 call('one','discard');assert.equal(call('one','project',projected.sessionId).error,'session-unavailable');
 assert.deepEqual(device.calls,[],'parsing and planning never call a persistence, network, credential or event host');
});
test('a real Opera 142 session file reads like a Chromium one, with the commands only Opera writes skipped',()=>{
 const {call,device}=importer();
 const bytes=fs.readFileSync(new URL('../tests/fixtures/opera-142/Session_13442703904876827',import.meta.url));
 const opened=call('one','open',bytes.toString('base64'),'Opera — Default');
 assert.equal(opened.error,undefined,JSON.stringify(opened));
 // Nine tabs were open; opera://bookmarks and Opera's start page are not web pages.
 assert.equal(opened.candidates.length,7);assert.equal(opened.excludedCount,2);assert.equal(opened.windowCount,2);
 assert.deepEqual(opened.candidates.map(c=>c.pinned),[true,false,false,false,false,false,false]);
 const proposed=call('one','suggest',opened.sessionId);
 const plan=call('one','plan',opened.sessionId,{generation:opened.generation,...proposed.proposal},[]);
 const base='http://127.0.0.1:8765/';
 assert.deepEqual(plan.tabs.map(t=>t.url).sort(),['four.html','one.html','one.html?really-workspace-two','one.html?second-window','one.html?workspace-two','three.html','two.html'].map(p=>base+p).sort());
 assert.equal(plan.tabs.find(t=>t.pinned).url,base+'two.html');
 assert.deepEqual(device.calls,[]);
});
test('desktop import rejects unsupported and incomplete bytes without state',()=>{
 const {call}=importer();
 for(const bytes of [Buffer.from('malformed'),sessionBytes([],{version:5}),sessionBytes([],{version:8}),sessionBytes([],{marker:false})])
  assert.ok(call('one','open',bytes.toString('base64'),'Source').error);
 const bytes=Buffer.concat([sessionBytes([{url:'https://example.test/'}]),Buffer.from([12,0,6])]);
 assert.equal(call('one','open',bytes.toString('base64'),'Source').error,'incomplete-session');
});
test('selection generations reject excluded, missing and duplicate candidate membership',()=>{
 const {call}=importer();const p=call('one','open',sessionBytes([{url:'https://example.test/a'},{url:'https://example.test/b'}]).toString('base64'),'Source');
 const ids=p.candidates.map(c=>c.candidateId);
 const selected=call('one','select',p.sessionId,{selectedIds:[ids[0]],excludedIds:[ids[1]]});
 assert.equal(selected.generation,p.generation);
 assert.ok(call('one','plan',p.sessionId,{generation:selected.generation,groups:[],ungroupedCandidateIds:ids},[]).error);
 const valid=call('one','plan',p.sessionId,{generation:selected.generation,groups:[],ungroupedCandidateIds:[ids[0]]},[]);
 assert.equal(valid.tabs.length,1);
});

test('a browser with more tabs than one import holds is offered its first 500, in order',()=>{
 const {call,device}=importer();
 const rows=Array.from({length:503},(_,i)=>({url:`https://example.test/${i+1}`,title:`Tab ${i+1}`,window:i<300?1:2}));
 const opened=call('one','open',sessionBytes(rows).toString('base64'),'Chrome — Default');
 assert.equal(opened.error,undefined);assert.equal(opened.candidates.length,500);assert.equal(opened.leftOutCount,3);
 assert.deepEqual(opened.candidates.map(c=>c.title),rows.slice(0,500).map(r=>r.title),'the front window first, each window in the order shown');
 assert.equal(opened.windowCount,2);
 // The whole offered list can be suggested and planned; the tabs left out are in no plan.
 const proposed=call('one','suggest',opened.sessionId);assert.equal(proposed.error,undefined);
 const plan=call('one','plan',opened.sessionId,{generation:opened.generation,...proposed.proposal},[]);
 assert.deepEqual(plan.tabs.map(t=>t.url),rows.slice(0,500).map(r=>r.url));
 // Exactly at the limit nothing is left out, and nothing says so.
 const exact=call('two','open',sessionBytes(rows.slice(0,500)).toString('base64'),'Chrome — Work');
 assert.equal(exact.candidates.length,500);assert.equal('leftOutCount' in exact,false);
 // The quit-first offer counts what would be listed.
 assert.deepEqual(call('three','preflight',sessionBytes(rows).toString('base64')),{ok:true,count:500});
 assert.deepEqual(device.calls,[]);
});
test('isolated import bundle is generated from the pin and cannot dispatch Sync',()=>{
 assert.equal(fs.readFileSync(new URL('../blanc/services/sync_runner/generated/import-bundle.js',import.meta.url),'utf8'),bundle);
 const {device}=importer();
 assert.throws(()=>device.context.__require('src/main/sync.js'),/no module/);
 let answer;device.context.__call('sync.enable','[]',(ok,text)=>answer={ok,text});
 assert.deepEqual(answer,{ok:false,text:'forbidden'});assert.deepEqual(device.calls,[]);
});
test('a Space Arc left unnamed is named in the words native code passes, in English when it passes none',()=>{
 const sidebar=JSON.stringify({sidebar:{containers:[{spaces:['s1',{id:'s1',newContainerIDs:[{pinned:{}},'p1',{unpinned:{}},'u1']}],
  items:['p1',{id:'p1',childrenIds:['t1']},'u1',{id:'u1',childrenIds:[]},
   't1',{id:'t1',parentID:'p1',data:{tab:{savedURL:'https://example.com/',savedTitle:'Example'}}}]}]}});
 for(const [words,name] of [['Espace {n}','Espace 1'],[undefined,'Space 1'],['Espace','Space 1'],[7,'Space 1'],['x'.repeat(121)+'{n}','Space 1']]){
  const a=importer(),opened=a.call('window','arcOpen',sidebar,'file',5,words);
  assert.equal(opened.error,undefined,JSON.stringify(opened));
  assert.deepEqual(opened.spaces.map(s=>s.name),[name]);
  const planned=a.call('window','arcPlan',opened.sessionId,{spaceIds:[opened.spaces[0].id]},[],5,words);
  assert.deepEqual(planned.spaces?.map(s=>s.name),[name],JSON.stringify(planned));
 }
});
