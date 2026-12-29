import test from 'node:test';
import assert from 'node:assert/strict';
import {freezeReport,freezeHelpers} from './lib/windows-freeze.mjs';

test('reads what the watcher froze, refused and resumed',()=>{
 assert.deepEqual(freezeReport(''),{watching:false,resumed:false,frozen:[],refused:[]});
 assert.deepEqual(freezeReport('watching\r\nfroze 412\r\nrefused 77\r\nfroze 9120\r\n'),{watching:true,resumed:false,frozen:[412,9120],refused:[77]});
 assert.equal(freezeReport('watching\nresumed\n').resumed,true);
 assert.deepEqual(freezeReport('froze 41').frozen,[41]);
 assert.deepEqual(freezeReport('froze x\nunfroze 3').frozen,[]);
});
test('refuses to run anywhere but Windows',{skip:process.platform==='win32'},async()=>{
 await assert.rejects(freezeHelpers({executable:'/x',marker:'y'}),/for Windows/);
});
