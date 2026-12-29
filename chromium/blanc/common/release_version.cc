// Copyright 2026 Bananify Creative. MIT; see LICENSE.
#include "blanc/common/release_version.h"

#include <string_view>

namespace blanc {
std::string_view ReleaseVersion() { return BLANC_RELEASE_VERSION; }
}  // namespace blanc
