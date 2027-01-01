// Freezes a browser's helper processes on Windows as they appear, for checks
// that need a helper which exists but can't run (SIGSTOP elsewhere). One
// PowerShell process stays open and watches, because starting one for each
// look takes about a second, long enough for the helper to finish starting.
// It touches only processes of |executable| whose command line holds |marker|,
// and resumes everything when told to stop, or by itself after five minutes.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawn} from 'node:child_process';
import {waitFor} from './cdp.mjs';

const WATCH=`
$ErrorActionPreference = 'Stop'
Add-Type @"
using System; using System.Runtime.InteropServices;
public static class BlancFreeze {
  [DllImport("kernel32.dll", SetLastError=true)] public static extern IntPtr OpenProcess(uint access, bool inherit, uint pid);
  [DllImport("kernel32.dll")] public static extern bool CloseHandle(IntPtr handle);
  [DllImport("ntdll.dll")] public static extern int NtSuspendProcess(IntPtr handle);
  [DllImport("ntdll.dll")] public static extern int NtResumeProcess(IntPtr handle);
}
"@
# Only an administrator has this; a person's own browser doesn't need it.
try { [System.Diagnostics.Process]::EnterDebugMode() } catch { }
$held = @{}; $refused = @{}
$until = (Get-Date).AddMinutes(5)
try {
  [Console]::Out.WriteLine('watching')
  while (-not (Test-Path -LiteralPath $env:BLANC_FREEZE_STOP) -and (Get-Date) -lt $until) {
    foreach ($p in Get-CimInstance Win32_Process -Filter "Name='$([IO.Path]::GetFileName($env:BLANC_FREEZE_EXE))'") {
      if ($held.ContainsKey($p.ProcessId) -or $refused.ContainsKey($p.ProcessId)) { continue }
      if ($p.ExecutablePath -ne $env:BLANC_FREEZE_EXE -or -not "$($p.CommandLine)".Contains($env:BLANC_FREEZE_MARKER)) { continue }
      # PROCESS_SUSPEND_RESUME
      $handle = [BlancFreeze]::OpenProcess(0x0800, $false, $p.ProcessId)
      if ($handle -ne [IntPtr]::Zero -and [BlancFreeze]::NtSuspendProcess($handle) -eq 0) {
        $held[$p.ProcessId] = $handle; [Console]::Out.WriteLine("froze $($p.ProcessId)")
      } else { $refused[$p.ProcessId] = $true; [Console]::Out.WriteLine("refused $($p.ProcessId)") }
    }
    Start-Sleep -Milliseconds 20
  }
} finally {
  foreach ($handle in $held.Values) { [void][BlancFreeze]::NtResumeProcess($handle); [void][BlancFreeze]::CloseHandle($handle) }
  [Console]::Out.WriteLine('resumed')
}`;
// What the watcher has said so far.
export function freezeReport(text){
 const lines=text.split(/\r?\n/).map(l=>l.trim());
 const pids=word=>lines.map(l=>new RegExp(`^${word} (\\d+)$`).exec(l)).filter(Boolean).map(m=>Number(m[1]));
 return {watching:lines.includes('watching'),resumed:lines.includes('resumed'),frozen:pids('froze'),refused:pids('refused')};
}
// Resolves once it is watching. |report| reads what it froze; |stop| resumes it all.
export async function freezeHelpers({executable,marker}){
 if(process.platform!=='win32')throw Error('Freezing through PowerShell is for Windows');
 const folder=fs.mkdtempSync(path.join(os.tmpdir(),'blanc-freeze-')),flag=path.join(folder,'stop');
 let out='',err='',exited=false;
 const child=spawn('powershell.exe',['-NoProfile','-NonInteractive','-Command',WATCH],
  {env:{...process.env,BLANC_FREEZE_STOP:flag,BLANC_FREEZE_EXE:path.resolve(executable),BLANC_FREEZE_MARKER:marker},stdio:['ignore','pipe','pipe']});
 child.stdout.on('data',d=>{out+=d;});child.stderr.on('data',d=>{err+=d;});
 child.on('error',e=>{err+=e.message;exited=true;});child.on('close',()=>{exited=true;});
 const report=()=>freezeReport(out);
 const stop=async()=>{
  if(!fs.existsSync(folder))return;
  fs.writeFileSync(flag,'');await waitFor(()=>exited,Boolean,'the freezer to stop',20000);
  fs.rmSync(folder,{recursive:true,force:true});
  if(!report().resumed)throw Error('The freezer ended without resuming: '+err.trim().split('\n')[0]);
 };
 await waitFor(()=>{if(exited)throw Error('The freezer did not start: '+err.trim().split('\n')[0]);return report().watching;},Boolean,'the freezer to watch',60000);
 return {report,stop};
}
