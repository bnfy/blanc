#ifndef BLANC_SERVICES_BLOCKER_ENGINE_RESTARTS_H_
#define BLANC_SERVICES_BLOCKER_ENGINE_RESTARTS_H_

#include <cstddef>
#include <deque>
#include <optional>

namespace blanc {

// How long the blocker's engine may take to start, and whether one that ended
// may start again. Every page waits meanwhile and none loads unfiltered. Times
// are in seconds. Pure, so tools/engine-restarts-test.cc can pin it.
class EngineRestarts {
 public:
  // Three restarts in ten minutes, shipping's limit for uBlock Origin.
  static constexpr size_t kMost = 3;
  static constexpr double kWindow = 600;
  // Ending this soon after getting ready counts as a crash.
  static constexpr double kSettled = 10;
  static constexpr double kFirstLimit = 30;
  // The first start and its three restarts together: 30 + 60 + 90 + 120.
  static constexpr double kEveryStart = 300;

  EngineRestarts();
  ~EngineRestarts();

  // How long the next start may take. A machine too busy to start the engine
  // in time would only fail the same way again, so each restart gets longer.
  double StartLimit() const {
    return kFirstLimit * static_cast<double>(1 + recent_.size());
  }

  // The engine ended at `now`, `ready_for` after it got ready, or before it
  // did. Android ends background processes in normal use, so only a start that
  // failed or an end soon after one counts. False: stop trying.
  bool MayRestart(double now, std::optional<double> ready_for) {
    if (ready_for && *ready_for >= kSettled) return true;
    while (!recent_.empty() && now - recent_.front() > kWindow) recent_.pop_front();
    if (recent_.size() >= kMost) return false;
    recent_.push_back(now);
    return true;
  }

  void Clear() { recent_.clear(); }

 private:
  std::deque<double> recent_;
};

inline EngineRestarts::EngineRestarts() = default;
inline EngineRestarts::~EngineRestarts() = default;

}  // namespace blanc

#endif  // BLANC_SERVICES_BLOCKER_ENGINE_RESTARTS_H_
