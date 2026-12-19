import assert from 'node:assert/strict';
import {inSettings} from '../adapters/commands.mjs';
// Shipping's chrome is a full-window WebContents. The fork's strip is only
// 68px high in Island mode; in vertical mode it fills the window for the rail.
// Keep the resize and rendered-size assertions, addressing the actual views.
async function resize(width, height) {
 await this.frame('strip').bringToFront();
 await this.call('setWindowContentSize', width, height);
 await this.waitFor(() => this.call('windowContentBounds'),
  b => b?.width === width && b?.height === height, `${width}x${height} content bounds`, 7000);
 if (await this.call('tabLayout') === 'vertical') {
  await this.waitFor(() => this.frame('strip').evaluate(() => ({width: innerWidth, height: innerHeight})),
   b => b.width === width && b.height === height, `${width}x${height} rail renderer viewport`, 7000);
 }
}
// Browser.setWindowBounds can finish before Views lays out the split and
// the Island polls it. A drag uses the Island's cached page area (Linux, then
// Windows from night 20261203-0929 and the Mac from night 20261205-0416).
export async function waitForGlanceResize(w,width,height) {
 await w.waitFor(()=>w.hostEval('window.BlancPrototypeHost.refresh().then(()=>window.BlancPrototypeHost.api.getAllTabs())'),s=>{
  if (s.glanceTabId == null) return true;
  const area=s.glanceArea??s.splitGeometry?.pageArea;
  const islandY=s.glanceArea?.islandY??s.splitGeometry?.islandY??0;
  return area?.width===width && area.y+islandY+area.height===height;
 }, 'Glance layout after resize');
}
// Opening the editor changes the popup height and moves its scroll area, so
// the next click waits for the editor to settle (every platform). A case
// whose editor never opens carries the menu's evidence (lib/spaces-evidence.mjs).
export async function openSpaceEditor(name) {
 const page=this.frame('overlay');
 const {items}=await this.call('workspaceAction','list');
 const space=items.find(s=>s.name===name);
 assert.ok(space,'Space to edit: '+name);
 // The menu also morphs as it opens: on Linux under Chromium 160 a press
 // ~300ms in, mid-morph, landed on the row's open button instead of Edit,
 // switching Space and closing the menu (F41-named-workspaces:16's evidence).
 await page.waitForSelector('#workspaceSwitcher[data-view="list"]:not(.morphing)');
 await page.click(`[data-focus-key="edit:${space.id}"]`);
 await page.waitForSelector('#workspaceSwitcher[data-view="edit"]:not(.morphing)');
 return page;
}
export async function openLinuxSpacePicker(name) {
 const page=await openSpaceEditor.call(this,name);
 await page.click('[data-focus-key="color:custom"]');
 await page.waitForSelector('.space-picker-hex');
}
// The first card rectangle belongs to the opening morph. Aim relative to
// the fully expanded card, outside hover-panel-leave's eight-pixel slack.
export async function moveOffSettledPanel() {
 await this.frame('overlay').waitForSelector('body[data-mode="panel"] #islandPanel:not(.morph-start):not(.morph-run):not(.retracting)');
 const card=await this.call('overlayPanelRect');
 assert.ok(card?.left > 9,'space outside the expanded panel: '+JSON.stringify(card));
 const input={type:'mouseMove',x:Math.max(1,Math.floor(card.left)-60),y:Math.round(card.top+20)};
 assert.equal(await this.call('sendOverlayInput',input),true);
}
// F1-6, "motion inside the Island does not postpone opening", on Windows and
// Linux.
// Shipping's step waits for the host's hover state after every move and
// requires the panel within 600 ms of the first; on a hosted Windows or Linux
// arm64 runner those round trips alone use that up. Here moves go out back to back while a
// separate loop watches for the panel, and the panel opening while they still
// arrive proves the point only if no gap between them was as long as the
// dwell (island-hover-open.js, 300 ms): a postponing timer would then never
// have run out.
const HOVER_DWELL_MS=300;
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
export async function moveWithinIslandUntilOpen() {
 const rect=this.hoverIslandRect,offsets=[-10,-5,0,5,10,5,0,-5];
 const deadline=Date.now()+3000;
 let opened=false,last=null,gap=0,move=0;
 const watch=(async()=>{
  while(!opened&&Date.now()<deadline){
   if(await this.call('overlayMode')==='panel'){opened=true;return;}
   await pause(25);
  }
 })();
 while(!opened&&Date.now()<deadline){
  const input={type:'mouseMove',x:Math.round(rect.x+rect.width/2+offsets[move++%offsets.length]),y:Math.round(rect.y+rect.height/2)};
  assert.equal(await this.call('sendChromeMouseInput',input),true,'chrome mouse input was not sent');
  const now=Date.now();
  if(last!==null)gap=Math.max(gap,now-last);
  last=now;
  await pause(10);
 }
 await watch;
 if(opened)assert.ok(gap<HOVER_DWELL_MS,`a ${gap} ms gap between moves is as long as the hover dwell`);
 this.hoverOpenedDuringMotion=opened;
}
// The Island swells 2% as the real pointer nears it (styles.css, --island-k),
// and an unattended Mac night can't keep the owner's pointer away: on night
// 20261207-1419 it rested inside the 250 px range and the default Island
// measured 44.8 px. Divide the swell back out, as reportIslandRect and
// pillWidth do; an open shield or Spaces menu draws none.
export function restingPillHeight({height,k,open}) {
 return open ? height : height/(1+0.02*(Number(k)||0));
}
async function islandAtRest(pill,strip) {
 const measure=async()=>({
  ...await this.frame('strip').evaluate(()=>{
   const el=document.getElementById('islandPill');
   const style=getComputedStyle(el),rect=el.getBoundingClientRect();
   const ends=[el.querySelector('#pillNav button'),el.querySelector('.pill-close')];
   const padding=[style.paddingLeft,style.paddingRight].map(n=>parseFloat(n)*Number(style.zoom));
   return {radius:parseFloat(style.borderTopLeftRadius)*Number(style.zoom),shape:style.cornerTopLeftShape,
    padding,controls:ends.map(button=>button.getBoundingClientRect().width/rect.height),
    space:el.querySelector('#pillSpace')?.getBoundingClientRect().width||0,
    height:rect.height,k:el.style.getPropertyValue('--island-k'),
    open:el.classList.contains('shield-open')||el.classList.contains('spaces-open'),
    strip:document.getElementById('strip').getBoundingClientRect().height};
  }),
  pageTop:(await this.call('activeGuestBounds'))?.y??null,
 });
 const geometry=await this.waitFor(measure,
  m=>Math.round(restingPillHeight(m))===pill&&Math.round(m.strip)===strip&&m.pageTop===strip,
  `a ${pill}px Island in a ${strip}px strip`);
 assert.deepEqual([Math.round(restingPillHeight(geometry)),Math.round(geometry.strip),geometry.pageTop],[pill,strip,strip]);
 // The iPhone Island's corners: 0.4432 of the height, superellipse(1.25).
 assert.equal(geometry.shape,'superellipse(1.25)');
 assert.ok(Math.abs(geometry.radius-pill*0.4432)<0.05,JSON.stringify(geometry));
 assert.equal(geometry.space,0);
 const scale=pill===44?1:pill===50?1.3/1.15:1.45/1.15;
 for(const padding of geometry.padding)assert.ok(Math.abs(padding-10*scale)<0.1,JSON.stringify(geometry));
 for(const ratio of geometry.controls)assert.ok(Math.abs(ratio*pill-26*scale)<0.1,JSON.stringify(geometry));
}
// Every platform measures the panel mid-morph without the settled step:
// Linux and Windows first (the first Windows nightly's
// island-and-commands:115), macOS since the panel opens height first and its
// width follows (December 10, 2026), when the first rectangle is near the
// pill's width and 60px left of it can still be on the finished card.
export function windowLayoutSteps(platform=process.platform) {
 return new Map([
 ['I move the pointer off the panel',moveOffSettledPanel],
 // Every platform clicks inside the Space editor only once its opening
 // morph has settled: Windows and Linux first, macOS since Chromium 160.
 ['I open the color picker for {string}',openLinuxSpacePicker],
 ['the Island is {int}px tall in a {int}px strip, with the page just below',islandAtRest],
 ['I edit {string} to the color {string} and the symbol {string}',async function(name,color,symbol){
  const page=await openSpaceEditor.call(this,name);
  await page.click(`[data-focus-key="color:${color}"]`);
  await page.click(`[data-focus-key="symbol:${symbol}"]`);
 }],
 ['I give {string} the custom color {string}',async function(name,hex){
  await openLinuxSpacePicker.call(this,name);
  await this.frame('overlay').fill('.space-picker-hex',hex);
 }],
 ['I delete {string} from its editor',async function(name){
  const page=await openSpaceEditor.call(this,name);
  await page.click('[data-focus-key="delete"]');
  await page.waitForSelector('[data-focus-key="undo"]');
 }],
 ...(platform!=='darwin'?[['I move within the Island every 50 milliseconds',moveWithinIslandUntilOpen]]:[]),
 ["the window's page is {int} by {int}",async function(width,height){
  await resize.call(this,width,height);
  await waitForGlanceResize(this,width,height);
 }],
 ['the window is 640 by 480 with the Island at 125%', async function(){await resize.call(this,640,480);}],
 ['the tab list keeps at least two rows and the footer stays in the window', async function(){
  const page=this.frame('overlay');await this.native('setIslandZoomFactor',[1.25]);
  try {
   await page.locator('#islandDrawer').waitFor({state:'visible'});
   const measure=()=>page.evaluate(()=>({listHeight:document.getElementById('islandList').getBoundingClientRect().height,
    drawerHeight:document.getElementById('islandDrawer').getBoundingClientRect().height,
    footerBottom:document.getElementById('islandFooter').getBoundingClientRect().bottom,height:innerHeight}));
   const settled=await this.waitFor(measure,m=>Math.abs(m.height-480/1.25)<=2,'125% Island viewport');
   assert.ok(settled.listHeight>=64,JSON.stringify(settled));
   assert.ok(settled.footerBottom<=settled.height+1,JSON.stringify(settled));
  } finally {await this.native('setIslandZoomFactor',[1]);await resize.call(this,1280,800);}
 }],
 ['I choose {string} vertical tab text in Settings', async function(size) {
  assert.equal(await this.call('tabLayout'),'vertical');
  const value=await inSettings(this,'appearance',async(size,d)=>{
   const control=d.find('#blancVerticalTabsTextSize');
   if(!control)return {missing:'vertical tab text size'};
   const select=control.shadowRoot.querySelector('select');
   select.value=size;select.dispatchEvent(new Event('change',{bubbles:true}));
   await new Promise(r=>setTimeout(r,300));
   return {value:control.pref.value};
  },size);
  assert.equal(value,size);
 }],
 ['I resize the desktop window to {int} by {int}', resize],
 ['a {int} by {int} desktop window with the vertical tab layout', async function(width, height) {
  await this.call('setTabLayout', 'vertical');
  await resize.call(this, width, height);
  this.verticalWindow = {width, height};
  if (width === 640 && height === 480) await this.call('groupActiveByName', 'minimum-window-group-label');
  await this.frame('strip').waitForFunction(() => document.documentElement.dataset.tabLayout === 'vertical');
  await this.frame('strip').locator('#verticalTabsRail:not([hidden])').waitFor();
 }],]);
}
export const WINDOW_LAYOUT_STEPS = windowLayoutSteps();
