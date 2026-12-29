import fs from 'node:fs';
import path from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {setTimeout as pause} from 'node:timers/promises';
import {UndefinedNativeAdapterError} from '../lib/adapters.mjs';
// Shipping's Arc steps write Arc's file in the Mac layout under the synthetic
// browser home. On Windows the browser reads Arc's own Store folder
// (tab_import.inc ArcPath), so that folder is a junction to the Mac one.
// Arc's Store folder ends in its publisher's hash; tab_import.inc finds it by
// this prefix and takes it only when it is the one such package.
export const ARC_WINDOWS_PACKAGE_PREFIX='TheBrowserCompany.Arc_';
export const ARC_WINDOWS_FOLDER=['Packages',ARC_WINDOWS_PACKAGE_PREFIX+'ttt1ap7aakyb4','LocalCache','Local','Arc'];
export function linkArcFolder(home,platform=process.platform,fsApi=fs){
 if(platform!=='win32')return false;
 const mac=path.join(home,'Library','Application Support','Arc'),windows=path.join(home,...ARC_WINDOWS_FOLDER);
 fsApi.mkdirSync(mac,{recursive:true});fsApi.mkdirSync(path.dirname(windows),{recursive:true});
 if(!fsApi.existsSync(windows))fsApi.symlinkSync(mac,windows,'junction');
 return true;
}
const exec = promisify(execFile);
async function command(tool,...args) {
 return (await exec(tool,args,{encoding:'utf8',timeout:8000})).stdout;
}

export async function chooseLinuxArcFile(file,pid,run=command) {
 if (!path.isAbsolute(file) || !fs.statSync(file).isFile()) throw Error('Expected a copied sidebar file');
 const xdotool = (...args) => run('xdotool',...args);
 // The dialog's title in the interface language (shipping's
 // arcImport.chooseFile.title: "Choose Arc’s StorableSidebar.json"), or the
 // title older builds drew. ".*" stands for the apostrophe in any locale.
 const match=['--onlyvisible','--name','^Choose (Arc.* )?StorableSidebar\\.json$'];
 const dialog=(await xdotool('search','--sync',...match)).trim();
 const mapped=performance.now();
 if (!/^[1-9][0-9]*$/.test(dialog)) throw Error('Expected one visible Arc file dialog for the fixture process');
 // A portal dialog belongs to its backend process. Chromium exports its X11
 // parent to the portal; only accept a transient of this fixture's browser.
 const ownedByFixture = async window => {
  try { return (await xdotool('getwindowpid',window)).trim() === String(pid); }
  catch { return false; } // _NET_WM_PID is optional.
 };
 if (!await ownedByFixture(dialog)) {
  const transient=await run('xprop','-id',dialog,'WM_TRANSIENT_FOR');
  const parent=/window id # (0x[0-9a-f]+)/i.exec(transient)?.[1];
  if (!parent || !await ownedByFixture(parent))
   throw Error('Arc chooser does not belong to the fixture browser');
 }
 const key=(...keys)=>xdotool('key','--window',dialog,'--clearmodifiers',...keys);
 const visible=async () => {
  try { return (await xdotool('search',...match)).trim().split(/\s+/).includes(dialog); }
  catch (error) { if (error.code===1) return false; throw error; }
 };
 await xdotool('windowfocus','--sync',dialog);
 // GTK may have mapped its window before realizing the location widget.
 // Read back its selected text through PRIMARY, on this fixture's X display.
 let verified=false;
 const deadline=mapped+12000;
 while (!verified && performance.now()<deadline) {
  await key('ctrl+l','ctrl+a');
  await xdotool('type','--window',dialog,'--clearmodifiers','--',file);
  await key('ctrl+a');
  try { verified=await run('xsel','--primary','--output')===file; }
  catch (error) { if (error.code!==1) throw error; }
  if (!verified) await pause(100);
 }
 if (!verified) throw Error('GTK location entry did not select the exact copied sidebar path');
 // IsAcceptResponseAllowed in select_file_dialog_linux_gtk.cc ignores
 // acceptance during the first 500ms. Completion can also consume Return.
 // Recheck the original XID and focus before sending any further input.
 while (await visible()) {
  if (performance.now()>=deadline) throw Error('GTK did not close the verified Arc file dialog');
  if (performance.now()-mapped>=500 && (await xdotool('getwindowfocus')).trim()===dialog) {
   try { await key('Return'); }
   catch (error) { if (await visible()) throw error; return; }
  }
  await pause(100);
 }
}

