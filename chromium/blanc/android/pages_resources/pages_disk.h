// Copyright 2026 Bananify Creative. MIT; see LICENSE.
#ifndef BLANC_ANDROID_PAGES_RESOURCES_PAGES_DISK_H_
#define BLANC_ANDROID_PAGES_RESOURCES_PAGES_DISK_H_

#include <string_view>

#include "base/files/file_path.h"
#include "base/memory/ref_counted_memory.h"

// Preview builds may serve Blanc's pages from a folder on the phone, so a page or adapter change
// is checked without a build (chromium/tools/android-pages-push.mjs). Release and official builds
// compile it out: DiskRoot() is then always empty.
namespace blanc::android::pages_resources {

// The absolute folder named by --blanc-pages-dir, or empty.
base::FilePath DiskRoot();

// A served file's bytes from `root`, or null if it isn't served or can't be read. Blocks: call it
// on a thread that may.
scoped_refptr<base::RefCountedMemory> ReadFromDisk(const base::FilePath& root, std::string_view path);

}  // namespace blanc::android::pages_resources

#endif  // BLANC_ANDROID_PAGES_RESOURCES_PAGES_DISK_H_
