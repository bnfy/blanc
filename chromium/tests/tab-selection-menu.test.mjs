import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const source=fs.readFileSync(new URL('../blanc/island/adapter.js',import.meta.url),'utf8');
function fixture({selected=['a','b','c'],target='a',pill=false,split=false,rules={},groups=[]}={}) {
 class Element {
  constructor(tag){this.tag=tag;this.children=[];this.dataset={};this.style={};this.attrs={};this.listeners={};this.offsetWidth=200;this.offsetHeight=300;}
  contains(el){return this.children.includes(el);}
  getBoundingClientRect(){return {top:0,left:0};}
  getAttribute(key){return this.attrs[key];}
  prepend(...children){this.children.unshift(...children);}
  setAttribute(key,value){this.attrs[key]=value;}
  addEventListener(name,fn){this.listeners[name]=fn;}
  append(...children){this.children.push(...children);}
  replaceChildren(...children){this.children=children;}
  remove(){this.removed=true;}
  focus(){}
  querySelectorAll(){return this.children.filter(el=>el.tag==='button'&&!el.disabled);}
  querySelector(){return this.querySelectorAll()[0];}
 }
 const listeners={},body=new Element('body'),calls=[];
 const state={tabs:['a','b','c'].map(id=>({id,title:id,url:'https://example.test/'+id})),groups,splits:split?[{id:'s',tabIds:['a','b']}]:[],activeTabId:'c',selectedTabIds:selected};
 const hostContext=vm.createContext({snapshot:state,selectionRevision:0,refresh:async()=>{},selectionTabs:()=>state.tabs,emit:()=>{}});
 for(const file of ['selection-tab-sections.js','tab-selection.js'])
  vm.runInContext(fs.readFileSync(new URL('../blanc/island/'+file,import.meta.url),'utf8'),hostContext);
 if(split) state.tabs.slice(0,2).forEach(tab=>tab.splitId='s');
 hostContext.tabSelection=hostContext.BlancTabSelection.selectionState(selected,null,state.tabs);
 const hostSource=fs.readFileSync(new URL('../blanc/island/host.js',import.meta.url),'utf8');
 const start=hostSource.indexOf('    prepareTabMenu:');
 const prepare=vm.runInContext('({'+hostSource.slice(start,hostSource.indexOf('    selectTab:',start))+'}).prepareTabMenu',hostContext);
 vm.runInContext(hostSource.slice(hostSource.indexOf('  function clearSelection('),hostSource.indexOf('  function retainSelection(')),hostContext);
 const endTabMenu=vm.runInContext('({'+hostSource.slice(hostSource.indexOf('    endTabMenu:'),start)+'}).endTabMenu',hostContext);
 const api={startPinMenuState:async()=>null,getAllTabs:async()=>state,onOverlayHide:()=>{},
  selectedTabsMenuState:async()=>({canPlace:true,canMove:true,canMutate:true,canGroup:true,canQuiet:false,canReload:true,canCopy:true,...rules}),
  listWorkspaces:async()=>({items:[{id:'one',name:'One',active:true},{id:'reading',name:'Reading'}]}),
  prepareTabMenu:async id=>{calls.push(['prepare',id]);await prepare(id);},endTabMenu:()=>endTabMenu(),
  openIsland:async()=>calls.push(['openIsland']),
  runSelectedTabsAction:async(...args)=>calls.push(args)};
 const document={body,activeElement:null,
  getElementById:()=>({content:{querySelector:()=>({cloneNode:()=>new Element('svg')})}}),createElement:tag=>new Element(tag),addEventListener:(name,fn)=>{listeners[name]=fn;}};
 const dispatched=[];let overlay, forwarded;
 const parent={document:{getElementById:()=>({getBoundingClientRect:()=>({left:10,top:8}),contentDocument:{querySelectorAll:()=>[{dataset:{tabId:'c'},dispatchEvent:event=>{dispatched.push(event);forwarded=overlay.open(event);}}]},contentWindow:{MouseEvent:class{constructor(type,options){Object.assign(this,options);}}}})},BlancPrototypeHost:{apiForDocument:()=>api,notice:message=>{throw Error(message);}}};
 const window={frameElement:new Element('iframe'),addEventListener:()=>{},blancI18n:{t:(key,values)=>key==='tabsMenu.header'?`${values.count} tabs`:key}};
 vm.runInNewContext(source,{window,parent,document,location:{origin:'chrome://blanc-prototype',pathname:pill?'/index.html':'/overlay.html'},innerWidth:1000,innerHeight:800,Promise,setTimeout:fn=>fn()});
 const row={dataset:{tabId:target},closest:selector=>selector.includes('.tab-row')?row:null};
 const event={preventDefault(){},clientX:20,clientY:30,target:{closest:selector=>selector==='[data-tab-id]'?(pill?null:row):selector==='#islandPill'&&pill?{}:null}};
 if(pill) overlay=fixture({selected,target:'c'});
 return {open:async extra=>{await listeners.contextmenu({...event,...extra,target:event.target});if(forwarded) await forwarded;},escape:()=>listeners.keydown({key:'Escape',preventDefault(){},stopImmediatePropagation(){}}),
  selection:()=>({ids:[...hostContext.tabSelection.selectedTabIds],menu:!!hostContext.tabSelection.contextMenu}),body:pill?overlay.body:body,calls,dispatched};
}
test('right-clicking a selected row builds only the several-tab menu',async()=>{
 const f=fixture();await f.open();const menu=f.body.children.at(-1);
 assert.equal(menu.attrs['aria-label'],'3 tabs');
 assert.equal(menu.children[0].textContent,'3 tabs');
 assert.ok(menu.children.some(b=>b.dataset.action==='batch-pin'));
 assert.equal(menu.children.find(b=>b.dataset.action==='batch-quiet').disabled,true);
 assert.equal(menu.children.find(b=>b.dataset.action==='batch-close').disabled,false);
 assert.ok(!menu.children.some(b=>/Duplicate|Rename/.test(b.textContent)));
 menu.children.find(b=>b.dataset.action==='batch-pin').listeners.click();
 await Promise.resolve();assert.deepEqual(JSON.parse(JSON.stringify(f.calls)),[['batch-pin',{selectedTabIds:['a','b','c']}]]);
});
test('the Space submenu disables the current Space and sends its target id',async()=>{
 const f=fixture();await f.open();const menu=f.body.children.at(-1);
 menu.children.find(b=>b.dataset.action==='batch-space').listeners.click();
 assert.equal(menu.children.find(b=>b.textContent==='One').disabled,true);
 menu.children.find(b=>b.textContent==='Reading').listeners.click();
 await Promise.resolve();
 assert.deepEqual(JSON.parse(JSON.stringify(f.calls)),[['batch-space-move',{workspaceId:'reading',selectedTabIds:['a','b','c']}]]);
});
test('an unselected row replaces selection and opens the ordinary menu',async()=>{
 const f=fixture({selected:['b','c']});await f.open();
 assert.deepEqual(f.calls,[['prepare','a']]);
 const menu=f.body.children.at(-1);
 assert.ok(menu.children.some(b=>b.textContent==='Duplicate'));
 assert.ok(!menu.children.some(b=>b.dataset.action==='batch-pin'));
});
test('the resting pill always keeps its ordinary one-tab menu',async()=>{
 const f=fixture({pill:true});await f.open();
 assert.deepEqual(f.calls,[['openIsland']]);
 assert.equal(f.dispatched[0].blancSingleTabMenu,true);
 assert.deepEqual([f.dispatched[0].clientX,f.dispatched[0].clientY],[10,22]);
 assert.ok(f.body.children.at(-1).children.some(b=>b.textContent==='Duplicate'));
});

