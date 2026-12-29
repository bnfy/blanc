import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
test('a call is given up only when its runner has stopped, not while a pass waits or works',()=>{
 const root=fileURLToPath(new URL('../',import.meta.url));
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'blanc-runner-wait-'));
 try {
  const source=path.join(dir,'wait.cc'),binary=path.join(dir,'wait');
  fs.writeFileSync(source,`
#include "blanc/browser/sync/runner_wait.h"
#include <cassert>
#include <limits>
using blanc::sync_merge::RunnerQueueWait;
int main() {
 const auto wait=[](int waiting,int running,double frees,double now,double remaining,double busy=0){
  return RunnerQueueWait(waiting,running,frees,now,remaining,{busy,waiting}).ms;};
 // Only Sync now waits beside the lane: the others change the account or its Spaces.
 assert(blanc::sync_merge::WaitsOutsideLane("sync.syncNow"));
 for(const char* held:{"sync.startNew","sync.enable","sync.joinWithCode","sync.switchWithCode","sync.disable","desktop.spaces.apply","sync.status"})
  assert(!blanc::sync_merge::WaitsOutsideLane(held));
 // Waiting for the request window: until it frees, and five seconds more.
 assert(wait(7,0,61000,1000,90000)==65000);
 assert(wait(1,0,31000,1000,5000)==5000);
 assert(RunnerQueueWait(7,0,61000,1000,90000,{25000,7}).busy.ms==0);
 // A pass of Favorites: far more than one, small enough to write in one go.
 assert(blanc::sync_merge::kFavoritesPerPass>=50&&blanc::sync_merge::kFavoritesPerPass<=200);
 // A request on the wire, or a window that has just freed, is a pass at work
 // (2026-12-25: asked at such a moment, it was given up). Looked at again
 // shortly, for a minute in all: a request can also hang.
 for(double frees:{61000.0,1000.0,999.0}){
  assert(wait(7,1,frees,1000,90000)==5000);
  assert(wait(0,1,frees,1000,90000,55000)==5000);
  assert(RunnerQueueWait(7,1,frees,1000,90000,{10000,7}).busy.ms==15000);
  assert(wait(7,1,frees,1000,90000,60000)==0);
 }
 assert(wait(7,0,1000,1000,90000)==5000);
 assert(wait(7,0,999,1000,90000)==5000);
 assert(RunnerQueueWait(7,0,999,1000,90000,{}).busy.ms==5000);
 // One slow request late in a pass gets as long as one at its start.
 {
  blanc::sync_merge::RunnerBusy busy;double waited=0;
  while(waited<200000){const auto next=RunnerQueueWait(3,1,999,1000,900000,busy);if(next.ms<=0)break;busy=next.busy;waited+=next.ms;}
  assert(waited>=45000&&waited<=60000);
 }
 // A slow connection: a request out at every look, but fewer left each time.
 // Only the time since the last one finished counts; more to do is no progress.
 assert(RunnerQueueWait(6,1,999,1000,90000,{60000,7}).ms==5000);
 assert(RunnerQueueWait(6,1,999,1000,90000,{60000,7}).busy.ms==5000);
 assert(RunnerQueueWait(6,1,999,1000,90000,{60000,7}).busy.waiting==6);
 assert(RunnerQueueWait(8,1,999,1000,90000,{60000,7}).ms==0);
 assert(RunnerQueueWait(8,1,999,1000,90000,{10000,7}).busy.waiting==7);
 assert(wait(7,0,999,1000,90000,60000)==0);
 assert(wait(7,1,999,1000,2000)==2000);
 // Waiting for the window again after a busy spell starts afresh.
 assert(wait(7,0,61000,1000,90000,60000)==65000);
 // Nothing queued and nothing sent can be the gap between two requests of one
 // pass; twice in a row, the call is not waiting for the runner.
 {
  const auto gap=RunnerQueueWait(0,0,61000,1000,90000,{10000,3});
  assert(gap.ms==5000&&gap.busy.idle);
  assert(RunnerQueueWait(0,0,61000,1000,90000,gap.busy).ms==0);
  const auto on=RunnerQueueWait(2,1,999,1000,90000,gap.busy);
  assert(on.ms==5000&&!on.busy.idle);
  assert(RunnerQueueWait(0,0,61000,1000,90000,on.busy).ms==5000);
  assert(RunnerQueueWait(0,0,61000,1000,2000,{}).ms==2000);
 }
 // Never an answer that makes no sense, nor past the caller's limit.
 assert(wait(7,-1,61000,1000,90000)==0);
 assert(wait(-1,1,61000,1000,90000)==0);
 assert(wait(7,2,61000,1000,90000)==0);
 assert(wait(7,0,61001,1000,90000)==0);
 assert(wait(7,0,61000,1000,0)==0);
 assert(wait(7,0,61000,1000,-1)==0);
 assert(wait(7,1,61000,1000,-1)==0);
 assert(wait(7,0,std::numeric_limits<double>::infinity(),1000,90000)==0);
 assert(wait(7,0,std::numeric_limits<double>::quiet_NaN(),1000,90000)==0);
 assert(wait(7,0,61000,1000,std::numeric_limits<double>::infinity())==0);
 assert(wait(7,1,61000,1000,90000,std::numeric_limits<double>::quiet_NaN())==0);
 // The longest healthy pass: every fixed store, the list of Spaces twice, all
 // 25 Spaces and five read again, at the three requests a minute a busy
 // account leaves it.
 assert(blanc::sync_merge::kRunnerCallLimitMs>=(7+2+25+5)/3.0*60000);
 assert(blanc::sync_merge::kRunnerCallLimitMs<=30*60000);
}
`);
  const built=spawnSync('clang++',['-std=c++20','-Wall','-Wextra','-Werror','-Wunsafe-buffer-usage','-I',root,source,'-o',binary],{encoding:'utf8'});
  assert.equal(built.status,0,built.stderr);
  const run=spawnSync(binary,[],{encoding:'utf8'});assert.equal(run.status,0,run.stderr);
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});

