import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {CucumberExpression,RegularExpression,ParameterTypeRegistry}=require('@cucumber/cucumber-expressions');
const parameters=new ParameterTypeRegistry();
const {loadShippingCore}=require('./lib/shipping-core.cjs');
import {BATCH_CLOSE_STEPS} from './fork-steps/batch-close.mjs';
import {LINK_SPACE_STEPS} from './fork-steps/link-space.mjs';
import {ARCHIVE_STEPS} from './fork-steps/archive.mjs';
import {PINNED_HOME_STEPS} from './fork-steps/pinned-home.mjs';
import {WORKSPACE_LIFECYCLE_STEPS} from './fork-steps/workspace-lifecycle.mjs';
import {GLANCE_STEPS,GLANCE_WRAPPED} from './fork-steps/glance.mjs';
import {CERTIFICATE_RECOVERY_STEPS} from './fork-steps/certificate-recovery.mjs';
import {WINDOW_LAYOUT_STEPS} from './fork-steps/window-layout.mjs';
import {TYPOGRAPHY_STEPS} from './fork-steps/typography.mjs';
import {DIVERGENCES} from './fork-steps/divergences.mjs';
const linuxArcSteps=process.platform==='linux'?(await import('./fork-steps/linux-arc.mjs')).linuxArcSteps:null;
export const definitions=[];
// These intent-level steps preserve the assertions in shipping v1.45.1
// test/desktop/steps/runnable.steps.js; only the native transport changes.
function register(expression,run,source,sourceSha256=null){
 const arc=linuxArcSteps?.get(expression);
 if(arc){run=arc;source=`chromium/tests/fork-steps/linux-arc.mjs (shipping ${source})`;}
 const batchClose=BATCH_CLOSE_STEPS.get(String(expression));
 if(batchClose){run=batchClose;source=`chromium/tests/fork-steps/batch-close.mjs (shipping ${source})`;}
 const linkSpace=LINK_SPACE_STEPS.get(String(expression));
 if(linkSpace){run=linkSpace;source=`chromium/tests/fork-steps/link-space.mjs (shipping ${source})`;}
 const archive=ARCHIVE_STEPS.get(String(expression));
 if(archive){run=archive;source=`chromium/tests/fork-steps/archive.mjs (shipping ${source})`;}
 // An owner-approved divergence replaces shipping's step and says so.
 const transport=WINDOW_LAYOUT_STEPS.get(String(expression));
 if(transport){run=transport;source=`chromium/tests/fork-steps/window-layout.mjs (shipping ${source})`;}
 const recovery=CERTIFICATE_RECOVERY_STEPS.get(String(expression));
 if(recovery){run=recovery;source=`chromium/tests/fork-steps/certificate-recovery.mjs (shipping ${source})`;}
 const glance=GLANCE_STEPS.get(String(expression));
 if(glance){run=glance;source=`chromium/tests/fork-steps/glance.mjs (shipping ${source})`;}
 const glanceWrap=GLANCE_WRAPPED.get(String(expression));
 if(glanceWrap){run=glanceWrap(run);source=`chromium/tests/fork-steps/glance.mjs (wrapping shipping ${source})`;}
 const lifecycle=WORKSPACE_LIFECYCLE_STEPS.get(String(expression));
 if(lifecycle){run=lifecycle;source=`chromium/tests/fork-steps/workspace-lifecycle.mjs (shipping ${source})`;}
 const pinned=PINNED_HOME_STEPS.get(String(expression));
 if(pinned){run=pinned;source=`chromium/tests/fork-steps/pinned-home.mjs (shipping ${source})`;}
 const typography=TYPOGRAPHY_STEPS.get(String(expression));
 if(typography){run=typography;source=`chromium/tests/fork-steps/typography.mjs (shipping ${source})`;}
 const divergent=DIVERGENCES.get(String(expression));
 if(divergent){run=divergent.run;source=`chromium/tests/fork-steps/divergences.mjs (${divergent.divergence}; shipping ${source})`;}
 const matcher=expression instanceof RegExp?new RegularExpression(expression,parameters):typeof expression==='string'?new CucumberExpression(expression,parameters):null;
 if(!matcher)throw Error('Core registry needs an explicit expression adapter');
 definitions.push({expression:String(expression),matcher,run,shippingSource:source,shippingSourceSha256:sourceSha256});
}
export const shippingCore=loadShippingCore(register);
function step(expression,run,source){
 if(definitions.some(d=>d.expression===expression))return;
 register(expression,run,source);
}
const origin='test/desktop/steps/runnable.steps.js';
import {tabPage} from './adapters/core.mjs';
// The active tab's document: the launch page is closed by the per-case reset.
const activeScale=async w=>(await tabPage(w,(await w.snapshot()).activeTabId)).evaluate(()=>devicePixelRatio);
async function openNamed(name){const url=this.fixtureUrl(name);const id=await this.call('openTab',url);this.named.set(name,id);this.activeName=name;}
step('a tab open on {string}',openNamed,origin);
step('the active tab is on {string}',openNamed,origin);
step('tabs open on {string} and {string}',async function(a,b){await openNamed.call(this,a);await openNamed.call(this,b);},origin);
step('I close that tab',async function(){await this.call('closeTab',this.named.get(this.activeName));},origin);
step('I reopen the last closed tab',async function(){await this.call('reopenClosed');},origin);
step('I duplicate the active tab',async function(){await this.call('duplicateActive');},origin);
step('I pin {string}',async function(name){await this.call('pinTab',this.named.get(name));},origin);
step('a tab open on {string} is present',async function(name){await this.waitForState(s=>s.tabs.some(t=>t.url===this.fixtureUrl(name)));},origin);
step('a second tab open on {string} is present',async function(name){await this.waitForState(s=>s.tabs.filter(t=>t.url===this.fixtureUrl(name)).length>=2);},origin);
step('{string} is marked pinned',async function(name){const s=await this.state();assert(s.tabs.some(t=>t.id===this.named.get(name)&&t.pinned===true));},origin);
// Shipping platform-services.feature zoom assertions use the actual local page.
step("I enlarge the page through the platform's zoom control",async function(){this.zoomBefore=await activeScale(this);assert.equal(await this.call('zoomIn'),true);},'spec/acceptance/platform-services.feature');
step('the page content is enlarged',async function(){await this.waitFor(()=>activeScale(this),n=>n>this.zoomBefore,'page enlarged');},'spec/acceptance/platform-services.feature');
step('I reset the zoom',async function(){assert.equal(await this.call('zoomReset'),true);},'spec/acceptance/platform-services.feature');
step("the page returns to its default scale",async function(){await this.waitFor(()=>activeScale(this),n=>Math.abs(n-this.zoomBefore)<1e-6,'page reset');},'spec/acceptance/platform-services.feature');
// Steps shipping never defined, written for the fork from their Gherkin.
for(const area of ['island','commands','pages','tabs','sync','private','shared-spaces','capture','import','profiles','link-routing']){
 const {default:registerArea}=await import(`./fork-steps/${area}.mjs`);
 registerArea((expression,run)=>step(expression,run,`chromium/tests/fork-steps/${area}.mjs`));
}
export const beforeHooks=require('./lib/shipping-core.cjs').beforeHooks;
export function matchStep(text){
 const matches=definitions.flatMap(d=>{const args=d.matcher.match(text);return args?[{definition:d,args:args.map(a=>a.getValue(null))}]:[];});
 if(matches.length>1)throw Error('Ambiguous fork step: '+text);
 return matches[0]||null;
}