test('a split pane context replacement stays single on the second right-click',async()=>{
 const f=fixture({selected:[],split:true});
 await f.open();f.escape();await f.open();
 assert.ok(f.body.children.at(-1).children.some(b=>b.textContent==='Duplicate'));
 assert.ok(!f.body.children.at(-1).children.some(b=>b.dataset.action==='batch-pin'));
});

test('busy operations disable Pin and Mute',async()=>{
 const f=fixture({rules:{canMutate:false}});await f.open();
 for(const action of ['batch-pin','batch-mute'])
  assert.equal(f.body.children.at(-1).children.find(b=>b.dataset.action===action).disabled,true);
});
test('memory-only placement stays enabled when a Space cannot store the selection',async()=>{
 const f=fixture({rules:{canPlace:false,canMove:true,canGroup:true}});await f.open();
 const menu=f.body.children.at(-1);
 assert.equal(menu.children.find(b=>b.dataset.action==='batch-space').disabled,true);
 assert.equal(menu.children.find(b=>b.dataset.action==='batch-new-window').disabled,false);
 assert.equal(menu.children.find(b=>b.dataset.action==='batch-group').disabled,false);
});
test('a selection with a pinned tab can join a group or start one',async()=>{
 const f=fixture({groups:[{id:'work',name:'Work'}],rules:{canMove:true,canGroup:false}});await f.open();
 assert.equal(f.body.children.at(-1).children.find(b=>b.dataset.action==='batch-group').disabled,false);
 f.body.children.at(-1).children.find(b=>b.dataset.action==='batch-group').listeners.click();
 const items=f.body.children.at(-1).children;
 for(const action of ['batch-group-move','batch-group-new'])
  assert.ok(items.filter(b=>b.dataset.action===action).every(b=>!b.disabled)&&items.some(b=>b.dataset.action===action),action);
});
test('closing the menu of an unselected row leaves no selection behind',async()=>{
 const f=fixture({selected:['b','c']});await f.open();
 assert.deepEqual(f.selection(),{ids:['a'],menu:true});
 f.escape();
 assert.deepEqual(f.selection(),{ids:[],menu:false});
});
test('closing the several-tab menu keeps the selection the person made',async()=>{
 const f=fixture();await f.open();f.escape();
 assert.deepEqual(f.selection(),{ids:['a','b','c'],menu:false});
});
