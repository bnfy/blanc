// The pure rules of a Linux night in the desktop nightly
// (docs/superpowers/plans/2026-12-01-linux-nightly.md, Task 1): its two build
// numbers, its asset names, and whether its evidence passes. No I/O.
import {claimedBuilds, judgeSuiteEvidence} from './desktop-nightly-rules.mjs';
import {linuxForkExclusions} from '../../tests/linux-fork-exclusions.mjs';

export const ARCHES = Object.freeze(['x64', 'arm64']);
// recoveryDialog: native-recovery-dialog.mjs on each prototype under headless
// Mutter, which disconnects a window whose maximum size is below its minimum
// (the blocker-recovery dialog did, until 9c7a3844e).
export const LINUX_NIGHT_CHECKS = Object.freeze(['suiteX64', 'suiteArm64', 'install', 'recoveryDialog']);
export const RECOVERY_DIALOG_CHECK = 'native-recovery-dialog.mjs';
const checkArch = arch => { if (!ARCHES.includes(arch)) throw new Error('The architecture is x64 or arm64.'); return arch; };

// The night's own prototype tarball and rerun list on the Linux draft. They
// never share a name with the hand-shipped preview (blanc-linux-<arch>-candidate.tar.gz).
export const nightlyPrototypeAsset = arch => `blanc-linux-${checkArch(arch)}-nightly-prototype.tar.gz`;
export const rerunAsset = arch => `nightly-rerun-${checkArch(arch)}.json`;

// B-1 is one above every Linux ledger build, every claim (any platform), the
// numbers taken earlier this night and the builds the current Windows and
// Linux LAST-PASS nights hold (owner decision 2, 2026-12-01: numbers are
// skipped rather than reused). B is B-1 + 1.
export function nextLinuxBuilds({ledger, reservations = null, taken = [], lastPassBuilds = []}) {
  const held = [...(ledger?.builds ?? []).map(entry => entry.build), ...claimedBuilds(reservations), ...taken, ...lastPassBuilds]
    .filter(Number.isInteger);
  const proofBuild = Math.max(0, ...held) + 1;
  return {proofBuild, build: proofBuild + 1};
}

// The known failures that apply on |arch|: a case without arches applies to both.
export function knownFor(known, arch) {
  return {...known, cases: (known?.cases ?? []).filter(entry => !entry.arches || entry.arches.includes(arch))};
}

const fail = reason => ({status: 'fail', reason});

// A Linux night passes when its release-path checks passed and each
// architecture's prototype suite passes judgeSuiteEvidence. A failing
// architecture's reason is prefixed with its name.
export function judgeLinuxNight({checks, suites, reruns = {}, known, inventory, expect}) {
  const arches = {};
  for (const arch of ARCHES) {
    if (!suites?.[arch]) { arches[arch] = fail('no suite report'); continue; }
    arches[arch] = judgeSuiteEvidence({suite: suites[arch], rerun: reruns?.[arch] ?? null, known: knownFor(known, arch), inventory,
      expect: {runIds: expect.runIds?.[arch] ?? {}, prototypeId: expect.prototypeIds?.[arch], sourceCommit: expect.sourceCommit,
        rerunCases: expect.rerunCases?.[arch]},
      platform: 'linux', arch, exclusions: linuxForkExclusions});
  }
  for (const name of LINUX_NIGHT_CHECKS) if (checks?.[name] !== true) return {...fail('a release-path check did not pass'), arches};
  for (const arch of ARCHES) {
    if (arches[arch].status === 'pass') continue;
    // judgeSuite's own verdict names no reason; the night's record needs one.
    return {...fail(`${arch}: ${arches[arch].reason ?? 'cases failed that are not known and did not pass a rerun'}`), arches};
  }
  return {status: 'pass', arches};
}
