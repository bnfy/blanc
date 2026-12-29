// Compiled and run by engine-restarts.test.mjs: blanc/ has no C++ test target.
#include <cstdio>
#include <cstdlib>
#include <optional>

#include "blanc/services/blocker/engine_restarts.h"

#define EXPECT(condition)                                          \
  do {                                                             \
    if (!(condition)) {                                            \
      std::printf("line %d: %s\n", __LINE__, #condition);          \
      std::exit(1);                                                \
    }                                                              \
  } while (0)

using blanc::EngineRestarts;

int main() {
  {  // A start that never finishes: longer each time, then no more.
    EngineRestarts restarts;
    double now = 0;
    int starts = 1;
    for (;; ++starts) {
      now += restarts.StartLimit();
      if (!restarts.MayRestart(now, std::nullopt)) break;
    }
    EXPECT(starts == 4);
    EXPECT(now == EngineRestarts::kEveryStart);
  }
  {  // The busy first start: over 30 seconds, and the next has twice that.
    EngineRestarts restarts;
    EXPECT(restarts.StartLimit() == 30);
    EXPECT(restarts.MayRestart(30, std::nullopt));
    EXPECT(restarts.StartLimit() == 60);
  }
  {  // Ending soon after each start is a crash; the fourth in ten minutes stops it.
    EngineRestarts restarts;
    for (double now : {5.0, 10.0, 15.0}) EXPECT(restarts.MayRestart(now, 2.0));
    EXPECT(!restarts.MayRestart(20, 2.0));
    EXPECT(!restarts.MayRestart(600, 2.0));
    // Ten minutes after the first, one more may.
    EXPECT(restarts.MayRestart(606, 2.0));
  }
  {  // An end after ten seconds' work is ordinary, however often.
    EngineRestarts restarts;
    for (int i = 1; i < 50; ++i) EXPECT(restarts.MayRestart(i * 11, 10.0));
    EXPECT(restarts.StartLimit() == 30);
  }
  {  // Retry on Android starts over.
    EngineRestarts restarts;
    for (double now : {1.0, 2.0, 3.0}) EXPECT(restarts.MayRestart(now, std::nullopt));
    restarts.Clear();
    EXPECT(restarts.StartLimit() == 30);
    EXPECT(restarts.MayRestart(4, std::nullopt));
  }
  std::puts("ok");
}
