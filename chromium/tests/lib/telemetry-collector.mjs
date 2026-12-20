// The loopback server that stands in for Blanc's usage collector. Each event
// also records the choice saved on disk when it arrived, which proves consent
// was written before anything was sent.
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
// Chromium saves Local State by replacing it, and on Windows the file can be
// missing, or refuse to open, for a moment while that happens (the run of
// 2026-12-20 stopped on it). Elsewhere a replace is atomic, so there an error
// stands at once.
export async function readReplacedJson(file,{platform=process.platform,read=fs.readFileSync,timeout=5000}={}){
 const end=Date.now()+timeout;
 for(;;){
  try{return JSON.parse(read(file));}
  catch(error){
   if(platform!=='win32'||!['ENOENT','EBUSY','EPERM','EACCES'].includes(error.code)||Date.now()>=end)throw error;
   await pause(25);
  }
 }
}
// An event is listed as soon as it arrives, so a step that expects none can't
// miss one; its |settled| resolves once the saved choice has been read. An
// error stays on the event and fails the case that asserts it: thrown here, it
// would stop the whole run.
export function telemetryCollector(profile,events,options){
 return http.createServer((request,response)=>{
  let body='';
  request.on('data',chunk=>{body+=chunk;});
  request.on('end',()=>{
   const event={path:request.url};
   event.settled=(async()=>{
    try{
     event.body=JSON.parse(body||'{}');
     const disk=await readReplacedJson(path.join(profile(),'Local State'),options);
     event.consent=disk.blanc?.telemetry?.usage_ping;event.completed=disk.blanc?.first_run?.completed_at;
    }catch(error){event.error=error.message;}
    response.writeHead(204);response.end();
   })();
   events.push(event);
  });
 });
}