// A serialized call that timed out holds the lane until its late reply. A call
// that never answers (beta.2: Settings said "Could not check sync" until the
// app was restarted) must not hold it for the life of the process.
test('a timed-out lane is released by an idle runner or the ceiling, never by a busy one',()=>{
 const root=fileURLToPath(new URL('../',import.meta.url));
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'blanc-lane-release-'));
 try {
  const source=path.join(dir,'lane.cc'),binary=path.join(dir,'lane');
  fs.writeFileSync(source,`
#include "blanc/browser/sync/runner_wait.h"
#include <cassert>
#include <limits>
using blanc::sync_merge::RunnerQueueIdle;
using blanc::sync_merge::ReleaseTimedOutLane;
int main() {
 assert(RunnerQueueIdle(0,0,false));
 assert(!RunnerQueueIdle(1,0,false));
 assert(!RunnerQueueIdle(0,1,false));
 assert(!RunnerQueueIdle(0,0,true));
 assert(!RunnerQueueIdle(-1,0,false));
 assert(!RunnerQueueIdle(0,-1,false));
 // One idle answer can be the gap between two requests of one pass.
 assert(!ReleaseTimedOutLane(0,20000));
 assert(!ReleaseTimedOutLane(1,20000));
 assert(ReleaseTimedOutLane(2,20000));
 assert(ReleaseTimedOutLane(3,20000));
 // A busy but answering runner keeps the lane until no call can still be running.
 assert(!ReleaseTimedOutLane(0,299999));
 assert(ReleaseTimedOutLane(0,300000));
 assert(!ReleaseTimedOutLane(2,-1));
 assert(!ReleaseTimedOutLane(2,std::numeric_limits<double>::quiet_NaN()));
 assert(!ReleaseTimedOutLane(0,std::numeric_limits<double>::infinity()));
}
`);
  const built=spawnSync('clang++',['-std=c++20','-Wall','-Wextra','-Werror','-Wunsafe-buffer-usage','-I',root,source,'-o',binary],{encoding:'utf8'});
  assert.equal(built.status,0,built.stderr);
  const run=spawnSync(binary,[],{encoding:'utf8'});assert.equal(run.status,0,run.stderr);
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});

// The runner saves its favorites store after it answers. A check that finds
// the file not written yet is retried, and the retry usually passes (Windows
// 941, December 10, 2026: Settings said "Could not check sync" while every
// favorite reached the other device). Only a lag that outlasts five retries
// is news to the person.
test('a lagging runner store is reported only after five checks in a row',()=>{
 const root=fileURLToPath(new URL('../',import.meta.url));
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'blanc-store-lag-'));
 try {
  const source=path.join(dir,'lag.cc'),binary=path.join(dir,'lag');
  fs.writeFileSync(source,`
#include "blanc/browser/sync/runner_wait.h"
#include <cassert>
using blanc::sync_merge::ShowRunnerStoreLag;
int main() {
 assert(!ShowRunnerStoreLag(0));
 assert(!ShowRunnerStoreLag(1));
 assert(!ShowRunnerStoreLag(4));
 assert(ShowRunnerStoreLag(5));
 assert(ShowRunnerStoreLag(9));
 assert(!ShowRunnerStoreLag(-1));
}
`);
  const built=spawnSync('clang++',['-std=c++20','-Wall','-Wextra','-Werror','-Wunsafe-buffer-usage','-I',root,source,'-o',binary],{encoding:'utf8'});
  assert.equal(built.status,0,built.stderr);
  const run=spawnSync(binary,[],{encoding:'utf8'});assert.equal(run.status,0,run.stderr);
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});

