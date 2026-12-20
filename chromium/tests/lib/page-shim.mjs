// The subset of Playwright's Page/Locator/ElectronApplication that shipping's
// step files use, over CDP. Shipping's overlay and strip are separate
// WebContents; the fork renders the same documents as iframes of the Island
// host, so frame pages offset input by the iframe's position.
import {UndefinedNativeAdapterError} from './adapters.mjs';
import {pause} from './cdp.mjs';
import {timedOut} from './timing.mjs';
const timeoutError=(text,elapsed)=>{timedOut('page',text,elapsed);return Error(text);};
import {jsLiteral} from './js-literal.mjs';
import {PORTS,sourceKey} from './main-ports.mjs';
const KEYS={Enter:[13,'\r'],Escape:[27],Tab:[9],Backspace:[8],Delete:[46],ArrowDown:[40],ArrowUp:[38],ArrowLeft:[37],ArrowRight:[39],
 Home:[36],End:[35],PageDown:[34],PageUp:[33],Space:[32,' '],' ':[32,' '],Meta:[91],Control:[17],Shift:[16],Alt:[18],F6:[117]};
const MODIFIER_BITS={Alt:1,Control:2,Meta:4,Shift:8};
const canonicalKey=key=>({meta:'Meta',control:'Control',shift:'Shift',alt:'Alt',Down:'ArrowDown',Up:'ArrowUp'})[key]??key;
function keyEvent(key){
 if(KEYS[key])return {key:key==='Space'?' ':key,code:key==='Space'||key===' '?'Space':key,windowsVirtualKeyCode:KEYS[key][0],text:KEYS[key][1]};
 if(key.length===1){const upper=key.toUpperCase();const code=/[a-z]/i.test(key)?'Key'+upper:/\d/.test(key)?'Digit'+key:undefined;
  return {key,code,windowsVirtualKeyCode:upper.charCodeAt(0),text:key};}
 throw new UndefinedNativeAdapterError('Keyboard shim lacks key '+key);
}
export class Keyboard{
 constructor(cdp){this.cdp=cdp;this.modifiers=0;}
 async down(key){key=canonicalKey(key);const e=keyEvent(key);if(MODIFIER_BITS[key])this.modifiers|=MODIFIER_BITS[key];
  const text=this.modifiers&~MODIFIER_BITS.Shift?undefined:e.text;
  await this.cdp.send('Input.dispatchKeyEvent',{type:text?'keyDown':'rawKeyDown',modifiers:this.modifiers,...e,text,unmodifiedText:text,
   ...(this.modifiers&MODIFIER_BITS.Meta&&key.length===1?{commands:[]}:{})});}
 async up(key){key=canonicalKey(key);const e=keyEvent(key);if(MODIFIER_BITS[key])this.modifiers&=~MODIFIER_BITS[key];
  await this.cdp.send('Input.dispatchKeyEvent',{type:'keyUp',modifiers:this.modifiers,...e,text:undefined});}
 async press(combo){const keys=combo.split('+').map(k=>k==='ControlOrMeta'?'Meta':k);
  for(const k of keys)await this.down(k);for(const k of [...keys].reverse())await this.up(k);}
 async type(text){for(const ch of text)await this.press(ch);}
 async insertText(text){await this.cdp.send('Input.insertText',{text});}
}
export class Mouse{
 constructor(cdp,offset,modifiers=()=>0){this.cdp=cdp;this.offset=offset;this.modifiers=modifiers;this.x=0;this.y=0;this.buttons=0;}
 async event(type,x,y,extra={}){const o=await this.offset();
  await this.cdp.send('Input.dispatchMouseEvent',{type,x:x+o.x,y:y+o.y,buttons:this.buttons,modifiers:this.modifiers(),...extra});}
 async move(x,y,{steps=1}={}){const fx=this.x,fy=this.y;
  for(let i=1;i<=steps;i++)await this.event('mouseMoved',fx+(x-fx)*i/steps,fy+(y-fy)*i/steps,this.buttons?{button:'left'}:{});
  this.x=x;this.y=y;}
 async down({button='left',clickCount=1}={}){this.buttons=1;await this.event('mousePressed',this.x,this.y,{button,clickCount});}
 async up({button='left',clickCount=1}={}){this.buttons=0;await this.event('mouseReleased',this.x,this.y,{button,clickCount});}
 async click(x,y,options={}){await this.move(x,y);await this.down(options);await this.up(options);}
 async wheel(deltaX,deltaY){const o=await this.offset();
  await this.cdp.send('Input.dispatchMouseEvent',{type:'mouseWheel',x:this.x+o.x,y:this.y+o.y,deltaX,deltaY});}
}
const call=(fn,...args)=>`(${typeof fn==='string'?`()=>(${fn})`:fn.toString()})(${args.map(a=>a===undefined?'undefined':JSON.stringify(a)).join(',')})`;
// Playwright's { hasText } narrows a step by its normalized text content:
// a case-insensitive substring for a string, or a RegExp.
function step(css,{hasText}={}){
 if(hasText==null)return css;
 return {css,text:hasText instanceof RegExp?{source:hasText.source,flags:hasText.flags}:String(hasText)};
}
// The supported role is a button, with the accessible name precedence used
// by these shipping steps: labelledby, aria-label, then its visible text.
function roleStep(role,{name,exact=false,includeHidden=false,...rest}={}){
 if(role!=='button'||Object.keys(rest).length)throw new UndefinedNativeAdapterError('Unsupported role selector: '+role);
 return {css:'button,[role="button"],input[type="button"],input[type="submit"]',role,
  name:name instanceof RegExp?{source:name.source,flags:name.flags}:name,exact,includeHidden};
}
export class Locator{
 constructor(page,selectors,index=null){this.page=page;this.selectors=selectors;this.index=index;}
 locator(selector,options){return new Locator(this.page,[...this.selectors,...(this.index===null?[]:[{index:this.index}]),step(selector,options)]);}
 // Playwright's filter({hasText}): the last selector keeps only matches
 // whose text contains it, as locator(css,{hasText}) does.
 filter({hasText,...rest}={}){
  const last=this.selectors.at(-1);
  if(Object.keys(rest).length||hasText==null||typeof last!=='string')throw new UndefinedNativeAdapterError('Locator shim filters by hasText on a plain selector only');
  return new Locator(this.page,[...this.selectors.slice(0,-1),step(last,{hasText})],this.index);
 }
 and(other){
  if(other.page!==this.page||other.selectors.length!==1||typeof other.selectors[0]!=='string'||other.index!==null)
   throw new UndefinedNativeAdapterError('Locator intersection requires one plain selector in the same frame');
  const selectors=[...this.selectors],last=selectors.pop(),suffix=':is('+other.selectors[0]+')';
  selectors.push(typeof last==='string'?last+suffix:{...last,css:last.css+suffix});
  return new Locator(this.page,selectors,this.index);
 }
 first(){return new Locator(this.page,this.selectors,0);}
 last(){return new Locator(this.page,this.selectors,-1);}
 nth(i){return new Locator(this.page,this.selectors,i);}
 getByRole(role,options){return new Locator(this.page,[...this.selectors,...(this.index===null?[]:[{index:this.index}]),roleStep(role,options)]);}
 // Resolve inside the page: each selector narrows the previous matches.
 query(body,arg){return `(()=>{let els=[document];const norm=t=>t.replace(/\\s+/g,' ').trim();
  for(const s of ${jsLiteral(this.selectors)}){if(typeof s==='object'&&'index' in s){els=[...new Set(els)];els=s.index<0?els.slice(s.index):els.slice(s.index,s.index+1);continue;}
   els=els.flatMap(e=>[...e.querySelectorAll(typeof s==='string'?s:s.css)]);
   if(typeof s!=='string'&&s.role)els=els.filter(e=>{
    if(!s.includeHidden&&(e.closest('[aria-hidden="true"], [hidden]')||!e.getClientRects().length||getComputedStyle(e).visibility==='hidden'))return false;
    const refs=e.getAttribute('aria-labelledby')?.split(/\\s+/).map(id=>document.getElementById(id)).filter(Boolean);
    const name=norm(refs?.length?refs.map(el=>el.textContent).join(' '):e.getAttribute('aria-label')??(e.tagName==='INPUT'?e.value:e.textContent));
    if(s.name==null)return true;
    if(typeof s.name==='string')return s.exact?name===norm(s.name):name.toLowerCase().includes(norm(s.name).toLowerCase());
    return new RegExp(s.name.source,s.name.flags).test(name);
   });
   else if(typeof s!=='string')els=els.filter(e=>typeof s.text==='string'?norm(e.textContent).toLowerCase().includes(norm(s.text).toLowerCase()):new RegExp(s.text.source,s.text.flags).test(norm(e.textContent)));}
  els=[...new Set(els)];const index=${jsLiteral(this.index)};
  if(index!==null)els=index<0?els.slice(index):els.slice(index,index+1);return (${body})(els,${jsLiteral(arg)});})()`;}
 async all(fn,arg){return this.page.evalExpression(this.query(`(els,arg)=>(${fn.toString()})(els,arg)`,arg));}
 async one(fn,arg,{timeout=5000}={}){const end=Date.now()+timeout;
  for(;;){const r=await this.page.evalExpression(this.query(`(els,arg)=>els.length===0?{missing:true}:els.length>1&&${this.index===null}?{strict:els.length}:{value:(${fn.toString()})(els[0],arg)}`,arg));
   if(r.strict)throw Error(`strict mode violation: ${this.selectors.map(s=>typeof s==='string'?s:s.css+':has-text('+JSON.stringify(s.text)+')').join(' ')} resolved to ${r.strict} elements`);
   if(!r.missing)return r.value;if(Date.now()>end)throw timeoutError('Timeout waiting for '+this.selectors.map(s=>typeof s==='string'?s:s.css+':has-text('+JSON.stringify(s.text)+')').join(' '),Date.now()-(end-timeout));await pause(50);}}
 count(){return this.all(els=>els.length);}
 allTextContents(){return this.all(els=>els.map(e=>e.textContent));}
 allInnerTexts(){return this.all(els=>els.map(e=>e.innerText));}
 evaluate(fn,arg){return this.page.evalExpression(this.query(`(els,arg)=>{if(!els[0])throw Error('No element for locator');return (${fn.toString()})(els[0],arg)}`,arg));}
 evaluateAll(fn,arg){return this.all(fn,arg);}
 getAttribute(name,o){return this.one((e,n)=>e.getAttribute(n),name,o);}
 textContent(o){return this.one(e=>e.textContent,undefined,o);}
 innerText(o){return this.one(e=>e.innerText,undefined,o);}
 inputValue(o){return this.one(e=>e.value,undefined,o);}
 isVisible(){return this.all(els=>{const e=els[0];if(!e)return false;const r=e.getBoundingClientRect();const s=getComputedStyle(e);
  return r.width>0&&r.height>0&&s.visibility!=='hidden'&&s.display!=='none';});}
 isEnabled(){return this.one(e=>!e.disabled);}
 isHidden(){return this.isVisible().then(v=>!v);}
 async waitFor({state='visible',timeout=5000}={}){const end=Date.now()+timeout;
  for(;;){const [count,visible]=await Promise.all([this.count(),this.isVisible()]);
   if(state==='attached'&&count||state==='detached'&&!count||state==='visible'&&visible||state==='hidden'&&!visible)return;
   if(Date.now()>end)throw timeoutError(`Timeout waiting for ${this.selectors.map(s=>typeof s==='string'?s:s.css+':has-text('+JSON.stringify(s.text)+')').join(' ')} to be ${state}`,Date.now()-(end-timeout));await pause(50);}}
 boundingBox(){return this.all(els=>{const e=els[0];if(!e)return null;const r=e.getBoundingClientRect();
  return r.width||r.height?{x:r.x,y:r.y,width:r.width,height:r.height}:null;});}
 scrollIntoViewIfNeeded(){return this.one(e=>{e.scrollIntoView({block:'nearest',inline:'nearest'});return true;});}
 focus(){return this.one(e=>{e.focus();return true;});}
 blur(){return this.one(e=>{e.blur();return true;});}
 dispatchEvent(type,init={}){return this.one((e,a)=>{e.dispatchEvent(new (a.type.startsWith('pointer')?PointerEvent:a.type.startsWith('mouse')||a.type==='click'||a.type==='contextmenu'?MouseEvent:a.type.startsWith('key')?KeyboardEvent:Event)(a.type,{bubbles:true,cancelable:true,composed:true,...a.init}));return true;},{type,init});}
 selectOption(value){return this.one((e,v)=>{e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}));return [e.value];},value);}
 // Playwright's actionability: visible, stable across animation frames, and
 // the hit target at the requested point (center by default). Explicit
 // positions need the same checks; a zero-height list must not hit its backdrop.
 async center({timeout=5000,position}={}){await this.waitFor({timeout});await this.scrollIntoViewIfNeeded();const end=Date.now()+timeout;
  for(let last=null;;){// A throttled (background) document may never paint; a timer bounds the wait.
   const r=await this.evaluate((e,position)=>new Promise(done=>{const read=()=>{const b=e.getBoundingClientRect(),x=b.x+(position?.x??b.width/2),y=b.y+(position?.y??b.height/2);
    done({x:b.x,y:b.y,width:b.width,height:b.height,pointX:x,pointY:y,hit:e.contains(document.elementFromPoint(x,y))});};
    requestAnimationFrame(()=>requestAnimationFrame(read));setTimeout(read,100);}),position);
   if(r.width&&r.height&&r.hit&&last&&['x','y','width','height'].every(k=>r[k]===last[k]))return {x:r.pointX,y:r.pointY};
   if(Date.now()>end)throw timeoutError(`Timeout waiting for ${this.selectors.map(s=>typeof s==='string'?s:s.css+':has-text('+JSON.stringify(s.text)+')').join(' ')} to be stable and receive pointer events`,Date.now()-(end-timeout));last=r;}}
 async click({button='left',clickCount=1,modifiers=[],position,timeout=5000}={}){
  const p=await this.center({position,timeout});
  for(const m of modifiers)await this.page.keyboard.down(m==='ControlOrMeta'?'Meta':m);
  await this.page.mouse.move(p.x,p.y);
  for(let i=1;i<=clickCount;i++){await this.page.mouse.down({button,clickCount:i});await this.page.mouse.up({button,clickCount:i});}
  for(const m of [...modifiers].reverse())await this.page.keyboard.up(m==='ControlOrMeta'?'Meta':m);}
 dblclick(o={}){return this.click({...o,clickCount:2});}
 async hover(){const p=await this.center();await this.page.mouse.move(p.x,p.y);}
 async fill(value){await this.focus();
  await this.one((e,v)=>{e.value=v;e.dispatchEvent(new InputEvent('input',{bubbles:true,inputType:'insertText',data:v}));return true;},value);}
 async press(key){await this.focus();await this.page.keyboard.press(key);}
 async type(text){await this.focus();await this.page.keyboard.type(text);}
 async pressSequentially(text,{delay=0}={}){await this.focus();for(const ch of String(text)){await this.page.keyboard.type(ch);if(delay)await pause(delay);}}
 screenshot(){throw new UndefinedNativeAdapterError('Locator shim lacks screenshot');}
 page(){return this.page;}
}
export class Page{
 // frame: null for a top-level target; otherwise the host iframe's id.
 constructor({cdp,url,frame=null,host=null,closed=()=>false}){
  this.cdp=cdp;this.pageUrl=url;this.frame=frame;this.host=host;this.closedProbe=closed;this.contexts=new Map();
  this.keyboard=new Keyboard(cdp);this.mouse=new Mouse(cdp,()=>this.offset(),()=>this.keyboard.modifiers);
 }
 async offset(){if(!this.frame)return {x:0,y:0};
  return this.cdp.eval(`(()=>{const r=document.getElementById(${jsLiteral(this.frame)}).getBoundingClientRect();return {x:r.x,y:r.y}})()`);}
 async contextId(){
  if(!this.frame)return undefined;
  // One context map per connection: frame pages share the host connection,
  // and a second Runtime.enable on it reports no existing contexts.
  if(!this.cdp.frameContexts){const contexts=this.cdp.frameContexts=new Map();
   this.cdp.on('Runtime.executionContextCreated',({context})=>{if(context.auxData?.isDefault)contexts.set(context.auxData.frameId,context.id);});
   this.cdp.on('Runtime.executionContextDestroyed',({executionContextId})=>{for(const [f,id] of contexts)if(id===executionContextId)contexts.delete(f);});
   this.cdp.on('Runtime.executionContextsCleared',()=>contexts.clear());
   await this.cdp.send('Runtime.enable');}
  this.contexts=this.cdp.frameContexts;
  const tree=(await this.cdp.send('Page.getFrameTree')).frameTree;
  const src=await this.cdp.eval(`document.getElementById(${jsLiteral(this.frame)}).src`);
  const child=(tree.childFrames||[]).find(f=>f.frame.url===src);
  if(!child)throw Error('Island frame not loaded: '+this.frame);
  for(let i=0;i<50&&!this.contexts.has(child.frame.id);i++)await pause(20);
  if(!this.contexts.has(child.frame.id))throw Error('No script context for '+this.frame);
  return this.contexts.get(child.frame.id);
 }
 async evalExpression(expression){return this.cdp.eval(expression,await this.contextId());}
 evaluate(fn,arg){return this.evalExpression(call(fn,arg));}
 async waitForFunction(fn,arg,{timeout=5000,polling=50}={}){const end=Date.now()+timeout;let last;
  for(;;){try{last=await this.evaluate(fn,arg);if(last)return last;}catch(e){last=e.message;}
   if(Date.now()>end)throw timeoutError('waitForFunction timed out: '+JSON.stringify(last),Date.now()-(end-timeout));await pause(typeof polling==='number'?polling:50);}}
 emulateMedia(options={}){return this.cdp.send('Emulation.setEmulatedMedia',{features:Object.entries(options).map(([name,value])=>({name:({reducedMotion:'prefers-reduced-motion',colorScheme:'prefers-color-scheme'})[name]||name,value}))});}
 waitForTimeout(ms){return pause(ms);}
 async waitForLoadState(){await this.waitForFunction(()=>document.readyState!=='loading');}
 locator(selector,options){return new Locator(this,[step(selector,options)]);}
 frameLocator(selector){return new ChildFramePage(this,selector);}
 // Playwright's page.$: the first match, or null when nothing matches.
 async $(selector){const found=this.locator(selector);return await found.count()?found.first():null;}
 $$eval(selector,fn,arg){return this.locator(selector).all(fn,arg);}
 getByRole(role,options){return new Locator(this,[roleStep(role,options)]);}
 isVisible(selector){return this.locator(selector).isVisible();}
 fill(selector,value){return this.locator(selector).fill(value);}
 press(selector,key){return this.locator(selector).press(key);}
 hover(selector){return this.locator(selector).hover();}
 click(selector,o){return this.locator(selector).click(o);}
 dblclick(selector,o){return this.locator(selector).dblclick(o);}
 waitForSelector(selector,o){return this.locator(selector).waitFor(o);}
 focus(selector){return this.locator(selector).focus();}
 textContent(selector){return this.locator(selector).textContent();}
 getAttribute(selector,name){return this.locator(selector).getAttribute(name);}
 inputValue(selector){return this.locator(selector).inputValue();}
 url(){return this.pageUrl;}
 isClosed(){return this.closed===true||this.closedProbe();}
 screenshot(){throw new UndefinedNativeAdapterError('Page shim lacks screenshot');}
 // Only a target's close: a page's own events don't cross this connection.
 async waitForEvent(name,{timeout=5000}={}){
  if(name!=='close'||!this.app)throw new UndefinedNativeAdapterError('Page shim waits only for a tab closing');
  const end=Date.now()+timeout;
  for(;;){await this.app.refresh();if(this.isClosed())return;
   if(Date.now()>end)throw timeoutError('Timeout waiting for the page to close',Date.now()-(end-timeout));await pause(50);}}
 context(){if(!this.app)throw new UndefinedNativeAdapterError('Page shim lacks context');return this.app.context();}
 bringToFront(){return this.cdp.send('Page.bringToFront');}
}
// Refusals made before any script ran: no such frame in that process, or its
// context is already gone. "Execution context was destroyed" isn't one: the
// script may have run.
const FRAME_REPLACED=/No frame for given id found|Cannot find context with specified id/;
// Resolve the actual frame owner and inspect its own document through CDP.
// An isolated automation world does not enable page scripts or change sandbox
// flags. Pointer input still enters the top-level widget at the frame's bounds.
class ChildFramePage extends Page {
 constructor(parent,selector){
  const input={send:async(method,args)=>{await parent.evaluate(()=>true);return parent.cdp.send(method,args);}};
  super({cdp:input,url:'',closed:()=>parent.isClosed()});
  this.parent=parent;this.selector=selector;this.app=parent.app;
 }
 frameLocator(){throw new UndefinedNativeAdapterError('Nested child-frame locators need a native adapter');}
 async offset(){
  const parent=await this.parent.offset();
  const box=await this.parent.locator(this.selector).evaluate(e=>{const r=e.getBoundingClientRect();return {x:r.x+e.clientLeft,y:r.y+e.clientTop};});
  return {x:parent.x+box.x,y:parent.y+box.y};
 }
 // A frame that is still loading can move to another process, or replace its
 // first empty document, between these lookups. Chromium then refuses the
 // call before anything runs, so look the frame up again, as Playwright's
 // locators do (link-routing:62's sandboxed srcdoc frame).
 async evalExpression(expression){const end=Date.now()+5000;
  for(;;)try{return await this.evalOnce(expression);}
   catch(error){if(Date.now()>end||!FRAME_REPLACED.test(error.message))throw error;await pause(50);}}
 async evalOnce(expression){
  await this.parent.evaluate(()=>true);
  const cdp=this.parent.cdp;
  const {result,exceptionDetails}=await cdp.send('Runtime.evaluate',{
   expression:`document.querySelector(${jsLiteral(this.selector)})`,contextId:await this.parent.contextId(),returnByValue:false});
  if(exceptionDetails||!result.objectId)throw Error('Frame owner is missing: '+this.selector);
  let frameId;
  try{frameId=(await cdp.send('DOM.describeNode',{objectId:result.objectId})).node.frameId;}
  finally{await cdp.send('Runtime.releaseObject',{objectId:result.objectId});}
  if(!frameId)throw Error('Selected element is not a loaded frame: '+this.selector);
  const frameCdp=this.app?await this.app.frameConnection(frameId,cdp):cdp;
  const {executionContextId}=await frameCdp.send('Page.createIsolatedWorld',{frameId,worldName:'blanc-native-test-locator'});
  return frameCdp.eval(expression,executionContextId);
 }
}
// Shipping URLs for the Island's documents and its internal pages.
export const ISLAND_FRAMES={'blanc-chrome://overlay/':'overlay','blanc-chrome://index/':'strip','blanc-chrome://float/':'floatPill','blanc-chrome://permission/':'permission','blanc-chrome://glance/':'glanceCardFrame'};
export function shippingPageUrl(url){
 if(url==='chrome://newtab/'||url.startsWith('chrome://new-tab-page'))return 'blanc://newtab/';
 // The fork's chrome://newtab/ commits its Start Page document here.
 if(url.startsWith('chrome://blanc-prototype/pages/newtab.html'))return 'blanc://newtab/'+url.slice('chrome://blanc-prototype/pages/newtab.html'.length);
 if(url.startsWith('chrome://blanc-prototype/pages/bookmarks.html'))return 'blanc://bookmarks/'+url.slice('chrome://blanc-prototype/pages/bookmarks.html'.length);
 if(url.startsWith('chrome://blanc-prototype/pages/mahjong.html'))return 'blanc://mahjong/'+url.slice('chrome://blanc-prototype/pages/mahjong.html'.length);
 if(url.startsWith('chrome://blanc-prototype/pages/paint.html'))return 'blanc://canvas/'+url.slice('chrome://blanc-prototype/pages/paint.html'.length);
 if(url.startsWith('chrome://settings/'))return 'blanc://settings/';
 return url;
}
// The blank active tab of the window set-aside pages live in: not a page.
const HOLD_ANCHOR='about:blank#blanc-hold';
// Playwright's ElectronApplication, minus the main process: main-process
// evaluation has no fork equivalent, so each one is ported (main-ports.mjs)
// and any other stays undefined.
export function createAppShim(fixture){
 const pages=new Map();
 const ported={};
 const frameConnections=new Map();
 const app={
  windows(){return [...pages.values()];},
  evaluate(fn,arg){
   const port=PORTS[sourceKey(fn)];
   // A rejection, not a throw: a cleanup that catches (ctx.app?.evaluate(...)
   // .catch()) stays a no-op, and an awaited step still fails as undefined.
   if(!port)return Promise.reject(new UndefinedNativeAdapterError('Shipping main-process evaluate needs a native adapter'));
   return port(fixture,ported,arg);
  },
  async frameConnection(frameId,parent){
   const target=(await fixture.targets()).find(t=>t.id===frameId&&t.type==='iframe');
   if(!target)return parent;
   if(!frameConnections.has(frameId))frameConnections.set(frameId,await fixture.connectTarget(target));
   return frameConnections.get(frameId);
  },
  firstWindow(){return pages.get('strip');},
  // Playwright's BrowserContext. pages() is synchronous, so a poll sees a
  // new or navigated tab on its next read.
  context(){return {
   pages(){app.refresh().catch(()=>{});return [...pages.values()].filter(page=>page.targetId);},
   async cookies(){return (await fixture.browser.send('Storage.getCookies')).cookies;},
  };},
  // Lets go of every tab: Chromium won't discard a page with DevTools attached,
  // and Playwright's hold on shipping's pages doesn't count as that. Closing
  // the socket only asks: wait until the browser has let go too, or it refuses
  // the next quiet (11 of 36 first tries on a hosted Windows runner, none with
  // the wait, December 19, 2026).
  async releasePages(only=null){
   const released=new Set();
   for(const page of only?[only]:pages.values())if(page.targetId&&page.cdp){page.cdp.close();page.cdp=null;released.add(page.targetId);}
   for(const end=Date.now()+2000;released.size&&Date.now()<end;await new Promise(r=>setTimeout(r,5))){
    const {targetInfos}=await fixture.browser.send('Target.getTargets');
    if(!targetInfos.some(t=>t.attached&&released.has(t.targetId)))return;
   }
  },
  // A relaunch replaces every connection; pages are rebuilt on refresh.
  reset(){for(const page of pages.values())page.closed=true;pages.clear();for(const cdp of frameConnections.values())cdp.close();frameConnections.clear();},
  async refresh(){
   for(const [url,frame] of Object.entries(ISLAND_FRAMES))if(!pages.has(frame)){const page=new Page({cdp:fixture.host,url,frame,host:fixture.host});page.app=app;pages.set(frame,page);}
   const allTargets=await fixture.targets();
   // Each native window owns an Island host. Expose its real iframe pages,
   // too, so shipping's two-window assertions inspect both renderers.
   const hosts=allTargets.filter(t=>t.type==='page'&&t.url==='chrome://blanc-prototype/host.html');
   const liveHosts=new Set(hosts.map(t=>t.id));
   for(const [key,page] of pages)if(page.hostTargetId&&!liveHosts.has(page.hostTargetId)){page.closed=true;pages.delete(key);}
   for(const target of hosts){
    if(target.id===fixture.hostTargetId||pages.has('island:'+target.id+':strip'))continue;
    const host=await fixture.connectTarget(target);
    for(const [url,frame] of Object.entries(ISLAND_FRAMES)){
     const page=new Page({cdp:host,url,frame,host});page.app=app;page.hostTargetId=target.id;
     pages.set('island:'+target.id+':'+frame,page);
    }
   }
   const targets=allTargets.filter(t=>t.type==='page'&&!t.url.startsWith('chrome://blanc-prototype/host.html')&&t.url!==HOLD_ANCHOR);
   const live=new Set(targets.map(t=>t.id));
   for(const [key,page] of pages)if(page.targetId&&!live.has(page.targetId)){page.closed=true;pages.delete(key);}
   // A tab keeps its target as it navigates.
   for(const t of targets)if(pages.has(t.id))pages.get(t.id).pageUrl=shippingPageUrl(t.url);
   for(const t of targets)if(!pages.has(t.id)){
    const page=new Page({cdp:null,url:shippingPageUrl(t.url),closed:()=>page.closed===true});page.targetId=t.id;page.app=app;
    // Connect lazily; most steps never touch tab documents.
    const connectFor=async()=>{if(!page.cdp){page.cdp=await fixture.connectTarget(t);page.keyboard=new Keyboard(page.cdp);page.mouse=new Mouse(page.cdp,()=>page.offset(),()=>page.keyboard.modifiers);}return page.cdp;};
    for(const m of ['evalExpression','offset','bringToFront'])page[m]=(orig=>async(...a)=>{await connectFor();return orig.apply(page,a);})(Page.prototype[m]);
    pages.set(t.id,page);
   }
  },
 };
 return app;
}
