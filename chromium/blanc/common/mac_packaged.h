// Copyright 2026 Bananify Creative. MIT; see LICENSE.
#ifndef BLANC_COMMON_MAC_PACKAGED_H_
#define BLANC_COMMON_MAC_PACKAGED_H_
#include "blanc/buildflags.h"
#include "build/build_config.h"
// BUILDFLAG(BLANC_MAC_PACKAGED): the Mac channels that ship as a finished app,
// the same as blanc_mac_packaged in blanc/config.gni. It is worked out here,
// not generated: a new generated flag changes buildflags.h on every platform,
// and the Windows and Linux nights refuse to build when that header changes.
#if BUILDFLAG(IS_MAC) && \
    (BUILDFLAG(BLANC_BETA_CHANNEL) || BUILDFLAG(BLANC_RELEASE_CHANNEL))
#define BUILDFLAG_INTERNAL_BLANC_MAC_PACKAGED() (1)
#else
#define BUILDFLAG_INTERNAL_BLANC_MAC_PACKAGED() (0)
#endif
#endif  // BLANC_COMMON_MAC_PACKAGED_H_
