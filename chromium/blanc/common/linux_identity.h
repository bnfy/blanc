// Copyright 2026 Bananify Creative. MIT; see LICENSE.
#ifndef BLANC_COMMON_LINUX_IDENTITY_H_
#define BLANC_COMMON_LINUX_IDENTITY_H_
#include "blanc/buildflags.h"
// The folder under ~/.config and the keyring's application attribute: the
// package's name, except for Blanc itself. Its package is "blanc", and Electron
// Blanc's folder and keyring entry are "Blanc", one capital letter away.
#if BUILDFLAG(BLANC_RELEASE_CHANNEL)
#define BLANC_LINUX_DATA_NAME "blanc-browser"
#else
#define BLANC_LINUX_DATA_NAME BUILDFLAG(BLANC_LINUX_PACKAGE)
#endif
#endif  // BLANC_COMMON_LINUX_IDENTITY_H_
