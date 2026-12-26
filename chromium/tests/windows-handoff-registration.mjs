// The stable Windows installer's tab handoff link type (patch 0164): beside
// the public Electron Blanc, which claims blanc-import: at every start, the
// installer points the link at its own chrome.exe, a link opens in it, and its
// uninstall removes the registration only while it is still its own.
//
//   node chromium/tests/windows-handoff-registration.mjs STABLE_MINI_INSTALLER RESULTS_FOLDER SHIPPING_INSTALLER
//
// It installs and uninstalls both browsers for the current user, so it runs
// only on a throwaway Windows machine (BLANC_DISPOSABLE_MACHINE=1). A link here
// names a handoff that doesn't exist, so the sheet it opens says so.
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {spawn,spawnSync} from 'node:child_process';
import {pause} from './lib/cdp.mjs';
import {makeHandoff} from './lib/handoff-fixture.mjs';
import {desktopCapture} from './lib/windows-desktop.mjs';
const [installer,resultsFolder,shippingInstaller]=process.argv.slice(2).map(p=>path.resolve(p));
if(!shippingInstaller)throw Error('Usage: windows-handoff-registration.mjs STABLE_MINI_INSTALLER RESULTS_FOLDER SHIPPING_INSTALLER');
if(process.platform!=='win32'||process.env.BLANC_DISPOSABLE_MACHINE!=='1')throw Error('Needs a throwaway Windows machine (BLANC_DISPOSABLE_MACHINE=1)');
fs.mkdirSync(resultsFolder,{recursive:true});
const HKCU='HKEY_CURRENT_USER',local=process.env.LOCALAPPDATA;
const stableExe=path.join(local,'Blanc Browser','Application','chrome.exe'),electronExe=path.join(local,'Programs','Blanc','Blanc.exe');
const result={checks:[],observed:{}};
// {valueName: data} for one key ('' is the default value), or null if absent.
function reg(key){
 const r=spawnSync('reg.exe',['query',key],{encoding:'utf8'});if(r.status!==0)return null;
 const values={};
 for(const line of r.stdout.split(/\r?\n/)){const m=/^\s{4}(.*?)\s{4}REG_\w+(?:\s{4}(.*))?$/.exec(line);if(m)values[m[1]==='(Default)'?'':m[1]]=m[2]??'';}
 return values;
}
const LINK=`${HKCU}\\Software\\Classes\\blanc-import`;
const linkType=()=>({root:reg(LINK),command:reg(LINK+'\\shell\\open\\command')?.['']??null});
const owner=()=>{const c=linkType().command?.toLowerCase();return !c?null:c.startsWith(`"${stableExe.toLowerCase()}"`)?'stable':c.startsWith(`"${electronExe.toLowerCase()}"`)?'electron':c;};
// The Electron app's other entries, which neither install nor uninstall may
// change: its default-app registration and the classes it opens files with.
const APPS=`${HKCU}\\Software\\RegisteredApplications`;
const tree=key=>{const r=spawnSync('reg.exe',['query',key,'/s'],{encoding:'utf8'});return r.status===0?r.stdout.trim().split(/\r?\n/).map(l=>l.trim()).filter(Boolean):[];};
const electronEntries=()=>[...[`${HKCU}\\Software\\Clients\\StartMenuInternet\\Blanc`,`${HKCU}\\Software\\Classes\\BlancURL`,`${HKCU}\\Software\\Classes\\BlancHTML`].flatMap(tree),'RegisteredApplications Blanc = '+(reg(APPS)?.Blanc??'(missing)')];
// A fault is recorded and the check goes on, so one doesn't hide the next.
const faults=[];
const same=(before,when)=>{const now=electronEntries(),lost=before.filter(l=>!now.includes(l)),added=now.filter(l=>!before.includes(l));
 if(lost.length||added.length){faults.push(when+' changed the Electron Blanc\'s entries');(result.observed.electronEntriesChanged??={})[when]={lost,added};}return !lost.length&&!added.length;};
const powershell=(script,env={})=>spawnSync('powershell.exe',['-NoProfile','-NonInteractive','-Command',script],{encoding:'utf8',env:{...process.env,...env},timeout:60000});
// Every chrome.exe of the stable install that is a browser, not a helper.
const browsers=()=>{const r=powershell(`Get-CimInstance Win32_Process -Filter "Name='chrome.exe'" | Where-Object { $_.ExecutablePath -eq $env:EXE -and $_.CommandLine -notmatch '--type=' } | ForEach-Object { [pscustomobject]@{id=$_.ProcessId;line=$_.CommandLine} } | ConvertTo-Json -Compress`,{EXE:stableExe});
 return r.stdout.trim()?[JSON.parse(r.stdout)].flat():[];};
