// Copyright 2026 Bananify Creative. MIT; see LICENSE.
#ifndef BLANC_BROWSER_SYNC_RUNNER_WAIT_H_
#define BLANC_BROWSER_SYNC_RUNNER_WAIT_H_
#include <algorithm>
#include <cmath>
#include <cstddef>
#include <initializer_list>
#include <string_view>
namespace blanc::sync_merge {
// The calls that run a pass with the account, or take this device out of it,
// spend the runner's requests, which shipping limits per minute. They may
// outlast the service's 30-second limit while the runner's queue reports a
// wait for that window (RunnerQueueWait). Turning Sync on is one of them:
// right after it was turned off, the window is still spent.
inline bool MayWaitForRunnerWindow(std::string_view method) {
  for (std::string_view allowed : {"sync.syncNow", "sync.startNew",
       "sync.enable", "sync.joinWithCode", "sync.switchWithCode", "sync.disable",
       "desktop.spaces.preview", "desktop.spaces.apply"})
    if (method == allowed) return true;
  return false;
}
// Sync now only sends and fetches, and most of its time is that wait. It takes
// its turn, then waits beside the lane: holding it, it kept Favorites, folders
// and settings from being compared for a minute or more at a time.
inline bool WaitsOutsideLane(std::string_view method) {
  return method == "sync.syncNow";
}
// How many Favorites one pass publishes, and how many it takes in. One at a
// time, a first upload of a few hundred took as many passes, each a dozen
// runner calls. A pass still holds the lane for one bookmark write per
// address, so it is not the whole list.
inline constexpr std::size_t kFavoritesPerPass = 100;
// How long one call may take while its runner keeps answering. Sync sends about
// five requests a minute in front, three when the account is busy, and a full
// pass with 25 shared Spaces needs some 40: five Spaces already outlasted the
// four minutes this once was.
inline constexpr double kRunnerCallLimitMs = 20 * 60000;
// A request normally takes well under a second. If one is out at every look for
// this long and none has finished, it is stuck. A full minute, because a slow
// one counts from the first look that finds it, wherever in the pass it goes
// out: at half a minute, a 42-second download late in a pass was given up.
inline constexpr double kRunnerBusyLimitMs = 60000;
inline constexpr double kRunnerLookAgainMs = 5000;
// How long every look has found a request out with none finished, the fewest
// left to send so far, and whether the last look found nothing at all.
struct RunnerBusy {
  double ms = 0;
  int waiting = -1;
  bool idle = false;
};
struct RunnerWait {
  double ms = 0;  // Look again after this long; 0 gives the call up.
  RunnerBusy busy;
};
// Only a responsive runner that is waiting for its request window, or sending,
// gets more time. The shipping window is one minute; never trust an arbitrary
// date from the utility process or extend the caller's monotonic hard limit.
// |busy| is what the look before this one returned.
inline RunnerWait RunnerQueueWait(int waiting, int running, double frees_at,
                                  double now, double remaining, RunnerBusy busy) {
  const double delay = frees_at - now;
  if (waiting < 0 || running < 0 || running > 1 || !std::isfinite(remaining) ||
      remaining <= 0)
    return {};
  if (waiting > 0 && running == 0) {
    if (!std::isfinite(delay) || delay > 60000) return {};
    if (delay > 0) return {std::min(delay + 5000, remaining), {}};
  }
  const double again = std::min(kRunnerLookAgainMs, remaining);
  // One look with nothing to send can be the gap between two requests of one
  // pass, while the browser applies a Space's tabs; two in a row are not.
  if (waiting + running == 0) {
    if (busy.idle) return {};
    return {again, {0, -1, true}};
  }
  // On the wire, or about to be: the window has just freed.
  if (busy.waiting < 0 || waiting < busy.waiting) busy = {0, waiting};
  if (!(busy.ms < kRunnerBusyLimitMs)) return {};
  return {again, {busy.ms + again, busy.waiting}};
}
// A serialized call that timed out holds the lane until its late reply. A
// call that never answers must not hold it for the life of the process, so
// the service probes the runner while the lane is held. Nothing waiting,
// nothing on the wire and no retry pending: an unknown count is never idle.
inline bool RunnerQueueIdle(int waiting, int running, bool backoff) {
  return waiting == 0 && running == 0 && !backoff;
}
// Only for a runner that answered the probe. One idle answer can be the gap
// between two requests of one pass; two in a row, ten seconds apart, leave
// nothing of the abandoned call in flight. A runner that stays busy, as with a
// request that never returns, gets five minutes.
inline bool ReleaseTimedOutLane(int idle_probes, double held_ms) {
  if (!std::isfinite(held_ms) || held_ms < 0) return false;
  return idle_probes >= 2 || held_ms >= 300000;
}
// The runner answers before its host has written a store, so the service's
// look at the file is often a moment early. It looks again after these
// waits, under two seconds in all, before it gives the pass up; 0 ends them.
inline int StoreLagRecheckMs(int attempt) {
  switch (attempt) {
    case 0: return 100;
    case 1: return 250;
    case 2: return 500;
    case 3: return 1000;
    default: return 0;
  }
}
// A check that still fails after those looks gives the pass up; the service
// retries it 30 s later, and that usually passes.
// Only five failed checks in a row, about two and a half minutes, are worth
// telling the person about.
inline bool ShowRunnerStoreLag(int consecutive) {
  return consecutive >= 5;
}
}
#endif
