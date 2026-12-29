// The desktop builds play MP4: H.264 video and AAC audio (proprietary_codecs, Chrome
// ffmpeg branding; owner, December 9, 2026). Without them YouTube live streams fail
// with "An error occurred" while ordinary videos still play in VP9 and Opus, so a
// rebase or args change that drops them has to fail a check, not only the args pin.
// The desktop counterpart of chromium/tests/android/codecs.mjs. Fails closed.
//
//   node chromium/tests/native-media-formats.mjs <config.json> <out-dir>
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import {NativeFixture} from './lib/fixture.mjs';
import {installDriver} from './lib/test-driver.mjs';
import {assertRendering,assertNodeRuntime} from './lib/render-guard.mjs';

// Media support is a property of the renderer's media library, the same in every
// renderer, so the host page answers for web pages too.
const PROBE = `(async () => {
  const mse = type => MediaSource.isTypeSupported(type);
  const video = document.createElement('video');
  const decoder = async (Kind, config) => typeof Kind === 'undefined' ? 'unavailable' : (await Kind.isConfigSupported(config)).supported;
  return {
    mseH264: mse('video/mp4; codecs="avc1.4d401f"'),
    mseAac: mse('audio/mp4; codecs="mp4a.40.2"'),
    mp4H264Aac: video.canPlayType('video/mp4; codecs="avc1.42E01E, mp4a.40.2"'),
    decodeH264: await decoder(globalThis.VideoDecoder, {codec: 'avc1.4d401f'}),
    decodeAac: await decoder(globalThis.AudioDecoder, {codec: 'mp4a.40.2', sampleRate: 48000, numberOfChannels: 2}),
    mseVp9: mse('video/webm; codecs="vp9"'),
    mseOpus: mse('audio/webm; codecs="opus"'),
  };
})()`;

const [configFile,out]=process.argv.slice(2),config=JSON.parse(fs.readFileSync(configFile));
assertNodeRuntime();assert.equal(fs.existsSync(out),false);fs.mkdirSync(out,{recursive:true});
const f=new NativeFixture(),result={candidate:config.candidate,checks:[]};
const parent=fs.mkdtempSync(path.join(os.tmpdir(),'blanc-media-formats-'));
try{
  await f.launch(config,path.join(parent,'fixture'),{testHooks:true,diskAssets:false});
  await installDriver(f.host);await assertRendering(e=>f.host.eval(e));
  const formats=await f.host.eval(PROBE);result.formats=formats;
  assert.equal(formats.mseH264,true,'MediaSource takes H.264 video');
  assert.equal(formats.mseAac,true,'MediaSource takes AAC audio');
  assert.equal(formats.mp4H264Aac,'probably','an H.264 and AAC MP4 is playable');
  // A WebCodecs answer proves a decoder is there, not just the container parser.
  for(const key of ['decodeH264','decodeAac'])if(formats[key]!=='unavailable')assert.equal(formats[key],true,`${key} has a decoder`);
  assert.equal(formats.mseVp9,true,'VP9 still plays');assert.equal(formats.mseOpus,true,'Opus still plays');
  result.checks.push('H.264 and AAC play through MediaSource and <video>','VP9 and Opus still play');
  result.result='pass';
}catch(error){result.result=error.code==='BLANC_ENVIRONMENT_STOP'?'blocked-environment':'fail';result.error=String(error.stack);process.exitCode=1;}
finally{
  const exit=await f.close();if(exit?.code!==0){result.exit=exit;result.result='fail';process.exitCode=1;}
  if(f.directory&&fs.existsSync(path.join(f.directory,'browser.log')))fs.copyFileSync(path.join(f.directory,'browser.log'),path.join(out,'browser.log'));
  fs.rmSync(parent,{recursive:true,force:true});fs.writeFileSync(path.join(out,'result.json'),JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify(result));
}