// The names a screen reader would hear in that browser's windows.
const texts=id=>powershell(`Add-Type -AssemblyName UIAutomationClient,UIAutomationTypes
 $c=New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::ProcessIdProperty,[int]$env:ID)
 foreach($w in [System.Windows.Automation.AutomationElement]::RootElement.FindAll('Children',$c)){ 'WINDOW '+$w.Current.Name
  foreach($e in $w.FindAll('Descendants',[System.Windows.Automation.Condition]::TrueCondition)){ if($e.Current.Name){$e.Current.Name} } }`,{ID:String(id)}).stdout.split(/\r?\n/).filter(Boolean);
// Closes the Settings sheet the way its close button does. The button is found
// by its id: a window's own caption button is named Close too.
const closeSettings=id=>powershell(`Add-Type -AssemblyName UIAutomationClient,UIAutomationTypes
 $A=[System.Windows.Automation.AutomationElement]
 $c=New-Object System.Windows.Automation.PropertyCondition($A::ProcessIdProperty,[int]$env:ID)
 $b=New-Object System.Windows.Automation.PropertyCondition($A::AutomationIdProperty,'settingsSheetClose')
 foreach($w in $A::RootElement.FindAll('Children',$c)){ $e=$w.FindFirst('Descendants',$b)
  if($e){ $e.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke(); 'closed' } }`,{ID:String(id)}).stdout.includes('closed');