export function configureArcImport(w,operation,value,platform=process.platform) {
 if (operation==='platform') {
  // The shared Before hook always says darwin. It only arranges the Mac
  // fixture layout; the native browser keeps its own platform.
  if (value!=='darwin' && !(value==='linux' && platform==='linux'))
   throw new UndefinedNativeAdapterError('The Arc Linux file-choice scenario requires a Linux host');
  linkArcFolder(w.fixture.browserHome,platform);
  return true;
 }
 if (operation==='choose-file' && platform==='linux') {w.arcChosenFile=value;return true;}
 if (operation==='choose-file' && value===null)return true;
 throw new UndefinedNativeAdapterError('Arc import native adapter: '+operation);
}
export const importSheet=(w,expression,timeout)=>w.hostEval(`(()=>{const window=globalThis.document.getElementById('sheet')?.contentWindow;const document=window?.document;if(!document||document.location.pathname!='/pages/tab-import.html')return null;return (${expression})();})()`,timeout);
export const imports={
 openTabImport:w=>w.api('openPage',['tab-import']),
 arcImportPage:(w,expression)=>importSheet(w,expression),
 async arcImport(w,operation,value){
  if(operation==='platform'||operation==='choose-file')return configureArcImport(w,operation,value);
  if(operation==='reads')return w.native('importDebug',['arc-reads']);
  if(operation==='has-session')return w.native('importDebug',['has-arc']);
  if(operation==='records'){
   const store=await w.native('importDebug',['records']);
   if(store.error)throw Error(store.error);
   const meta=(await w.api('listWorkspaces')).items;
   // An Arc import that saved Spaces is the moving-in checklist's Bring
   // your tabs and its first space, as shipping's applyArcImport records.
   // Only for Spaces imported just now: an earlier scenario's may remain
   // after a later one resets the checklist.
   if(Object.values(store.records).some(record=>record.importName&&Date.now()-record.importSequence<120000)){
    const checklist=await w.native('checklistProgress',[]);
    if(checklist&&(checklist.tabsComplete!==true||checklist.spaceComplete!==true))
     throw Error('the Arc import left the moving-in checklist unticked: '+JSON.stringify({tabs:checklist.tabsComplete,space:checklist.spaceComplete}));
   }
   // A listed space with no saved record is left out, as before; the log
   // names both sides for diagnosis.
   const missing=meta.filter(row=>!store.records[row.id]);
   if(missing.length)console.error(`arcImport records: listed spaces with no saved record ${JSON.stringify(missing.map(r=>[r.id,r.name]))}; saved ${JSON.stringify(Object.keys(store.records))}`);
   return meta.flatMap(row=>{
    const record=store.records[row.id];if(!record)return [];
    return [{id:row.id,name:row.name,urls:record.tabs.map(t=>t.url),pinned:record.tabs.map(t=>t.pinned),
     groupIds:record.tabs.map(t=>t.group<0?null:String(t.group)),groups:record.groups.map((g,i)=>({...g,id:String(i)})),
     meta:record.tabs.map(t=>({title:t.title??'',favicon:null}))}];
   });
  }
  throw new UndefinedNativeAdapterError('Arc import native adapter: '+operation);
 },
 importPage:(w,expression)=>importSheet(w,expression),
};
