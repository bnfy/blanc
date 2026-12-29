// What a Windows check reads from the machine it runs on.
import fs from 'node:fs';
import path from 'node:path';
import {spawnSync} from 'node:child_process';

export const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

// `reg.exe query` text -> {name: value} of the key itself, not its subkeys.
export function parseRegValues(text) {
  const values = {};
  for (const line of text.split(/\r?\n/)) {
    const m = /^\s{4}(.*?)\s{4}REG_\w+(?:\s{4}(.*))?$/.exec(line);
    if (m) values[m[1]] = m[2] ?? '';
  }
  return values;
}

// A registry key's values, or null when the key is not there.
export function regValues(key) {
  const query = spawnSync('reg.exe', ['query', key], {encoding: 'utf8'});
  return query.status === 0 ? parseRegValues(query.stdout) : null;
}

// The installed updater.exe under an updater's folder, or null.
export function updaterProgram(folder) {
  if (!fs.existsSync(folder)) return null;
  return fs.readdirSync(folder).filter(name => /^\d+(\.\d+)+$/.test(name))
    .map(version => path.join(folder, version, 'updater.exe')).find(file => fs.existsSync(file)) ?? null;
}

export const isRunning = image =>
  spawnSync('tasklist.exe', ['/FI', `IMAGENAME eq ${image}`, '/NH'], {encoding: 'utf8'}).stdout.toLowerCase().includes(image.toLowerCase());

export function powershell(script) {
  const run = spawnSync('pwsh', ['-NoProfile', '-Command', `$ErrorActionPreference = 'Stop'; $PSStyle.OutputRendering = 'PlainText'; ${script}`], {encoding: 'utf8', timeout: 120000});
  if (run.status !== 0) throw Error(`PowerShell failed: ${(run.stderr || run.stdout || '').trim().slice(0, 1500)}`);
  return run.stdout.trim();
}

const reaches = async address => {
  try { await fetch(address, {method: 'HEAD', signal: AbortSignal.timeout(8000)}); return true; } catch { return false; }
};

// Runs |work| with no program able to reach the network, except the hosted
// runner's own, which must go on reporting to GitHub. It proves the block both
// ways, because a check of an offline installer means nothing without one.
export async function withoutNetwork(address, work) {
  if (!await reaches(address)) throw Error(`${address} was not reachable to begin with`);
  const allowed = powershell(`
    Get-Process | Where-Object { $_.Name -match '^(Runner\\.|hosted-compute|provjobd|WaAppAgent|WindowsAzure)' -and $_.Path } |
      Select-Object -ExpandProperty Path -Unique |
      ForEach-Object {
        try { New-NetFirewallRule -Group blanc-offline -DisplayName 'blanc-offline runner' -Direction Outbound -Action Allow -Program $_ | Out-Null; "allowed $_" }
        catch { "not allowed $($_.Exception.Message) $($_.TargetObject)" }
      }
    Set-NetFirewallProfile -All -Enabled True -DefaultOutboundAction Block`);
  console.log(`Network off, except for the runner:\n${allowed}`);
  try {
    if (await reaches(address)) throw Error('The network block did not hold');
    return await work();
  } finally {
    powershell(`
      Set-NetFirewallProfile -All -DefaultOutboundAction Allow
      Get-NetFirewallRule -Group blanc-offline -ErrorAction SilentlyContinue | Remove-NetFirewallRule`);
    for (let i = 0; i < 20 && !await reaches(address); i++) await pause(1000);
  }
}
