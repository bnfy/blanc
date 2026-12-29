// The preview must never send telemetry (owner, 2026-11-04). The only thing
// that opens the gate is a version to report (TelemetryVersion): a release's
// own, the beta's (owner, 2026-12-23), or a test flag's. The beta sends its
// launch and no other event.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
const read=name=>fs.readFileSync(new URL(`../blanc/browser/ui/${name}`,import.meta.url),'utf8');
const body=(source,start)=>{const from=source.indexOf(start);assert.notEqual(from,-1,start);return source.slice(from,source.indexOf('\n}\n',from));};

test('What\'s New has no version outside tests',()=>{
 const version=body(read('first_run.inc'),'std::string BlancReleaseVersion()');
 // blanc::BlancTestLaunch() is the test flag, and is false where test hooks are compiled out.
 assert.match(version,/if \(blanc::BlancTestLaunch\(\)\) return command_line->GetSwitchValueASCII\("blanc-test-version"\);\n  return std::string\(\);/);
});
test('only a release, the beta or a test has a version to report',()=>{
 const version=body(read('telemetry.inc'),'std::string TelemetryVersion()');
 const branches=version.slice(version.indexOf('{')+1).replace(/\s+/g,' ').trim();
 assert.equal(branches,'if (blanc::BlancTestLaunch()) return base::CommandLine::ForCurrentProcess()->GetSwitchValueASCII("blanc-test-version"); '+
  '#if BUILDFLAG(BLANC_BETA_LOCAL_QUALIFICATION) return std::string(); '+
  '#elif BUILDFLAG(BLANC_BETA_CHANNEL) #if BUILDFLAG(IS_MAC) return blanc::BundleVersion().first; '+
  '#else return std::string(version_info::GetVersionNumber()); #endif '+
  '#else return std::string(blanc::ReleaseVersion()); #endif');
 // blanc::ReleaseVersion() is empty in every channel but release.
 assert.match(fs.readFileSync(new URL('../blanc/BUILD.gn',import.meta.url),'utf8'),/_version = ""\n  if \(blanc_release_channel\) \{\n    _version = blanc_release_version/);
});
test('the beta names itself and sends only its launch',()=>{
 const source=read('telemetry.inc');
 assert.match(body(source,'base::DictValue TelemetryPayload()'),/#if BUILDFLAG\(BLANC_BETA_CHANNEL\)\n  payload\.Set\("channel", "beta"\);\n#endif/);
 assert.match(body(source,'bool TelemetryEventsAllowed()'),/return !BUILDFLAG\(BLANC_BETA_CHANNEL\) && TelemetryAllowed\(\);/);
 const layout=body(source,'void TelemetryLayoutUsed(');
 assert.ok(layout.indexOf('if (!TelemetryEventsAllowed()) return;')>0&&layout.indexOf('TelemetryEventsAllowed()')<layout.indexOf('TelemetryPost('));
 const launch=body(source,'void TelemetryLaunch()');
 assert.ok(launch.indexOf('TelemetryPost("app_launch", "/ping"')<launch.indexOf('!TelemetryEventsAllowed()) return;'));
 assert.ok(launch.indexOf('!TelemetryEventsAllowed()) return;')<launch.indexOf('TelemetryActivateDayOne'));
 // Every other sender is one of the two gated above or a first-day signal.
 assert.equal(source.split('TelemetryPost(').length-1,4);
});
test('sending and minting an install id wait for the gate',()=>{
 const source=read('telemetry.inc');
 assert.match(body(source,'bool TelemetryAllowed()'),/!TelemetryVersion\(\)\.empty\(\) && !FirstRunPending\(\)/);
 const post=body(source,'bool TelemetryPost(');
 assert.ok(post.indexOf('TelemetryAllowed()')<post.indexOf('TelemetryPayload()'),'the payload mints the id, so the gate comes first');
 assert.match(body(source,'bool TelemetryEmitDayOne('),/if \(!TelemetryEventsAllowed\(\)\) return false;\n  base::DictValue install = TelemetryInstall\(\);/);
 assert.match(body(source,'void TelemetryCheckDefault()'),/if \(!TelemetryEventsAllowed\(\)\) return;\n  const base::DictValue install = TelemetryInstall\(\);/);
});
test('the collector host can only move under the test flag',()=>{
 assert.match(body(read('telemetry.inc'),'std::string TelemetryTestHost()'),/blanc::BlancTestLaunch\(\)\s+\? command_line->GetSwitchValueASCII\("blanc-test-telemetry-host"\) : std::string\(\)/);
});
test('the test flag is compiled out where test hooks are',()=>{
 const helper=fs.readFileSync(new URL('../blanc/common/test_launch.h',import.meta.url),'utf8');
 assert.match(helper,/#if BUILDFLAG\(ENABLE_BLANC_TEST_HOOKS\)\n  return base::CommandLine::ForCurrentProcess\(\)->HasSwitch\("blanc-test"\);\n#else\n  return false;\n#endif/);
 for(const file of ['first_run.inc','telemetry.inc'])assert.doesNotMatch(read(file),/HasSwitch\("blanc-test"\)/,file);
});
