import test from 'node:test';
import assert from 'node:assert/strict';
import {tabs,blockableHostname,closedSummary,runtimeRecord,MENU_KEYS,strict} from './adapters/tabs.mjs';
import {UndefinedNativeAdapterError} from './lib/adapters.mjs';
test('exception hostnames follow shipping blockableHostname',()=>{
 assert.equal(blockableHostname('https://WWW.Example.com/x'),'example.com');
 assert.equal(blockableHostname('http://127.0.0.1:9/site/a'),'127.0.0.1');
 assert.equal(blockableHostname('chrome://newtab/'),null);
 assert.equal(blockableHostname('not a url'),null);
});
test('closed summaries keep only what TabRestoreService reports',()=>{
 const s=strict(closedSummary({id:4,title:'t',url:'',tabCount:3}),'closedEntry');
 assert.deepEqual({...s},{id:'4',url:null,tabCount:3});
 assert.throws(()=>s.held,UndefinedNativeAdapterError);
 assert.throws(()=>s.kind,UndefinedNativeAdapterError);
 assert.equal(closedSummary({id:4,held:true}).held,true);
 assert.equal(closedSummary({id:4,held:false}).held,false);
});
test('window runtimes project one native snapshot without guessed fields',()=>{
 const r=strict(runtimeRecord('primary',{tabs:[{id:1,url:'chrome://newtab/',private:false}],activeTabId:1,glanceTabId:null,groups:[{id:'g',name:'Work',collapsed:false,color:''}]}),'windowRuntime');
 assert.deepEqual(r.tabOrder,['1']);assert.equal(r.activeTabId,'1');assert.equal(r.tabs[0].url,'blanc://newtab/');
 assert.equal(r.groups[0].color,null);
 assert.throws(()=>r.closedEntryCount,UndefinedNativeAdapterError);
});
test('tab-menu ids map to i18n keys only',()=>{
 for(const keys of Object.values(MENU_KEYS))assert.ok(keys.every(k=>/^[a-zA-Z]+\.[a-zA-Z]+$/.test(k)));
});

test('New Space for a group resolves its native ID and enters the real host UI',async()=>{
 const calls=[];
 const w={snapshot:async()=>({groups:[{id:'native-group',name:'Research'}]}),
  api:async(method,args)=>{calls.push([method,args]);return true;}};
 assert.equal(await tabs.beginNewSpaceForGroupByName(w,'rEsEaRcH'),true);
 assert.deepEqual(calls,[['beginNewSpaceForGroup',['native-group']]]);
 assert.equal(await tabs.beginNewSpaceForGroupByName(w,'missing'),false);
 assert.equal(calls.length,1);
});
// Mac night 20261205-0416 (ad-blocking:77): the click was aimed at the shield
// in a pill the strip had not yet repainted for the loaded page; the address
// then widened the centered pill and moved the shield 25px, so the press and
// release landed on the pill and opened the panel. The click now waits for
// the host to carry the native state to the strip first.
test('the shield click waits for the strip to paint the current state before aiming', async () => {
 const calls = [];
 const locator = {click:async () => { calls.push('click'); }};
 const w = {
  hostEval:async expression => {
   if (expression.includes('BlancPrototypeHost.refresh()')) { calls.push('refresh'); return; }
   return expression.includes("getElementById('overlay')") ? calls.filter(c => c === 'click').length > 0 : undefined;
  },
  frame:() => ({locator:() => locator}),
  call:async () => 'shield',
 };
 await tabs.clickPillShield(w);
 assert.deepEqual(calls.slice(0, 2), ['refresh', 'click']);
});