// Blanc Beta, December 2026: turning Sync off and on again within a minute showed "Could not
// check sync" though Sync came on. A new account's first pass needs the runner's request window,
// which the pass before had used, so sync.startNew waits up to a minute for it (measured with
// the runner alone: 60.0 s, its queue reporting 5 waiting and none running). Only the calls
// named here may outlast the 30-second limit, and only while the queue reports such a wait.
test('Turn on Sync and Turn off may wait for the runner\'s request window, like a sync pass',()=>{
 const root=fileURLToPath(new URL('../',import.meta.url));
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'blanc-runner-wait-'));
 try {
  const source=path.join(dir,'wait.cc'),binary=path.join(dir,'wait');
  fs.writeFileSync(source,`
#include "blanc/browser/sync/runner_wait.h"
#include <cassert>
using blanc::sync_merge::MayWaitForRunnerWindow;
int main() {
 for (const char* method : {"sync.startNew", "sync.disable", "sync.syncNow", "sync.enable",
      "sync.joinWithCode", "sync.switchWithCode", "desktop.spaces.preview", "desktop.spaces.apply"})
  assert(MayWaitForRunnerWindow(method));
 for (const char* method : {"sync.status", "sync.setSyncTabs", "sync.beginPairing",
      "settings.setSettings", "bookmarks.exportForSync", "runner.flush", "", "sync.startNewer"})
  assert(!MayWaitForRunnerWindow(method));
}
`);
  const built=spawnSync('clang++',['-std=c++20','-Wall','-Wextra','-Werror','-Wunsafe-buffer-usage','-I',root,source,'-o',binary],{encoding:'utf8'});
  assert.equal(built.status,0,built.stderr);
  const run=spawnSync(binary,[],{encoding:'utf8'});assert.equal(run.status,0,run.stderr);
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
 const cc=fs.readFileSync(path.join(root,'blanc/browser/sync/desktop_sync_service.cc'),'utf8');
 const run=cc.slice(cc.indexOf('void DesktopSyncService::Run('),cc.indexOf('void DesktopSyncService::ExpireRun('));
 assert.match(run,/const bool may_wait_for_budget = sync_merge::MayWaitForRunnerWindow\(method\);/);
 assert.doesNotMatch(run,/method == "/);
});

// The runner answers runner.flush before its host has written the store, so the service's
// look at the file is often a moment early. It then gave the whole pass up for 30 seconds.
// Favorites go up one per pass, so a first upload stalled half a minute each time that
// happened. The service now looks again a few times first.
test('a store that is not on disk yet is looked at again shortly, before the pass is given up',()=>{
 const root=fileURLToPath(new URL('../',import.meta.url));
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'blanc-runner-wait-'));
 try {
  const source=path.join(dir,'wait.cc'),binary=path.join(dir,'wait');
  fs.writeFileSync(source,`
#include "blanc/browser/sync/runner_wait.h"
#include <cassert>
using blanc::sync_merge::StoreLagRecheckMs;
int main() {
 int total = 0, looks = 0;
 for (int attempt = 0; StoreLagRecheckMs(attempt) > 0; ++attempt) { total += StoreLagRecheckMs(attempt); ++looks; assert(looks < 20); }
 assert(StoreLagRecheckMs(0) == 100);
 assert(looks == 4);
 assert(total <= 2000);
 assert(StoreLagRecheckMs(-1) == 0);
 assert(StoreLagRecheckMs(4) == 0 && StoreLagRecheckMs(1000) == 0);
}
`);
  const built=spawnSync('clang++',['-std=c++20','-Wall','-Wextra','-Werror','-Wunsafe-buffer-usage','-I',root,source,'-o',binary],{encoding:'utf8'});
  assert.equal(built.status,0,built.stderr);
  const run=spawnSync(binary,[],{encoding:'utf8'});assert.equal(run.status,0,run.stderr);
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
 const cc=fs.readFileSync(path.join(root,'blanc/browser/sync/desktop_sync_service.cc'),'utf8');
 const verify=cc.slice(cc.indexOf('void DesktopSyncService::VerifyRunnerFile('),cc.indexOf('void DesktopSyncService::Finish('));
 // Looked at again with the same expectation, and still given up (and counted) after the last look.
 assert.match(verify,/if \(const int wait = sync_merge::StoreLagRecheckMs\(attempt\)\) \{[\s\S]*&DesktopSyncService::VerifyRunnerFile,[\s\S]*attempt \+ 1\),\s*base::Milliseconds\(wait\)\);\s*return;\s*\}/);
 assert.ok(verify.indexOf('StoreLagRecheckMs(attempt)')<verify.indexOf('ShowRunnerStoreLag('));
 assert.match(verify,/if \(epoch != self->account_epoch_\) \{ self->Finish\(true\); return; \}/);
});
