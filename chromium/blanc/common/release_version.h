// Copyright 2026 Bananify Creative. MIT; see LICENSE.
#ifndef BLANC_COMMON_RELEASE_VERSION_H_
#define BLANC_COMMON_RELEASE_VERSION_H_
#include <string_view>
namespace blanc {
// The version people see for a release (2.0.0), from blanc_release_version.
// Empty in every other build. Compiled in, not a generated flag header, because
// the Windows and Linux nights refuse to build when one appears or changes.
std::string_view ReleaseVersion();
}  // namespace blanc
#endif  // BLANC_COMMON_RELEASE_VERSION_H_
