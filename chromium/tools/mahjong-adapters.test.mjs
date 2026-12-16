import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {mahjong} from '../tests/adapters/mahjong.mjs';

const shipping=fs.readFileSync(new URL('../../src/main/test-hook.js',import.meta.url),'utf8');
const url='chrome://blanc-prototype/pages/mahjong.html?deal=peaks-91005';
// Decision #7 (December 11, 2026): the fork's Island and its pages are their
// own source, and the 2.0 rebrand (96dae31b3) swapped readMahjongDom's font
// audit for an Allo one. Shipping still checks Instrument Sans and Inter, so
// the fork's body is shipping's with exactly that audit replaced; every other
// field, delay and mutation must still match shipping's hook.
const SHIPPING_FONT_AUDIT=/            instrument: \[[\s\S]*?\n(?=            \/\/ Tile faces are the shipped art)/g;
const FORK_FONT_AUDIT=`            alloLoaded: [...document.fonts].some(face => face.family === 'Allo' && face.status === 'loaded'),
            retiredText: [...document.querySelectorAll('body, body *')]
              .filter((element) => !element.closest('.mj-face')
                && /(^|,)\\s*"?(?:Inter|Instrument Sans|Caveat)"?\\s*(,|$)/.test(getComputedStyle(element).fontFamily))
              .slice(0, 20)
              .map((element) => element.id || element.className || element.tagName),
`;
const forkBody={
 readMahjongDom(body){
  const audits=body.match(SHIPPING_FONT_AUDIT)||[];
  assert.equal(audits.length,1,'shipping readMahjongDom keeps one font audit before tileFaces');
  assert.match(audits[0],/instrument:[\s\S]*interText:/,'shipping audit still checks Instrument Sans and Inter');
  return body.replace(SHIPPING_FONT_AUDIT,FORK_FONT_AUDIT);
 },
};
function fixture(result={}){
 const expressions=[],calls=[];
 const page={targetId:'mahjong-active',evalExpression:async expression=>{
  expressions.push(expression);
  if(expression==='location.origin')return 'chrome://blanc-prototype';
  if(expression==='navigator.clipboard.readText()')return 'actual clipboard text';
  return structuredClone(result);
 }};
 return {expressions,calls,world:{
  snapshot:async()=>({activeTabId:2,tabs:[{id:1,url},{id:2,url}]}),
  app:{refresh:async()=>{},windows:()=>[page]},
  native:async(method,args)=>{calls.push([method,args]);return method==='tabTargets'?{'2':'mahjong-active'}:true;},
  fixture:{browser:{send:async(method,args)=>{calls.push([method,args]);}}},
 }};
}
for(const name of ['readMahjongDom','readMahjongDealState','copyMahjongDealFromBoards','readMahjongCompletionGeometry','readMahjongRecordsGeometry','rapidUndoMahjongMatch','auditMahjongCorrectness']){
 const label=forkBody[name]?"shipping's renderer body with the fork's Allo audit":"shipping's exact renderer body";
 test(`${name} evaluates ${label} in the active duplicate-URL target`,async()=>{
  const f=fixture({url});
  const start=shipping.indexOf(`async ${name}()`);
  const raw=shipping.slice(start).match(/executeJavaScript\(`([\s\S]*?)`(?:, true)?\)/)[1];
  // The page runs the template's cooked text (shipping's \\s reaches the page
  // as \s), so compare that. These bodies escape only \\, \` and \$.
  assert.ok(!raw.replace(/\\[\\`$]/g,'').includes('\\'),`${name}: an escape this test does not cook`);
  const shipped=raw.replace(/\\([\\`$])/g,'$1');
  const body=forkBody[name]?forkBody[name](shipped):shipped;
  const result=await mahjong[name](f.world);
  assert.ok(f.expressions.includes(body));
  if(name==='readMahjongDom'){
   assert.equal(result.url,'blanc://mahjong/?deal=peaks-91005');
   // The fields fork-steps/typography.mjs reads, never shipping's.
   assert.ok(body.includes('alloLoaded:')&&body.includes('retiredText:'));
   assert.ok(!/\b(?:instrument|interText):/.test(body));
  }
 });
}
test('copy bridges actual clipboard contents and restores permission even on read failure',async()=>{
 const f=fixture({live:'Deal link copied.',boardsOpen:true});
 assert.deepEqual(await mahjong.copyMahjongDealFromBoards(f.world),{live:'Deal link copied.',boardsOpen:true});
 assert.ok(f.calls.some(([m,a])=>m==='setTestClipboard'&&a[0]==='actual clipboard text'));
 assert.equal(f.calls.at(-1)[1].setting,'prompt');
 const page=f.world.app.windows()[0],evaluate=page.evalExpression;
 page.evalExpression=async e=>{if(e==='navigator.clipboard.readText()')throw Error('read denied');return evaluate(e);};
 await assert.rejects(()=>mahjong.copyMahjongDealFromBoards(f.world),/read denied/);
 assert.equal(f.calls.at(-1)[1].setting,'prompt');
});
test('zoom setter retains shipping coercion and bounds',async()=>{
 for(const [input,expected] of [[undefined,1],[0,1],['1.25',1.25],[-2,0.5],[Infinity,3]]){
  const f=fixture();await mahjong.setActiveTabZoomFactor(f.world,input);
  assert.deepEqual(f.calls,[['setActiveTabZoomFactor',[expected]]]);
 }
});
