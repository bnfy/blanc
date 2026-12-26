// S4a source/logic checks only. No runner, Worker, browser or native build.
import test, {after} from 'node:test';
import os from 'node:os';
import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
const require=createRequire(import.meta.url);
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
const staging=fs.mkdtempSync(path.join(os.tmpdir(),'blanc-sync-settings-'));
after(()=>fs.rmSync(staging,{recursive:true,force:true}));
const lane=JSON.parse(fs.readFileSync(path.join(root,'chromium/lanes/desktop.json')));
fs.cpSync(path.join(root,'chromium/upstream'),staging,{recursive:true});
for(const patch of lane.patches)execFileSync('git',['apply',path.join(root,'chromium',patch)],{cwd:staging});
const web=path.join(staging,'chrome/browser/resources/settings');
const read=p=>fs.readFileSync(p,'utf8');
const native=read(path.join(root,'chromium/blanc/browser/ui/chromium_settings_handler.inc'));
const ui=read(path.join(web,'blanc_sync_page/blanc_sync_page.ts'));
// The page's words: the generated language tables (tools/settings-strings.mjs), English here.
const LANGUAGES=['en','de','es','fr','it','pt_BR'];
const tables=(()=>{
 const header=read(path.join(root,'chromium/blanc/common/settings_strings.h'));
 return new Map(LANGUAGES.map(code=>[code,new Map([...header.split(`kStrings_${code} = {{`)[1].split('}};')[0]
  .matchAll(/\{"(\w+)", u("(?:[^"\\\n]|\\.)*")\}/g)].map(m=>[m[1],JSON.parse(m[2])]))]));
})();
const strings=new Map([...tables.get('en')].filter(([name])=>name.startsWith('blancSync')));

// Use the integration tree's TS parser only when available. No emitted files.
const source=process.env.BLANC_CHROMIUM_SRC??path.resolve(root,'../src');
const compiler=path.join(source,'third_party/node/node_modules/typescript/lib/typescript.js');
const ts=fs.existsSync(compiler)?require(compiler):null;
function harness(readText=async()=>{throw Error('Clipboard unavailable');}){
 const calls=[];
 const off={enabled:false,handle:'',lastSyncedAt:0,lastError:null,origin:'',recoveryPromptDismissed:false};
 const state={available:true,status:off,pendingFirstUpload:0};
 const api={
  state:async()=>state,
  capture:async()=>{},
  call:async(method,args=[])=>{calls.push({method,args:structuredClone(args)});return {ok:true};},
  confirmFirstUpload:async accept=>{calls.push({confirm:accept});},
  listen:()=>({}),stopListening:()=>{},
 };
 let Element;
 class Lit {
  constructor(){this.isConnected=true;this.hasUpdated=true;this.updateComplete=Promise.resolve();
   const dialog={open:false,showModal(){this.open=true;},close(){this.open=false;}};
   this.shadowRoot={querySelector:()=>dialog};
  }
  connectedCallback(){} disconnectedCallback(){} toggleAttribute(){}
 }
 const text=(name,values={})=>{
  assert.ok(strings.has(name),`missing string ${name}`);
  return strings.get(name).replace(/\{(\w+)\}/g,(_,k)=>values[k]??'');
 };
 const code=ts.transpileModule(ui,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText;
 const context={exports:{},document:{visibilityState:'visible',removeEventListener(){}},
  navigator:{clipboard:{readText}},InputEvent:class {constructor(type,data){this.type=type;Object.assign(this,data);}},
  window:{clearInterval(){}},customElements:{define:(_name,ctor)=>{Element=ctor;}},
  require:id=>id.includes('lit.rollup')?{CrLitElement:Lit}:
   id.endsWith('blanc_settings_proxy.js')?{blancSync:api,blancString:text}:
   id.endsWith('/pairing_model.js')?{pairing_model:require('../../src/renderer/pages/settings-sync-pairing-model.js')}:
   id.endsWith('/qr_code.js')?{qr_code:require('../../src/renderer/pages/qr-code.js')}:
   {getCss:()=>'',getHtml:()=>''},
 };
 vm.runInNewContext(code,context);
 const el=new Element();el.$=Object.fromEntries(['syncCode','syncHandle','syncPassphrase','syncSwitchCode'].map(id=>[id,{
  value:'',maxLength:8192,focus(){},select(){},getClientRects(){return [{}];},
  toggleAttribute(key,on){this[key]=on;},setSelectionRange(start,end){this.selectionStart=start;this.selectionEnd=end;},
  dispatchEvent(e){if(id==='syncCode')el.onCodeInput_(e);else if(id==='syncSwitchCode')el.onSwitchCodeInput_(e);},
 }]));
 el.state_=state;
 return {el,api,calls,state,off};
}
const settle=async el=>{for(let n=0;n<100&&el.busy_;n++)await new Promise(resolve=>setImmediate(resolve));assert.equal(el.busy_,false);};

test('native bridge rejects arbitrary runner exports and malformed argument shapes',()=>{
 const validator=native.slice(native.indexOf('static bool ValidSyncCall'),native.indexOf('void HandleSyncCall'));
 const methods=[...new Set([...validator.matchAll(/method [!=]= "([^"]+)"/g)].map(m=>m[1]))].sort();
 assert.deepEqual(methods,['desktop.spaces.acknowledge','desktop.spaces.apply','desktop.spaces.armPairing','desktop.spaces.preview','desktop.spaces.status','sync.beginPairing','sync.cancelPairing','sync.copyRecoveryCode','sync.disable','sync.dismissRecoveryPrompt','sync.enable','sync.joinWithCode','sync.pairingState','sync.preflight','sync.setPairingWatch','sync.setSyncTabs','sync.setThisDeviceName','sync.startNew','sync.status','sync.switchWithCode','sync.syncNow']);
 assert.match(validator,/value\.size\(\) == 2/);
 assert.match(validator,/selections->size\(\) > 25/);
 assert.match(validator,/\*mode != "copy" && \*mode != "rejoin"/);
 assert.ok(!methods.some(method=>/push|rowDone|hold|sharedContext/.test(method)));
 assert.match(validator,/sync\.pairingState"\) return args\.empty\(\)/);
 // A switch takes the code alone: the page can't ask for the old account to be erased with it.
 assert.match(validator,/method == "sync\.joinWithCode" \|\| method == "sync\.switchWithCode"\)\s*return args\.size\(\) == 1 && args\[0\]\.is_string\(\)/);
 assert.match(validator,/method == "sync\.disable" \? "wipeRemote" : "local"/);
 assert.match(validator,/args\.size\(\) == 1 && args\[0\]\.is_dict\(\) && args\[0\]\.GetDict\(\)\.size\(\) == 1/);
 assert.match(validator,/FindBool\(key\)\.has_value\(\)/);
 assert.match(validator,/sync\.setSyncTabs"\) return args\.size\(\) == 1 && args\[0\]\.is_bool\(\)/);
 assert.match(validator,/sync\.setPairingWatch"\) return args\.size\(\) == 1 && args\[0\]\.is_bool\(\)/);
 assert.match(validator,/sync\.setThisDeviceName"\) return args\.size\(\) == 1 && args\[0\]\.is_string\(\)/);
 assert.match(validator,/UTF8ToUTF16\(args\[0\]\.GetString\(\)\)\.size\(\) <= 80/);
 assert.match(native,/args\[1\]\.is_bool\(\)/);
 assert.ok(native.includes('DesktopSyncService::ForProfile(SyncProfile())'));
 assert.ok(native.includes('return owner->browser->GetProfile();'));
 assert.match(native,/weak_factory_\.InvalidateWeakPtrs\(\)/);
 assert.match(native,/ChromiumSettingsHandler::~ChromiumSettingsHandler\(\) \{ StopSyncObservation\(\); \}/);
 assert.match(native, /Set\("status", base::Value\(\)\)/);
});

test('Sync routes, menu, template resources and strings are wired in reconstructed patches',()=>{
 assert.match(read(path.join(web,'route.ts')),/r\.BLANC_SYNC = r\.BASIC\.createSection\(\s*'\/sync', 'blancSync'/);
 assert.match(read(path.join(web,'settings_main/settings_main.html.ts')),/settings-blanc-sync-page/);
 assert.match(read(path.join(web,'settings_menu/settings_menu.html.ts')), /id="blancSync" href="\/sync"/);
 const build=read(path.join(web,'BUILD.gn'));
 for(const file of ['blanc_sync_page.ts','blanc_sync_page.css'])assert.ok(build.includes(`"blanc_sync_page/${file}"`));
 const html=read(path.join(web,'blanc_sync_page/blanc_sync_page.html'));
 for(const match of html.matchAll(/\$i18n\{(blancSync\w+)\}/g))assert.ok(strings.has(match[1]),match[1]);
 for(const [,event,handler] of html.matchAll(/@(cancel|change|input|keydown)="\$\{this\.(\w+)\}"/g))assert.match(handler,new RegExp(`${event[0].toUpperCase()+event.slice(1)}_$`),`@${event} listener ${handler}`);
 assert.doesNotMatch(ui,/querySelector\(['"]#/);
 assert.match(html,/syncFirstUploadContinue/);assert.match(html,/syncFirstUploadNotNow/);
 const startup=read(path.join(root,'chromium/blanc/browser/ui/blanc_prototype_ui.cc'));
 assert.match(startup,/DesktopSyncService::ForProfile\(browser->GetProfile\(\)\)/);
 assert.ok(startup.includes('{"sync", "sync"}'));
});

test('invalid code blocks submission and reports shipping copy; valid code clears it',{skip:!ts},()=>{
 const {el}=harness();el.$.syncCode.value='K7MR-4PX';el.onCodeInput_();
 assert.equal(el.codeValid_,false);assert.equal(el.notice_,'That doesn’t look like a code. Check it and try again.');
 el.$.syncCode.value='K7MR-4PX2';el.onCodeInput_();assert.equal(el.codeValid_,true);assert.equal(el.notice_,'');
});

test('typing a code groups it without reporting an incomplete edit or moving the caret to the end',{skip:!ts},()=>{
 const {el,calls}=harness(),field=el.$.syncCode;
 el.path_='code';
 const edit=(value,pos=value.length,inputType='insertText')=>{
  field.value=value;field.selectionStart=pos;el.onCodeInput_({inputType});
 };
 for(const c of 'k7mr4px'){
  edit(field.value+c);assert.equal(el.codeValid_,false);assert.equal(el.notice_,'');
 }
 assert.equal(field.value,'k7mr-4px');assert.equal(field.selectionStart,8);
 el.onCodeBlur_({target:field});assert.equal(el.notice_,strings.get('blancSyncPairInvalid'));
 edit(field.value+'2');assert.equal(el.codeValid_,true);assert.equal(el.notice_,'');
 assert.equal(field.value,'k7mr-4px2','typing all eight characters adds the hyphen');
 edit('k7m4px2',3,'deleteContentBackward');assert.equal(field.selectionStart,3);
 edit('k7mr4-px2',4);assert.equal(field.value,'k7mr-4px2');assert.equal(field.selectionStart,4);
 edit('k7mr-4px29');assert.equal(el.codeValid_,false);assert.equal(field.value,'k7mr-4px29');
 assert.equal(calls.length,0);
});

test('both paste paths replace partial codes without auto-connecting or modifying recovery payloads',{skip:!ts},async()=>{
 const recovery='blanc-sync:AbC-9_xYz',reads=[];
 const {el,calls}=harness(async()=>{reads.push(1);return recovery;});
 el.path_='code';const field=el.$.syncCode;field.value='K7';field.selectionStart=2;
 const paste=value=>{
  let stopped=false;
  el.onCodePaste_({target:field,clipboardData:{getData:()=>value},preventDefault(){stopped=true;}});
  return stopped;
 };
 assert.equal(paste('mr'),false);
 assert.equal(paste('K7MR4PX2'),true);assert.equal(field.value,'K7MR-4PX2');
 assert.equal(paste(' k7mr 4px2 '),true);assert.equal(field.value,'k7mr-4px2');
 assert.equal(el.codeValid_,true);assert.equal(reads.length,0);
 el.onBackClick_();el.onSwitchOpenClick_();await el.onPasteClick_();
 assert.equal(reads.length,1);assert.equal(el.$.syncSwitchCode.value,recovery);
 assert.equal(el.$.syncSwitchCode['data-recovery'],true);assert.equal(el.switchValid_,true);
 assert.equal(calls.length,0);
});

test('denied, unrelated and late clipboard results never replace manual input',{skip:!ts},async()=>{
 for(const read of [async()=>{throw Error('denied');},async()=>'not a pairing code']){
  const {el}=harness(read);el.path_='code';el.$.syncCode.value='K7';
  await el.onPasteClick_();assert.equal(el.$.syncCode.value,'K7');
  assert.equal(el.notice_,strings.get('blancSyncPasteHint'));
 }
 let resolve;
 const {el}=harness(()=>new Promise(done=>{resolve=done;}));el.path_='code';
 const pending=el.onPasteClick_();
 el.$.syncCode.value='XP';el.onCodeInput_({inputType:'insertText'});
 resolve('K7MR-4PX2');await pending;
 assert.equal(el.$.syncCode.value,'XP');assert.equal(el.codeValid_,false);
});

test('Turn on Sync submits only the default name and no passphrase, once',{skip:!ts},async()=>{
 const {el,calls,api,state,off}=harness();
 api.call=async(method,args)=>{calls.push({method,args});return {ok:true,status:{...off,enabled:true,handle:'My Blanc',origin:'generated'}};};
 api.state=async()=>({...state,status:{...off,enabled:true,handle:'My Blanc',origin:'generated'}});
 el.onTurnOnClick_();el.onTurnOnClick_();await settle(el);
 assert.equal(calls.length,1);assert.equal(calls[0].method,'sync.startNew');
 assert.equal(JSON.stringify(calls[0].args),'[{"handle":"My Blanc"}]');
 assert.equal(el.state_.status.enabled,true);
});

// The runner answers sync.setSyncTabs with the status itself, not {ok, status}. The page read
// `ok` on that reply, so every change of "Open tabs: From this device" that worked ended with
// "Could not check sync. Try again." (seen on a build, December 24, 2026). The device name next
// to it already wrapped the same kind of reply.
test('the open-tabs switch wraps the runner\'s bare status, as the device name does',()=>{
 assert.match(ui,/act_\(async \(\) => \(\{ok: true, status: await blancSync\.call<BlancSyncStatus>\('sync\.setSyncTabs', \[on\]\)\}\)\)/);
 assert.doesNotMatch(ui,/act_\(\(\) => blancSync\.call\('sync\.setSyncTabs'/);
});

test('turning the open-tabs switch on shows no error when the runner answers with its status',{skip:!ts},async()=>{
 const {el,calls,api,state,off}=harness();
 const on={...off,enabled:true,syncTabs:false,handle:'My Blanc'};
 el.state_={...state,status:on};
 api.state=async()=>({...state,status:{...on,syncTabs:true}});
 api.call=async(method,args)=>{calls.push({method,args});return {...on,syncTabs:true};};
 el.onTabsShareChange_({target:{checked:true}});await settle(el);
 assert.deepEqual(calls.map(c=>[c.method,JSON.stringify(c.args)]),[['sync.setSyncTabs','[true]']]);
 assert.equal(el.notice_,'');
 assert.equal(el.state_.status.syncTabs,true);
});

test('passphrase sign-in refuses notFound without enabling or creating an account',{skip:!ts},async()=>{
 const {el,calls,api}=harness();el.path_='passphrase';el.$.syncHandle.value='Existing';el.$.syncPassphrase.value='a long passphrase';el.onCredentialsInput_();
 api.call=async(method,args)=>{calls.push({method,args:structuredClone(args)});return {ok:true,outcome:'notFound'};};
 el.onSetupSubmit_({preventDefault(){}});await settle(el);
 assert.equal(calls.length,1);assert.equal(calls[0].method,'sync.preflight');
 assert.match(el.notice_,/Nothing was found/);assert.equal(el.$.syncPassphrase.value,'');
});

test('found passphrase sign-in enables; closing Settings during preflight prevents enable',{skip:!ts},async()=>{
 for(const close of [false,true]){
  const {el,calls,api}=harness();el.path_='passphrase';el.$.syncHandle.value='Existing';el.$.syncPassphrase.value='a long passphrase';el.onCredentialsInput_();
  let finish;api.call=async(method)=>{calls.push(method);return method==='sync.preflight'?await new Promise(r=>{finish=r;}):{ok:true};};
  el.onSetupSubmit_({preventDefault(){}});
  if(close){el.isConnected=false;el.disconnectedCallback();}
  finish({ok:true,outcome:'found'});
  if(close)await new Promise(resolve=>setImmediate(resolve));else await settle(el);
  assert.deepEqual(calls,close?['sync.preflight','sync.setPairingWatch']:['sync.preflight','sync.enable']);
 }
});

test('unknown status does not act; first-upload accept and decline wait for service inventory',{skip:!ts},async()=>{
 const {el,calls,state}=harness();el.state_={...state,status:null};el.onTurnOnClick_();assert.equal(calls.length,0);
 el.state_={...state,status:{...state.status,enabled:true},pendingFirstUpload:3};
 assert.match(el.firstUploadText_(),/^3 favorites/);
 el.onAcceptUploadClick_();el.onDeclineUploadClick_();await new Promise(r=>setImmediate(r));
 assert.deepEqual(calls,[{confirm:true}]);assert.equal(el.confirming_,true);
 el.onSyncChanged_({event:'first-upload',value:{count:4},pendingFirstUpload:4});
 assert.equal(el.confirming_,false);el.onDeclineUploadClick_();await new Promise(r=>setImmediate(r));
 assert.deepEqual(calls,[{confirm:true},{confirm:false}]);
 el.onSyncChanged_({event:'first-upload',value:{count:0},pendingFirstUpload:0});assert.equal(el.state_.pendingFirstUpload,0);
});

// beta.2: a runner timeout reported before the first status read left status unknown, and the
// page said "Could not check sync" twice (status line and notice). An event with no status reads
// it; a notice that only repeats the status line is not shown again.
test('an error before any status reads the status instead of showing it unknown',{skip:!ts},async()=>{
 const {el,state}=harness();el.state_=null;
 state.status={...state.status,enabled:true,lastSyncedAt:1};
 el.onSyncChanged_({event:'desktop-error',value:'runner-timeout',pendingFirstUpload:0});
 for(let n=0;n<20&&!el.state_?.status;n++)await new Promise(resolve=>setImmediate(resolve));
 assert.equal(el.state_?.status?.enabled,true,'status read after the error event');
 assert.equal(el.notice_,strings.get('blancSyncCheckFailed'));
});
// "Could not check sync" stayed on the page until it was reopened, long after Sync worked again.
test('a check that failed is forgotten once Sync works again',{skip:!ts},async()=>{
 const failed=strings.get('blancSyncCheckFailed'),on={enabled:true,handle:'My Blanc',lastSyncedAt:100,lastError:null,origin:'',recoveryPromptDismissed:true};
 const event=(el,name,value)=>el.onSyncChanged_({event:name,value,pendingFirstUpload:0,unsyncedFavorites:0});
 const {el,state}=harness();el.state_={...state,status:on};
 event(el,'desktop-error','runner-timeout');assert.equal(el.notice_,failed);
 event(el,'status',{...on,handle:'Renamed'});event(el,'first-upload',{count:0});
 assert.equal(el.notice_,failed,'nothing has synced since');
 event(el,'status',{...on,lastSyncedAt:200});assert.equal(el.notice_,'');
 // The next failure shows again, and turning Sync off ends it too.
 event(el,'desktop-error','runner-timeout');assert.equal(el.notice_,failed);
 event(el,'status',{...on,enabled:false,lastSyncedAt:0});assert.equal(el.notice_,'');
});
test('a page opened while Sync cannot be read forgets that with the first status',{skip:!ts},async()=>{
 const {el,api}=harness();el.state_=null;
 api.state=async()=>({available:true,status:null,pendingFirstUpload:0,error:'desktop-sync-unavailable'});
 await el.refresh_();assert.notEqual(el.notice_,'');
 el.onSyncChanged_({event:'status',value:{enabled:true,handle:'My Blanc',lastSyncedAt:100,lastError:null},pendingFirstUpload:0});
 assert.equal(el.notice_,'');
});
test('any other error stays when Sync goes on working',{skip:!ts},async()=>{
 const on={enabled:true,handle:'My Blanc',lastSyncedAt:100,lastError:null,origin:'',recoveryPromptDismissed:true};
 const worked=el=>el.onSyncChanged_({event:'status',value:{...on,lastSyncedAt:200},pendingFirstUpload:0});
 // One this computer raised itself: it comes back with every pass until it is over.
 const own=harness();own.el.state_={...own.state,status:on};
 for(const value of ['runner-timeout','favorite-write-refused'])own.el.onSyncChanged_({event:'desktop-error',value,pendingFirstUpload:0});
 const shown=own.el.notice_;assert.notEqual(shown,'');worked(own.el);assert.equal(own.el.notice_,shown);
 // The answer to something the person did, even with the same words.
 const did=harness();did.state.status=on;
 await did.el.act_(async()=>{did.el.onSyncChanged_({event:'desktop-error',value:'runner-timeout',pendingFirstUpload:0});return {ok:false,error:'runner-timeout'};});
 const answer=did.el.notice_;assert.notEqual(answer,'');worked(did.el);assert.equal(did.el.notice_,answer);
});
// beta.3's real-iPhone pass: after joining with a code nothing said what happened. Shipping
// says "Connected to “{name}”. Pulling your favorites and settings now." (settings.sync.connectedTo).
test('joining with a code says which sync it connected to, as shipping does',{skip:!ts},async()=>{
 const {el,api,calls}=harness();
 api.call=async(method,args=[])=>{calls.push({method,args});return {ok:true,status:{enabled:true,handle:'Family',lastSyncedAt:0,lastError:null}};};
 el.path_='code';el.codeValid_=true;el.$.syncCode.value=' 123-456 ';
 el.onSetupSubmit_({preventDefault(){}});await settle(el);
 assert.deepEqual(calls.map(c=>c.method),['sync.joinWithCode']);
 assert.equal(el.joined_,'Connected to “Family”. Pulling your favorites and settings now.');
 const html=read(path.join(web,'blanc_sync_page/blanc_sync_page.html'));
 assert.match(html,/<p id="syncJoined" role="status" \?hidden="\$\{!this\.joined_\}">\$\{this\.joined_\}<\/p>/);
 api.call=async()=>({ok:false,error:'offline'});el.path_='code';el.codeValid_=true;el.$.syncCode.value='123-456';
 el.onSetupSubmit_({preventDefault(){}});await settle(el);
 assert.equal(el.joined_,'','a later failed attempt clears the note');
});
test('the status line and the notice never say the same thing twice',()=>{
 const html=read(path.join(web,'blanc_sync_page/blanc_sync_page.html'));
 assert.match(html,/id="syncError"[^>]*\?hidden="\$\{!this\.notice_ \|\| this\.notice_ === this\.statusText_\(\)\}"/);
});
test('all target Gherkin steps resolve without launching the runner',async()=>{
 const {matchStep}=await import('../tests/steps.mjs');
 const {missingAdapters}=await import('../tests/world.mjs');
 const inventory=JSON.parse(read(path.join(root,'chromium/scenarios/inventory.json')));
 for(const line of [26,38,49,56,73,150,181,199,210]){
  const scenario=inventory.scenarios.find(s=>s.id===`spec/acceptance/sync.feature:${line}`);
  assert.ok(scenario);
  for(const c of scenario.cases)for(const step of c.steps){
   const match=matchStep(step.text);assert.ok(match,step.text);
   assert.deepEqual(missingAdapters(match.definition),[],step.text);
  }
 }
});

test('runner code rejection remains visible without changing account state',{skip:!ts},async()=>{
 const {el,api,off}=harness();el.path_='code';el.$.syncCode.value='K7MR-4PX2';el.onCodeInput_();
 api.call=async()=>({ok:false,error:'pair-not-found',status:off});
 el.onSetupSubmit_({preventDefault(){}});await settle(el);
 assert.equal(el.state_.status.enabled,false);
 assert.equal(el.notice_,'That code isn’t valid any more. Make a new one on your other device.');
});


test('explicit passphrase start enables while join still requires a found preflight',{skip:!ts},async()=>{
 const {el,calls,api}=harness();
 el.onChooseStartClick_();
 el.$.syncHandle.value='New account';el.$.syncPassphrase.value='a long passphrase';
 el.onCredentialsInput_();
 api.call=async(method)=>{calls.push(method);return {ok:true};};
 el.onSetupSubmit_({preventDefault(){}});await settle(el);
 assert.deepEqual(calls,['sync.enable']);
});

test('Shared Spaces opens local choices while checking and Cancel does not consent', {skip:!ts}, async()=>{
 const {el,api,calls}=harness();let answer;
 const choice={id:'work',name:'Work',checked:true,shared:false,mode:'copy',tabCount:2};
 api.call=async(method,args=[])=>{
  calls.push({method,args});
  if(method==='desktop.spaces.preview')return args[0]?.local?{ok:true,choices:[choice]}:new Promise(resolve=>{answer=resolve;});
  return {ok:true};
 };
 await el.onSpacesChooseClick_();
 assert.equal(el.spacesOpen_,true);assert.equal(el.spacesChecking_,true);assert.equal(el.choices_[0].checked,true);
 el.onSpacesCancelClick_();answer({ok:true,choices:[choice]});await el.spacesCheck_;
 assert.equal(el.spacesOpen_,false);assert.equal(calls.some(c=>c.method==='desktop.spaces.apply'),false);
});
test('cancelling a requested Shared Spaces save dismisses UI while the save continues', {skip:!ts}, async()=>{
 const {el,api,calls}=harness();let answer;
 const choice={id:'work',name:'Work',checked:true,shared:false,mode:'copy',tabCount:2};
 api.call=async(method,args=[])=>{
  calls.push({method,args});
  if(method==='desktop.spaces.preview')return args[0]?.local?{ok:true,choices:[choice]}:new Promise(resolve=>{answer=resolve;});
  if(method==='desktop.spaces.status')return {enabled:true};
  return {ok:true};
 };
 await el.onSpacesChooseClick_();const saving=el.onSpacesShareClick_();el.onSpacesCancelClick_();
 assert.equal(el.spacesOpen_,false);assert.match(el.notice_,/Uploading/);
 answer({ok:true,choices:[choice]});await saving;
 const apply=calls.filter(c=>c.method==='desktop.spaces.apply');assert.equal(apply.length,1);
 assert.equal(apply[0].args[0].selections[0].id,'work');assert.equal(el.spacesSaving_,false);
});
test('a changed remote choice requires renewed consent before a Shared Spaces save', {skip:!ts}, async()=>{
 const {el,api,calls}=harness();let answer;
 const choice={id:'work',name:'Work',checked:true,shared:false,mode:'copy',tabCount:2};
 api.call=async(method,args=[])=>{
  calls.push({method,args});
  if(method==='desktop.spaces.preview')return args[0]?.local?{ok:true,choices:[choice]}:new Promise(resolve=>{answer=resolve;});
  return {ok:true};
 };
 await el.onSpacesChooseClick_();const saving=el.onSpacesShareClick_();
 answer({ok:true,choices:[{...choice,mode:'rejoin'}]});await saving;
 assert.match(el.spacesError_,/confirm again/);assert.equal(calls.some(c=>c.method==='desktop.spaces.apply'),false);
});

// The Sync page runs on Windows and Linux too: "this Mac" only where it is one
// (Kevin's report on Windows 941, December 10, 2026). Each of these has two entries in
// every language, and the page picks by platform.
test('Sync copy names this Mac only on the Mac and this computer elsewhere',()=>{
 const html=read(path.join(web,'blanc_sync_page/blanc_sync_page.html'));
 assert.doesNotMatch(html,/this Mac/);
 assert.match(ui,/import \{isMac\} from 'chrome:\/\/resources\/js\/platform\.js';/);
 assert.match(ui,/return blancString\(isMac \? name \+ 'Mac' : name, values\);/);
 for(const key of ['blancSyncFirstUploadTitle','blancSyncFirstUploadBody','blancSyncPairingTurnsOnHere','blancSyncPairingAddThisFirst']){
  assert.match(strings.get(key+'Mac'),/this Mac/,`${key} on the Mac`);
  assert.match(strings.get(key),/this computer/,`${key} elsewhere`);
  assert.doesNotMatch(strings.get(key),/\bMac\b/,`${key} elsewhere`);
  for(const code of LANGUAGES){
   assert.match(tables.get(code).get(key+'Mac'),/\bMac\b/,`${code}: ${key} on the Mac`);
   assert.doesNotMatch(tables.get(code).get(key),/\bMac\b/,`${code}: ${key} elsewhere`);
  }
  assert.ok((html+ui).includes(`this.platformText_('${key}'`),`${key} is read by platform`);
  assert.doesNotMatch(html,new RegExp(`\\$i18n\\{${key}\\}`));
 }
});

// The Sync page was English in every interface language: its strings were AddString lines in
// settings_ui.cc and literals in the page (the December 24, 2026 audit). Now every word comes
// from the language tables, as the rest of Blanc's Settings does.
test('every string on the Sync page comes from the language tables, in every language',()=>{
 const cc=read(path.join(staging,'chrome/browser/ui/webui/settings/settings_ui.cc'));
 assert.doesNotMatch(cc,/"blancSync\w*", u"/,'no Sync string is added in English in settings_ui.cc');
 const html=read(path.join(web,'blanc_sync_page/blanc_sync_page.html'));
 // Names the page reads: $i18n{} in the template, quoted names in expressions and the script,
 // and the error names errorText_ builds.
 const used=new Set([...(html+ui).matchAll(/\bblancSync[A-Z]\w*/g)].map(m=>m[0]));
 const errors=ui.slice(ui.indexOf('const names: Record<string, string> = {'),ui.indexOf("return blancString('blancSync' + (names[error] ?? 'CheckFailed'))"));
 assert.ok(errors.length>100,'errorText_ maps runner errors to string names');
 for(const [,name] of errors.matchAll(/'[\w-]+': '(\w+)'/g))used.add('blancSync'+name);
 for(const [,name] of (html+ui).matchAll(/platformText_\('(blancSync\w+)'/g))used.add(name+'Mac');
 assert.ok(used.size>=110,`the page reads ${used.size} names`);
 for(const name of used){
  const english=strings.get(name);
  assert.ok(english,`${name} has no English entry`);
  const holes=text=>[...text.matchAll(/\{(\w+)\}/g)].map(m=>m[1]).sort().join();
  for(const code of LANGUAGES){
   const value=tables.get(code).get(name);
   assert.ok(typeof value==='string'&&value.trim(),`${code}: ${name} is missing`);
   assert.equal(holes(value),holes(english),`${code}: ${name} keeps its placeholders`);
  }
 }
 // Nothing is carried that the page does not show.
 for(const name of strings.keys())assert.ok(used.has(name),`${name} is in the tables but the page never reads it`);
 // Outside English, a sentence is a translation. Names and symbols may match.
 for(const code of LANGUAGES.slice(1))for(const name of used){
  const english=strings.get(name);
  if(/\s/.test(english))assert.notEqual(tables.get(code).get(name),english,`${code}: ${name} is still English`);
 }
 // The template holds no words of its own. Take out $i18n{}, expressions (keeping the markup
 // of a nested template) and tags; what is left may be punctuation only.
 let template=html.replace(/\$i18n\{blancSync\w+\}/g,' '),previous;
 do{
  previous=template;
  template=template.replace(/\$?\{[^{}`]*\}/g,' ').replace(/\$\{[^{}`]*`([^`{}]*)`[^{}`]*\}/g,' $1 ');
 }while(template!==previous);
 const text=template.replace(/<[^>]*>/g,' ');
 assert.doesNotMatch(text,/[\p{L}{}`]/u,`the template has its own words: ${text.match(/[^\n]*[\p{L}{}`][^\n]*/u)?.[0].trim()}`);
 // An attribute people see or hear is a string too.
 for(const [,attribute,value] of html.matchAll(/\s(aria-label|title|placeholder|alt|label)="([^"]*)"/g))
  assert.match(value,/^(\$i18n\{blancSync\w+\}|\$\{[^}]*\})$/,`${attribute}="${value}"`);
 // A quoted string inside an expression is a string name, or one of the page's own states.
 const states=new Set(['','true','false','code','passphrase','start','generated','erasure-pending']);
 for(const [,literal] of html.matchAll(/'([^']*)'/g))
  assert.ok(states.has(literal)||strings.has(literal),`a literal in the template: '${literal}'`);
 // The script says nothing in its own words either: outside comments, no quoted text has
 // two words in it.
 const code=ui.replace(/\/\*.*?\*\//gs,'').replace(/^\s*\/\/.*$/gm,'').replace(/\s\/\/ .*$/gm,'');
 const literals=[...code.matchAll(/'((?:[^'\\\n]|\\.)*)'/g)].map(m=>m[1]);
 assert.ok(literals.length>150&&literals.includes('blancSyncCheckFailed'),'the script\'s literals are read');
 assert.deepEqual(literals.filter(literal=>/\p{L}{2,} \p{L}/u.test(literal)),[]);
 // $i18n{} inside an expression's quotes arrives HTML-escaped and would show its entities.
 assert.doesNotMatch(html,/'\$i18n\{/);
});

// Blanc Beta, December 2026: a sync started without a passphrase showed "Keep a way back in"
// with "Recovery-code export is not available in this preview", so the one way back into that
// account could not be saved and the card could not be closed. Shipping copies the code to the
// clipboard after a confirmation and never hands it to a page; the fork does the same.
test('the recovery code is copied by the browser, never handed to the page',()=>{
 const validator=native.slice(native.indexOf('static bool ValidSyncCall'),native.indexOf('void HandleSyncCall'));
 assert.match(validator,/method == "sync\.copyRecoveryCode" \|\| method == "sync\.dismissRecoveryPrompt"\) return args\.empty\(\)/);
 const service=read(path.join(root,'chromium/blanc/browser/sync/desktop_sync_service.cc'));
 const event=service.slice(service.indexOf('void DesktopSyncService::OnEvent('),service.indexOf('void DesktopSyncService::Fail('));
 // The code stops in the service: written to the clipboard as confidential, and not passed on
 // to observers (the Settings page is one).
 assert.match(event,/if \(event == "clipboard"\) \{\s*const std::u16string code = base::UTF8ToUTF16\(json\);\s*if \(RecoveryCodeSinkForTesting\(\)\) \{ RecoveryCodeSinkForTesting\(\)\.Run\(code\); return; \}\s*ui::ScopedClipboardWriter writer\(ui::ClipboardBuffer::kCopyPaste\);\s*writer\.WriteText\(code\);\s*writer\.MarkAsConfidential\(\);\s*return;\s*\}/);
 // A test launch never writes the Mac's own pasteboard, which every app shares: the UI hands
 // the service its in-memory board, and only where test hooks are compiled in.
 const uiSource=read(path.join(root,'chromium/blanc/browser/ui/blanc_prototype_ui.cc'));
 assert.match(uiSource,/#if BUILDFLAG\(ENABLE_BLANC_TEST_HOOKS\)\s*if \(UsesTestClipboard\(\)\)\s*blanc::DesktopSyncService::SetRecoveryCodeSinkForTesting\(base::BindRepeating\(\s*\[\]\(const std::u16string& code\) \{ TestClipboard\(\) = code; \}\)\);\s*#endif/);
 assert.ok(event.indexOf('event == "clipboard"')<event.indexOf('Notify(event, json)'));
 assert.match(read(path.join(root,'chromium/blanc/browser/sync/BUILD.gn')),/"\/\/ui\/base\/clipboard"/);
 const html=read(path.join(web,'blanc_sync_page/blanc_sync_page.html'));
 for(const id of ['syncRecoveryCopy','syncRecoveryNotNow','syncRecoveryDialog','syncRecoveryConfirm','syncRecoveryCancel','syncRecoveryRowCopy','syncRecoveryNote'])assert.match(html,new RegExp(`id="${id}"`),id);
 assert.doesNotMatch(html,/blancSyncRecoveryUnavailable/);assert.equal(strings.has('blancSyncRecoveryUnavailable'),false);
 // Shipping's own words (copy/messages/en.json, settings.sync.recovery.*).
 assert.equal(strings.get('blancSyncRecoveryDialogTitle'),'Copy your sync recovery code?');
 assert.equal(strings.get('blancSyncRecoveryDialogDetail'),'Anyone with this code can read and change your synced data. Paste it into your password manager now, and nowhere else.');
 assert.equal(strings.get('blancSyncRecoveryDialogCopy'),'Copy to Clipboard');
 assert.equal(strings.get('blancSyncRecoveryCopy'),'Copy recovery code');
 assert.equal(strings.get('blancSyncRecoveryRowTitle'),'Recovery code');
 assert.equal(strings.get('blancSyncRecoveryRowHint'),'Lets a device join this sync when none of your other devices is at hand. Keep it in your password manager.');
 assert.equal(strings.get('blancSyncRecoveryCopied'),'Copied. Paste it into your password manager.');
});

test('Copy recovery code asks first, then copies once and says so',{skip:!ts},async()=>{
 const {el,calls,api,state,off}=harness();
 const on={...off,enabled:true,origin:'generated',handle:'My Blanc'};
 el.state_={...state,status:on};
 api.state=async()=>({...state,status:{...on,recoveryPromptDismissed:calls.length>0}});
 const dialog=el.shadowRoot.querySelector();
 el.onRecoveryCopyClick_();
 assert.equal(dialog.open,true);assert.deepEqual(calls,[]);
 el.onRecoveryCancelClick_();
 assert.equal(dialog.open,false);assert.deepEqual(calls,[]);
 el.onRecoveryCopyClick_();el.onRecoveryConfirmClick_();await settle(el);
 assert.equal(dialog.open,false);
 assert.deepEqual(calls.map(c=>[c.method,JSON.stringify(c.args)]),[['sync.copyRecoveryCode','[]']]);
 assert.equal(el.recoveryNote_,'Copied. Paste it into your password manager.');
 assert.equal(el.notice_,'');
 assert.equal(el.state_.status.recoveryPromptDismissed,true);
});

test('a recovery code that could not be copied says why and claims nothing',{skip:!ts},async()=>{
 const {el,api,state,off}=harness();
 el.state_={...state,status:{...off,enabled:true,origin:'generated'}};
 api.state=async()=>el.state_;
 api.call=async()=>({ok:false,error:'local-key-unlock'});
 el.onRecoveryCopyClick_();el.onRecoveryConfirmClick_();await settle(el);
 assert.equal(el.recoveryNote_,'');
 assert.notEqual(el.notice_,'');
});

test('Not now closes the recovery prompt for good on this computer',{skip:!ts},async()=>{
 const {el,calls,api,state,off}=harness();
 const on={...off,enabled:true,origin:'generated'};
 el.state_={...state,status:on};
 api.state=async()=>({...state,status:{...on,recoveryPromptDismissed:calls.length>0}});
 el.onRecoveryNotNowClick_();await settle(el);
 assert.deepEqual(calls.map(c=>[c.method,JSON.stringify(c.args)]),[['sync.dismissRecoveryPrompt','[]']]);
 assert.equal(el.state_.status.recoveryPromptDismissed,true);
 assert.equal(el.recoveryNote_,'');
});

// "Turn off Spaces sync" ignored a failure: the switch showed off while this computer kept
// sharing its Spaces, and a rejected call was an unhandled error.
test('a failed Turn off Spaces sync says so and puts the switch back',{skip:!ts},async()=>{
 const {el,api}=harness();
 el.spaces_={enabled:true};
 for(const failure of [async()=>({ok:false,error:'runner-timeout'}),async()=>{throw new Error('runner-timeout');}]){
  api.call=async method=>method==='desktop.spaces.status'?{enabled:true}:failure();
  const input={checked:false};el.notice_='';
  el.onSpacesToggleChange_({target:input});
  for(let n=0;n<20;n++)await new Promise(resolve=>setImmediate(resolve));
  assert.equal(el.spaces_.enabled,true);
  assert.equal(input.checked,true,'the switch shows Spaces sync still on');
  assert.equal(el.notice_,'Spaces sync could not be turned off. Try again.');
 }
});

test('Turn off Spaces sync that worked leaves the switch off and says nothing',{skip:!ts},async()=>{
 const {el,api,calls}=harness();
 el.spaces_={enabled:true};
 api.call=async(method,args=[])=>{calls.push({method,args});return method==='desktop.spaces.status'?{enabled:false}:{ok:true};};
 const input={checked:false};
 el.onSpacesToggleChange_({target:input});
 for(let n=0;n<20;n++)await new Promise(resolve=>setImmediate(resolve));
 assert.deepEqual(calls.map(c=>c.method),['desktop.spaces.apply','desktop.spaces.status']);
 assert.equal(input.checked,false);assert.equal(el.notice_,'');
});

// A favorite whose address is bookmarked more than once, or whose folder path Sync cannot
// store, is left out of Sync in both directions. Nothing said so: the favorite simply never
// reached the other devices.
test('the service counts the favorites it leaves out of Sync and the page is told',()=>{
 const service=read(path.join(root,'chromium/blanc/browser/sync/desktop_sync_service.cc'));
 const plan=service.slice(service.indexOf('void DesktopSyncService::PlanFavorites('),service.indexOf('void DesktopSyncService::ReplayOutgoing('));
 assert.match(plan,/if \(blocked\.size\(\) != unsynced_favorites_\) \{\s*unsynced_favorites_ = blocked\.size\(\);\s*Notify\("unsynced", Json\(base::DictValue\(\)\.Set\("count", static_cast<int>\(unsynced_favorites_\)\)\)\);\s*\}/);
 assert.match(native,/event != "first-upload" && event != "unsynced" && event != "desktop-error"/);
 assert.match(service,/size_t DesktopSyncService::UnsyncedFavoriteCount\(\) const \{ return unsynced_favorites_; \}/);
 // Sync off: nothing is being left out of anything.
 const status=service.slice(service.indexOf('void DesktopSyncService::Status('),service.indexOf('base::DictValue DesktopSyncService::LocalFavorites('));
 assert.match(status,/unsynced_favorites_ = 0;/);
 assert.equal((native.match(/\.?[Ss]et\("unsyncedFavorites", static_cast<double>\(sync_->UnsyncedFavoriteCount\(\)\)\)/g)??[]).length,2,'in the state and in each event');
 assert.match(native,/\.Set\("unsyncedFavorites", 0\)/);
 const html=read(path.join(web,'blanc_sync_page/blanc_sync_page.html'));
 assert.match(html,/<p id="syncUnsynced" role="status"\s+\?hidden="\$\{!this\.state_\?\.status\?\.enabled \|\| !this\.state_\?\.unsyncedFavorites\}">\$\{this\.unsyncedText_\(\)\}<\/p>/);
});

test('the page says how many favorites are not syncing, in the singular for one',{skip:!ts},()=>{
 const {el,state,off}=harness();
 const on={...off,enabled:true};
 el.state_={...state,status:on,unsyncedFavorites:3};
 assert.equal(el.unsyncedText_(),'3 favorites on this device aren’t syncing. Each one’s address is saved more than once, or its folder path is too long for Sync.');
 el.state_={...state,status:on,unsyncedFavorites:1};
 assert.equal(el.unsyncedText_(),'1 favorite on this device isn’t syncing. Its address is saved more than once, or its folder path is too long for Sync.');
 // An event keeps the count it carries, as it does the first-upload count.
 el.confirming_=true;el.onSyncChanged_({event:'unsynced',value:{count:2},pendingFirstUpload:0,unsyncedFavorites:2});
 assert.equal(el.confirming_,true,'a new count does not answer a pending first-upload choice');
 assert.equal(el.state_.unsyncedFavorites,2);
 el.onSyncChanged_({event:'status',value:on,pendingFirstUpload:0,unsyncedFavorites:0});
 assert.equal(el.state_.unsyncedFavorites,0);
});

// Moving to another sync took turning Sync off, then joining. The runner does both as one step,
// after it has the new account's key, so a wrong code leaves this computer where it was.
const joinedPage=()=>{
 const h=harness();
 const mine={...h.off,enabled:true,handle:'Mine',lastSyncedAt:5};
 h.el.state_={...h.state,status:mine};h.api.state=async()=>h.el.state_;
 return {...h,mine};
};
const type=(el,code)=>{el.$.syncSwitchCode.value=code;el.onSwitchCodeInput_();};
const submit=el=>el.onSwitchSubmit_({preventDefault(){}});

test('a code moves this computer to another sync, once, and says which',{skip:!ts},async()=>{
 const {el,calls,api,mine}=joinedPage();
 api.call=async(method,args=[])=>{calls.push({method,args});
  return method==='desktop.spaces.status'?{enabled:false}:{ok:true,status:{...mine,handle:'Studio'}};};
 el.spaces_={enabled:true};
 el.onSwitchOpenClick_();assert.equal(el.switching_,true);
 type(el,'k7mr-4px2');assert.equal(el.switchValid_,true);
 submit(el);submit(el);await settle(el);
 assert.deepEqual(calls.map(c=>[c.method,JSON.stringify(c.args)]),
  [['sync.switchWithCode','["k7mr-4px2"]'],['desktop.spaces.status','[]']]);
 assert.equal(el.state_.status.handle,'Studio');
 assert.equal(el.joined_,strings.get('blancSyncConnectedTo').replace('{name}','Studio'));
 assert.equal(el.notice_,'');assert.equal(el.switching_,false);assert.equal(el.$.syncSwitchCode.value,'');
 assert.equal(el.spaces_.enabled,false,'Spaces sync belongs to the sync that was left');
});

test('a code that is refused leaves the form open and this computer in its sync',{skip:!ts},async()=>{
 const {el,api,mine}=joinedPage();
 api.call=async()=>({ok:false,error:'pair-not-found',status:mine});
 el.onSwitchOpenClick_();
 type(el,'K7MR');submit(el);assert.equal(el.busy_,false,'half a code asks nothing');
 assert.equal(el.notice_,strings.get('blancSyncPairInvalid'));
 type(el,'K7MR-4PX2');submit(el);await settle(el);
 assert.equal(el.notice_,strings.get('blancSyncPairNotFound'));
 assert.equal(el.joined_,'');assert.equal(el.switching_,true);assert.equal(el.state_.status.handle,'Mine');
});

test('a switch whose first sync fails has still moved, so the form closes and the error shows',{skip:!ts},async()=>{
 const {el,api,mine}=joinedPage();
 api.call=async()=>({ok:false,error:'offline',status:{...mine,handle:'Studio',lastSyncedAt:0}});
 el.onSwitchOpenClick_();type(el,'K7MR-4PX2');submit(el);await settle(el);
 assert.equal(el.switching_,false);assert.equal(el.notice_,strings.get('blancSyncOffline'));
});

// Every sync event empties the page's other fields while Sync is on.
test('a sync that runs while the code is typed leaves the code alone; Cancel empties it',{skip:!ts},()=>{
 const {el,mine}=joinedPage();
 el.onSwitchOpenClick_();type(el,'K7MR-4PX2');
 el.onSyncChanged_({event:'status',value:{...mine,lastSyncedAt:6},pendingFirstUpload:0});
 assert.equal(el.$.syncSwitchCode.value,'K7MR-4PX2');assert.equal(el.switchValid_,true);assert.equal(el.switching_,true);
 el.onSwitchCancelClick_();
 assert.equal(el.$.syncSwitchCode.value,'');assert.equal(el.switchValid_,false);assert.equal(el.switching_,false);
});

test('More options offers the switch in shipping\'s words, without the erase box',()=>{
 const html=read(path.join(web,'blanc_sync_page/blanc_sync_page.html'));
 const more=html.slice(html.indexOf('id="syncMore"'),html.indexOf('id="syncTurnOffLabel"'));
 for(const id of ['syncSwitchOpen','syncSwitchForm','syncSwitchCode','syncSwitchConnect','syncSwitchCancel'])assert.match(more,new RegExp(`id="${id}"`),id);
 assert.equal(strings.get('blancSyncSwitchOpen'),'Connect to a different sync with a code');
 assert.equal(strings.get('blancSyncSwitchTitle'),'This device will leave its current sync, “{name}”.');
 assert.equal(strings.get('blancSyncSwitchBody'),'Your favorites and settings stay on this device. Other devices on “{name}” are not affected.');
 assert.doesNotMatch(more,/checkbox/);
});