const until=async(read,what,seconds=45)=>{const end=Date.now()+seconds*1000;let last;while(Date.now()<end){last=await read();if(last)return last;await pause(1000);}throw Error('Timeout waiting for '+what);};
const killAll=image=>spawnSync('taskkill.exe',['/F','/T','/IM',image],{stdio:'ignore'});
const closeAll=async()=>{killAll('chrome.exe');killAll('Blanc.exe');await pause(2000);};
async function startElectron(){
 spawn(electronExe,[],{detached:true,stdio:'ignore'}).unref();
 await until(()=>owner()==='electron','the Electron Blanc to claim the link type at its start');
 await pause(3000);killAll('Blanc.exe');await pause(2000);
}
async function installStable(){
 const run=spawnSync(installer,['--do-not-launch-chrome','--verbose-logging'],{timeout:300000});
 assert.equal(run.status,0,'installer exit');assert.ok(fs.existsSync(stableExe),'expected '+stableExe);
}
async function uninstallStable(){
 await closeAll();
 const entry=reg(`${HKCU}\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\Blanc Browser`);
 const [setup,...rest]=entry.UninstallString.match(/"[^"]+"|\S+/g).map(a=>a.replace(/^"|"$/g,''));
 result.observed.uninstallExit=spawnSync(setup,[...rest,'--force-uninstall'],{timeout:300000}).status;
 await until(()=>!fs.existsSync(stableExe),'the stable build to be uninstalled');
}
// Opens a link as Windows does for any app: by its type, naming no program.
// During a first launch, |onSeen| gets the browsers and their words each time round.
async function openLink(name,onSeen=()=>{}){
 const {link}=makeHandoff();
 const r=powershell('Start-Process -FilePath $env:LINK',{LINK:link});assert.equal(r.status,0,r.stderr);
 let seen=[];
 try{return await until(async()=>{const main=browsers();if(!main.length)return null;
  seen=main.flatMap(b=>texts(b.id));result.observed[name]={link:link.replace(/&key=.*/,'&key=…'),browsers:main.map(b=>b.line.replace(/key=[\w-]+/,'key=…')),texts:seen.slice(0,80)};
  if(seen.some(t=>/handoff/i.test(t)))return main;
  await onSeen(main,seen);return null;},'the handoff sheet for a link opened '+name,90);}
 finally{try{desktopCapture(path.join(resultsFolder,name.replaceAll(' ','-')+'.png'));}catch{}}
}
try{
 assert.equal(owner(),null,'the link type is taken before anything is installed');
 // 1. The public Blanc, as people have it, owns the link once it has started.
 spawnSync(shippingInstaller,['/S'],{stdio:'ignore',timeout:300000});
 await until(()=>fs.existsSync(electronExe),'the Electron Blanc to be installed',60);await pause(3000);killAll('Blanc.exe');
 await startElectron();result.observed.electron=linkType();const entries=electronEntries();

 // 2. Installing the stable build moves the link to it, and lists it with its other link types.
 await installStable();const type=result.observed.stable=linkType();
 assert.equal(owner(),'stable',JSON.stringify(type));
 assert.equal(type.root[''],'URL:blanc-import');assert.equal(type.root['URL Protocol'],'');
 const registered=Object.entries(reg(`${HKCU}\\Software\\RegisteredApplications`)).find(([name])=>/^Blanc\./.test(name));
 assert.ok(registered,'expected the stable build among the registered apps');
 const kinds=reg(`${HKCU}\\${registered[1]}\\URLAssociations`);result.observed.linkTypes=kinds;
 assert.ok(kinds['blanc-import']&&kinds['blanc-import']===kinds.https,JSON.stringify(kinds));
 same(entries,'installing the stable build');
 result.checks.push('installing the stable build beside Blanc 1.56.1 points blanc-import: at its chrome.exe, and lists it with its other link types');

 // 3. Windows opens a link in it, whether or not it is running.
 // The first launch ever imports the Electron Blanc's data and may restart to
 // finish. The link waits for that, goes along through the restart, and shows
 // once the person closes the import's result in Settings.
 try{
  const importing=[];let finished=null;
  await openLink('at the first launch',async(main,seen)=>{
   for(const b of main)if(!importing.some(i=>i.id===b.id))importing.push({id:b.id,line:b.line.replace(/key=[\w-]+/,'key=…')});
   // The browser that is about to restart says so for a moment too.
   if(!finished&&seen.some(t=>t.includes('Your data is here'))){
    await pause(5000);if(JSON.stringify(browsers().map(b=>b.id))!==JSON.stringify(main.map(b=>b.id)))return;
    finished=seen.slice(0,80);
    try{desktopCapture(path.join(resultsFolder,'first-launch-import-result.png'));}catch{}
    result.observed.settingsClosed=main.map(b=>closeSettings(b.id));}
  });
  result.observed.firstLaunch={browsers:importing,finished};
  assert.ok(finished,'expected the import to show its result before the link');
  // Windows gives the link as a plain argument, so only the restart writes this
  // switch. The browser before it can be gone too soon to be listed here.
  const last=importing.at(-1).line;
  assert.ok(last.includes(' --restart')&&last.includes('--blanc-handoff-link='),'expected a restart that carried the link: '+last);
  result.checks.push('a link that starts the stable build for the first time waits for the import, survives its restart, and is shown once the result is closed');
 }catch(error){faults.push('a link that starts the stable build for the first time: '+error.message);}
 await closeAll();
 const [first]=await openLink('with Blanc closed');
 assert.ok(!first.line.toLowerCase().includes('blanc.exe'));
 const again=await openLink('with Blanc running');
 assert.deepEqual(again.map(b=>b.id),[first.id],'expected the running browser to take the second link');
 result.checks.push('Windows opens a blanc-import: link in the stable build, which shows the handoff sheet, both starting it and while it runs');

 // 4. Taken back by the Electron Blanc's next start, the link survives the stable build's uninstall.
 await closeAll();await startElectron();await uninstallStable();
 result.observed.afterUninstallElectronOwned=linkType();
 assert.equal(owner(),'electron');
 if(!same(entries,'uninstalling the stable build'))spawnSync('reg.exe',['add',APPS,'/v','Blanc','/t','REG_SZ','/d',entries.at(-1).split(' = ')[1],'/f']);
 result.checks.push('once the Electron Blanc has taken the link back, uninstalling the stable build leaves it there');

 // 5. Still the stable build's own, it goes with it; the Electron Blanc's next start restores it.
 await installStable();assert.equal(owner(),'stable');await uninstallStable();
 result.observed.afterUninstallStableOwned=linkType();
 assert.deepEqual(linkType(),{root:null,command:null});same(entries,'uninstalling the stable build again');
 await startElectron();
 result.checks.push('uninstalling the stable build while it owns the link removes the whole registration, and the Electron Blanc takes the link again at its next start');
 result.faults=faults;result.result=faults.length?'fail':'pass';if(faults.length)process.exitCode=1;
}catch(error){result.result='fail';result.faults=faults;result.error=String(error.stack).slice(0,4000);result.observed.atFailure=linkType();process.exitCode=1;}
finally{await closeAll();fs.writeFileSync(path.join(resultsFolder,'result.json'),JSON.stringify(result,null,2)+'\n');console.log('RESULT '+JSON.stringify(result,null,1));}
