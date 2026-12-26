'use strict';
// Favorites that didn't change aren't uploaded. The change check downloads a
// store whose version moved, so an upload that says nothing new made every
// other open device download, and upload, in turn, for as long as two were on.
const test=require('node:test'),assert=require('node:assert/strict');
const {createSyncFixture}=require('../desktop/support/sync-fixture');
const {syncDevice,virtualClock}=require('./support/sync-device');
const {favoritesUpToDate}=require('../../src/main/bookmark-data');
const key=Buffer.alloc(32,9),account='a'.repeat(64);
const tick=()=>new Promise(r=>setTimeout(r,5));
// The least a stored icon may be: a square PNG header of a size Blanc keeps.
const png=last=>{const b=Buffer.alloc(33);b.write('\x89PNG\r\n\x1a\n',0,'latin1');b.writeUInt32BE(13,8);b.write('IHDR',12);b.writeUInt32BE(32,16);b.writeUInt32BE(32,20);b[32]=last;return 'data:image/png;base64,'+b.toString('base64');};
const icon=png(1);
const item=(url,at,extra={})=>({id:'id-'+url,url,title:url,favicon:null,addedAt:at,updatedAt:at,folder:null,...extra});

async function environment(t) {
  let wall=1800000000000;t.mock.method(Date,'now',()=>wall);
  const fixture=await createSyncFixture(),devices=[];
  const device=(name,files={})=>{
    const clock=virtualClock(wall),d=syncDevice({clock,key,files,endpoint:fixture.url,record:{deviceId:name},fetch:(url,init)=>fetch(url,init)});
    d.clock=clock;d.books=()=>JSON.parse(JSON.stringify(d.bookmarks.exportForSync()));devices.push(d);return d;
  };
  async function drive(promise) {
    let done=false,value,failure;promise.then(x=>{done=true;value=x;},e=>{done=true;failure=e;});
    for(let n=0;n<2000&&!done;n++) {
      await tick();
      const delay=Math.min(...devices.map(d=>d.clock.nextDelay()));
      if(Number.isFinite(delay)){wall+=delay;for(const d of devices)await d.clock.advance(delay);}
    }
    assert.equal(done,true,'sync must settle through the request queue');if(failure)throw failure;return value;
  }
  const later=async ms=>{wall+=ms;for(const d of devices)await d.clock.advance(ms);};
  const pass=async d=>{await later(60000);await drive(d.sync.syncNow(['bookmarks']));};
  const uploads=async run=>{
    const from=fixture.requests.length;await run();
    return fixture.requests.slice(from).filter(r=>r.method==='PUT'&&r.store==='bookmarks').length;
  };
  t.after(async()=>{for(const d of devices){await d.sync.disable({wipeRemote:false}).catch(()=>{});await d.dispose();}await fixture.close();});
  return {device,drive,later,pass,uploads};
}

test('two devices with nothing new to say stop uploading Favorites',async t=>{
  const e=await environment(t),a=e.device('A'),b=e.device('B');
  a.bookmarks.saveFavorite('https://one.example/','One');
  await e.pass(a);await e.pass(b);await e.pass(a);
  assert.equal(b.books().items.length,1);
  assert.equal(await e.uploads(async()=>{for(let n=0;n<3;n++){await e.pass(a);await e.pass(b);}}),0);
});

test('the change check downloads nothing more once both devices agree',async t=>{
  const e=await environment(t),a=e.device('A'),b=e.device('B');
  a.bookmarks.saveFavorite('https://one.example/','One');
  await e.drive(a.sync.syncNow());await e.later(60000);await e.drive(b.sync.syncNow());
  a.sync.setForeground(true);b.sync.setForeground(true);
  for(let n=0;n<8;n++){await e.later(15000);await e.drive(a.sync.tick());await e.drive(b.sync.tick());}
  assert.equal(await e.uploads(async()=>{for(let n=0;n<8;n++){await e.later(15000);await e.drive(a.sync.tick());await e.drive(b.sync.tick());}}),0);
});

