import fs from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {telemetryCollector,readReplacedJson} from './lib/telemetry-collector.mjs';

const missing=()=>{throw Object.assign(Error('ENOENT: no such file or directory'),{code:'ENOENT'});};
const saved=JSON.stringify({blanc:{telemetry:{usage_ping:true},first_run:{completed_at:7}}});
async function ping(t,options,body='{"version":"1.46.0"}'){
 const events=[],server=telemetryCollector(()=>'/profile',events,options);
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 t.after(()=>server.close());
 const reply=await fetch(`http://127.0.0.1:${server.address().port}/ping`,{method:'POST',body});
 await Promise.all(events.map(event=>event.settled));
 return {events,status:reply.status};
}

test('a ping that arrives while Windows replaces Local State waits for the new file',async t=>{
 let reads=0;
 const {events,status}=await ping(t,{platform:'win32',read:()=>++reads<3?missing():saved});
 assert.equal(status,204);
 assert.equal(reads,3);
 assert.equal(events.length,1);
 assert.deepEqual([events[0].consent,events[0].completed,events[0].body.version,events[0].error],[true,7,'1.46.0',undefined]);
});

test('a file that never comes back marks the event and leaves the run going',async t=>{
 const {events,status}=await ping(t,{platform:'win32',read:missing,timeout:60});
 assert.equal(status,204);
 assert.equal(events[0].consent,undefined);
 assert.match(events[0].error,/ENOENT/);
 // A body that isn't JSON must not stop the run either.
 assert.match((await ping(t,{read:()=>saved},'{')).events[0].error,/JSON/);
});

test('an event is listed before its saved choice has been read',async t=>{
 const events=[],server=telemetryCollector(()=>'/profile',events,{platform:'win32',read:missing,timeout:300});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 t.after(()=>server.close());
 const reply=fetch(`http://127.0.0.1:${server.address().port}/ping`,{method:'POST',body:'{}'});
 while(!events.length)await new Promise(resolve=>setTimeout(resolve,5));
 assert.equal(events[0].error,undefined);
 await reply;
});

test('only Windows waits, and only for a file being replaced',async()=>{
 let reads=0;
 await assert.rejects(readReplacedJson('f',{platform:'darwin',read:()=>{reads++;missing();}}),/ENOENT/);
 assert.equal(reads,1);
 await assert.rejects(readReplacedJson('f',{platform:'win32',read:()=>{reads++;return '{';}}),SyntaxError);
 assert.equal(reads,2);
});

test('the ping steps read Local State only through the collector',()=>{
 for(const file of ['./fork-steps/pages.mjs','./telemetry-consent-lifecycle.mjs']){
  const source=fs.readFileSync(new URL(file,import.meta.url),'utf8');
  assert.match(source,/telemetryCollector\(/);
  assert.doesNotMatch(source,/readFileSync\([^\n]*'Local State'/,file);
 }
});
