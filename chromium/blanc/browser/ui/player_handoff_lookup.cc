// Copyright 2026 Bananify Creative. MIT; see the Blanc repository LICENSE.
//
// The cached, background lookup Windows and Linux share: each platform file
// provides FindBlancPlayerBlocking and LaunchBlancPlayerBlocking
// (player_handoff_lookup.h); this keeps the last answer on the UI thread and
// tells the notice when it changes.

#include "blanc/browser/ui/player_handoff_lookup.h"

#include "base/functional/bind.h"
#include "base/no_destructor.h"
#include "base/task/thread_pool.h"
#include "base/threading/thread_restrictions.h"
#include "base/time/time.h"
#include "content/public/browser/browser_task_traits.h"
#include "content/public/browser/browser_thread.h"

namespace blanc::player {
namespace {

struct State {
  bool known = false;
  std::optional<std::string> location;
  bool pending = false;
  base::TimeTicks checked;
  base::RepeatingClosure changed;
};

State& Get() {
  static base::NoDestructor<State> state;
  return *state;
}

void Store(std::optional<std::string> location) {
  State& state = Get();
  const bool differs = !state.known || state.location != location;
  state.known = true;
  state.pending = false;
  state.checked = base::TimeTicks::Now();
  state.location = std::move(location);
  if (differs && state.changed) state.changed.Run();
}

}  // namespace

void RefreshBlancPlayer() {
  State& state = Get();
  if (state.pending) return;
  state.pending = true;
  base::ThreadPool::PostTaskAndReplyWithResult(
      FROM_HERE, {base::MayBlock(), base::TaskPriority::USER_VISIBLE},
      base::BindOnce(&FindBlancPlayerBlocking), base::BindOnce(&Store));
}

bool BlancPlayerInstalled() {
  State& state = Get();
  if (!state.known || base::TimeTicks::Now() - state.checked > base::Seconds(2)) RefreshBlancPlayer();
  return state.location.has_value();
}

void SetBlancPlayerChangedCallback(base::RepeatingClosure changed) {
  Get().changed = std::move(changed);
}

void OpenInBlancPlayer(const GURL& url, base::OnceCallback<void(bool opened)> done) {
  if (!url.is_valid() || !url.SchemeIsHTTPOrHTTPS()) {
    content::GetUIThreadTaskRunner({})->PostTask(FROM_HERE, base::BindOnce(std::move(done), false));
    return;
  }
  // Looked up again: a Player removed since the last lookup is not launched.
  base::ThreadPool::PostTaskAndReplyWithResult(
      // Linux waits briefly on the launched AppImage (player_handoff_linux.cc).
      FROM_HERE, {base::MayBlock(), base::WithBaseSyncPrimitives(), base::TaskPriority::USER_BLOCKING},
      base::BindOnce(
          [](const GURL& url) {
            std::optional<std::string> location = FindBlancPlayerBlocking();
            return location && LaunchBlancPlayerBlocking(*location, url);
          },
          url),
      std::move(done));
}

std::optional<std::string> BlancPlayerLocationForTest() {
  base::ScopedAllowBlockingForTesting allow;
  return FindBlancPlayerBlocking();
}

}  // namespace blanc::player