test('an edit, a delete and a new icon each go up once, from the device that made them',async t=>{
  const e=await environment(t),a=e.device('A'),b=e.device('B');
  a.bookmarks.saveFavorite('https://one.example/','One');
  a.bookmarks.saveFavorite('https://two.example/','Two');
  await e.pass(a);await e.pass(b);await e.pass(a);
  const round=async()=>{await e.pass(a);await e.pass(b);await e.pass(a);await e.pass(b);};
  await e.later(1000);b.bookmarks.saveFavorite('https://three.example/','Three');
  assert.equal(await e.uploads(round),1,'a new favorite');
  assert.deepEqual(a.books().items.map(x=>x.url).sort(),b.books().items.map(x=>x.url).sort());assert.equal(a.books().items.length,3);
  await e.later(1000);a.bookmarks.removeBookmark(a.books().items.find(x=>x.url==='https://two.example/').id);
  assert.equal(await e.uploads(round),1,'a delete');
  assert.equal(b.books().items.some(x=>x.url==='https://two.example/'),false);
  a.bookmarks.updateFavicon('https://one.example/',icon);
  assert.equal(await e.uploads(round),1,'an icon the account lacked');
  // B keeps its own copy (an icon has no clock), and the two still settle.
  assert.equal(await e.uploads(round),0);
});

test('a favorite deleted over 90 days before the next sync stays deleted',async t=>{
  const e=await environment(t),a=e.device('A');
  a.bookmarks.saveFavorite('https://one.example/','One');a.bookmarks.saveFavorite('https://two.example/','Two');
  await e.pass(a);await e.later(1000);
  a.bookmarks.removeBookmark(a.books().items.find(x=>x.url==='https://two.example/').id);
  await e.later(91*24*60*60*1000);
  // The merge drops the expired delete along with the favorite, so the account must lose it now.
  assert.equal(await e.uploads(async()=>{await e.pass(a);await e.pass(a);await e.pass(a);}),1);
  assert.deepEqual(a.books().items.map(x=>x.url),['https://one.example/']);
});

test('only what another device would take is worth an upload',()=>{
  const one=item('https://one.example/',100),two=item('https://two.example/',200),gone={url:'https://gone.example/',deletedAt:150};
  const same=(local,remote)=>favoritesUpToDate({items:[],tombstones:[],...local},{items:[],tombstones:[],...remote});
  assert.equal(same({},{}),true);
  assert.equal(same({items:[one,two],tombstones:[gone]},{items:[two,one],tombstones:[gone]}),true,'order says nothing');
  assert.equal(same({items:[one,two]},{items:[one]}),false,'a favorite the account lacks');
  assert.equal(same({items:[{...one,title:'New',updatedAt:101}]},{items:[one]}),false,'a newer edit');
  assert.equal(same({tombstones:[gone]},{}),false,'a delete the account lacks');
  assert.equal(same({items:[one]},{items:[one,two]}),false,'a favorite the merge removed');
  assert.equal(same({tombstones:[gone]},{tombstones:[{...gone,deletedAt:149}]}),false,'a newer delete');
  assert.equal(same({items:[{...one,favicon:icon}]},{items:[one]}),false,'an icon the account lacks');
  // What a merge never takes from equal clocks would go back and forth forever.
  assert.equal(same({items:[one]},{items:[{...one,favicon:icon}]}),true);
  assert.equal(same({items:[{...one,favicon:icon}]},{items:[{...one,favicon:png(2)}]}),true);
  assert.equal(same({items:[{...one,id:'other'}]},{items:[one]}),true);
  // Deletes past their 90 days, dropped here, aren't worth an upload to drop.
  assert.equal(same({items:[one]},{items:[one],tombstones:[gone]}),true);
  // Saved before favorites had clocks: the date added stands in for one.
  const old={id:'x',url:one.url,title:'One',addedAt:100};
  assert.equal(same({items:[one]},{items:[old]}),true);
  // A blob that isn't one is written over.
  for(const broken of [null,{},{items:'x',tombstones:[]},{items:[one]},{items:[null],tombstones:[]}])
    assert.equal(favoritesUpToDate({items:[one],tombstones:[]},broken),false);
});
