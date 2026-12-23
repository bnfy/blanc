// Copyright 2026 Bananify Creative. MIT; see LICENSE.
#ifndef BLANC_COMMON_PACKAGED_BUILD_H_
#define BLANC_COMMON_PACKAGED_BUILD_H_
#include "blanc/buildflags.h"
#include "build/build_config.h"
// The desktop channels that ship as a finished app, Blanc Beta and Blanc, on
// each platform. Worked out here, not generated, for the reason mac_packaged.h
// gives: a new generated flag changes buildflags.h everywhere, and the Windows
// and Linux nights refuse to build when that header changes.
#if BUILDFLAG(IS_WIN) && \
    (BUILDFLAG(BLANC_BETA_CHANNEL) || BUILDFLAG(BLANC_RELEASE_CHANNEL))
#define BUILDFLAG_INTERNAL_BLANC_WIN_PACKAGED() (1)
#else
#define BUILDFLAG_INTERNAL_BLANC_WIN_PACKAGED() (0)
#endif
#if BUILDFLAG(IS_LINUX) && \
    (BUILDFLAG(BLANC_BETA_CHANNEL) || BUILDFLAG(BLANC_RELEASE_CHANNEL))
#define BUILDFLAG_INTERNAL_BLANC_LINUX_PACKAGED() (1)
#else
#define BUILDFLAG_INTERNAL_BLANC_LINUX_PACKAGED() (0)
#endif
#endif  // BLANC_COMMON_PACKAGED_BUILD_H_
