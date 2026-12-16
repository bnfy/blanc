// N7 on every platform (readiness plan G2, the platform row tracker): a site
// can register a passkey and sign in with it, in an ordinary tab and in a
// private tab, through Chromium's own WebAuthn (V19). A DevTools virtual
// authenticator stands in for the platform's, so no Touch ID, Windows Hello
// or security-key prompt opens and no credential reaches the device's store.
// What this leaves to a person: the real prompt (Touch ID on the Mac,
// Windows Hello on Windows), a passkey kept by the platform, and real sites.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import {NativeFixture} from './lib/fixture.mjs';
import {installDriver} from './lib/test-driver.mjs';
import {assertRendering,assertNodeRuntime} from './lib/render-guard.mjs';
import {createWorld} from './world.mjs';
import {tabPage} from './adapters/core.mjs';
const [configFile,out]=process.argv.slice(2),config=JSON.parse(fs.readFileSync(configFile));
assertNodeRuntime();assert.equal(fs.existsSync(out),false,'expected a new output folder');fs.mkdirSync(out,{recursive:true});
const f=new NativeFixture(),w=createWorld(f),result={candidate:config.candidate,platform:process.platform,checks:[]};
const parent=fs.mkdtempSync(path.join(os.tmpdir(),'blanc-passkeys-'));
const visible=()=>assertRendering(e=>f.host.eval(e));
// WebAuthn needs a secure context whose host is a domain: localhost, not 127.0.0.1.
const site=()=>f.base.replace('127.0.0.1','localhost');
const register=`(async()=>{const c=await navigator.credentials.create({publicKey:{rp:{id:'localhost',name:'Blanc passkey check'},
 user:{id:new TextEncoder().encode('blanc-check'),name:'check@example.test',displayName:'Check'},challenge:crypto.getRandomValues(new Uint8Array(32)),
 pubKeyCredParams:[{type:'public-key',alg:-7},{type:'public-key',alg:-257}],authenticatorSelection:{residentKey:'required',userVerification:'required'},timeout:15000}});
 return {id:c.id,type:c.type,attachment:c.authenticatorAttachment};})()`;
const signIn=`(async()=>{const a=await navigator.credentials.get({publicKey:{rpId:'localhost',challenge:crypto.getRandomValues(new Uint8Array(32)),userVerification:'required',timeout:15000}});
 return {id:a.id,type:a.type,userHandle:a.response.userHandle?new TextDecoder().decode(a.response.userHandle):null};})()`;
// One passkey round on a tab: a virtual platform authenticator, register, sign in.
async function round(id,label){
 const page=await tabPage(w,id);await page.evalExpression('1');
 await page.cdp.send('WebAuthn.enable',{enableUI:false});
 const {authenticatorId}=await page.cdp.send('WebAuthn.addVirtualAuthenticator',{options:{protocol:'ctap2',transport:'internal',
  hasResidentKey:true,hasUserVerification:true,isUserVerified:true,automaticPresenceSimulation:true}});
 const run=async expression=>{const r=await page.cdp.send('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true,userGesture:true},20000);
  if(r.exceptionDetails)throw Error(`${label}: ${r.exceptionDetails.exception?.description??r.exceptionDetails.text}`);return r.result.value;};
 const made=await run(register);
 assert.equal(made.type,'public-key',`${label}: expected a public-key credential`);
 assert.equal(made.attachment,'platform',`${label}: expected the platform authenticator`);
 const {credentials}=await page.cdp.send('WebAuthn.getCredentials',{authenticatorId});
 assert.equal(credentials.length,1,`${label}: expected one passkey kept`);
 assert.equal(credentials[0].isResidentCredential,true,`${label}: expected a discoverable passkey`);
 const used=await run(signIn);
 assert.equal(used.id,made.id,`${label}: expected the sign-in to use the registered passkey`);
 assert.equal(used.userHandle,'blanc-check',`${label}: expected the passkey's user`);
 return made.id;
}
try{
 await f.launch(config,path.join(parent,'fixture'),{testHooks:true,diskAssets:false});await installDriver(f.host);await visible();await w.reset();
 f.server.removeAllListeners('request');f.server.on('request',(q,r)=>{r.writeHead(200,{'content-type':'text/html'});r.end(`<title>Passkey site</title><p>${q.url}</p>`);});
 const ordinary=await w.call('openTab',site()+'/ordinary');
 await round(ordinary,'an ordinary tab');
 result.checks.push('in an ordinary tab a site registers a discoverable passkey on the platform authenticator and signs in with it');
 const priv=await w.call('openTab',site()+'/private',{private:true});
 await round(priv,'a private tab');
 result.checks.push('in a private tab a site registers a passkey and signs in with it the same way');
 await visible();result.result='pass';
}catch(error){result.result=error.code==='BLANC_ENVIRONMENT_STOP'?'blocked-environment':'fail';result.error=String(error.stack);process.exitCode=1;}
finally{
 const exit=await f.close();if(exit?.code!==0){result.exit=exit;result.result='fail';process.exitCode=1;}
 if(f.directory&&fs.existsSync(path.join(f.directory,'browser.log')))fs.copyFileSync(path.join(f.directory,'browser.log'),path.join(out,'browser.log'));
 fs.rmSync(parent,{recursive:true,force:true});fs.writeFileSync(path.join(out,'result.json'),JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify(result));
}
