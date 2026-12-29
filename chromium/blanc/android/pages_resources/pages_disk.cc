// Copyright 2026 Bananify Creative. MIT; see LICENSE.
#include "blanc/android/pages_resources/pages_disk.h"

#include <string>
#include <utility>

#include "blanc/android/pages_resources/pages_resources.h"
#include "blanc/buildflags.h"

#if BUILDFLAG(ENABLE_BLANC_DISK_ASSETS)
#include "base/command_line.h"
#include "base/files/file_util.h"
#include "base/logging.h"
#endif

namespace blanc::android::pages_resources {

base::FilePath DiskRoot() {
#if BUILDFLAG(ENABLE_BLANC_DISK_ASSETS)
  const base::FilePath root = base::CommandLine::ForCurrentProcess()->GetSwitchValuePath("blanc-pages-dir");
  if (root.IsAbsolute()) return root;
#endif
  return base::FilePath();
}

scoped_refptr<base::RefCountedMemory> ReadFromDisk(const base::FilePath& root, std::string_view path) {
#if BUILDFLAG(ENABLE_BLANC_DISK_ASSETS)
  // Only the files the build embeds, so the disk folder can't add pages or reach outside itself.
  if (!IsServed(path)) return nullptr;
  if (root.empty()) return nullptr;
  std::string bytes;
  if (!base::ReadFileToStringWithMaxSize(root.AppendASCII(path), &bytes, 8 * 1024 * 1024)) {
    // Falling back to the embedded copy would look like the pushed change had no effect.
    LOG(WARNING) << "blanc-pages-dir: couldn't read " << path << " from " << root << "; serving the embedded copy";
    return nullptr;
  }
  return base::MakeRefCounted<base::RefCountedString>(std::move(bytes));
#else
  return nullptr;
#endif
}

}  // namespace blanc::android::pages_resources
