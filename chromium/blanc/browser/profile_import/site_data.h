// Copyright 2026 Bananify Creative. MIT; see LICENSE.
//
// Moving a Blanc 1.x profile's site storage (Local Storage, IndexedDB, service
// workers and their caches) into a 2.0 profile. Chromium holds these files
// open while a profile runs, so they are copied to a staging folder first and
// taken up the next time that profile opens, before its storage does. The 1.x
// folder is only read.
#ifndef BLANC_BROWSER_PROFILE_IMPORT_SITE_DATA_H_
#define BLANC_BROWSER_PROFILE_IMPORT_SITE_DATA_H_

#include "base/files/file_path.h"

namespace blanc::profile_import {

enum class StageResult { kNothing, kStaged, kNoRoom, kFailed };

// Where a profile's own staging folder is.
base::FilePath SiteDataStaging(const base::FilePath& profile);

// A staging folder in |user_data| for a profile not created yet, and the
// removal of any an import that was cut short left there. The second blocks.
base::FilePath NewStaging(const base::FilePath& user_data);
void RemoveOldStaging(const base::FilePath& user_data);

// Copies |source|'s site storage into |staging|, made afresh. `ready` is
// written last; a folder without it is never taken up. Blocking.
StageResult StageSiteData(const base::FilePath& source,
                          const base::FilePath& staging);

// For a profile about to be created at |profile|, whose folder Chromium clears
// first: its storage waits in |staging| instead. UI thread.
void OfferSiteData(const base::FilePath& profile,
                   const base::FilePath& staging);

// Called as a profile opens, before anything of it is read: moves staged site
// storage into place. Does nothing without any. Blocking, UI thread.
void AdoptSiteData(const base::FilePath& profile);

}  // namespace blanc::profile_import

#endif  // BLANC_BROWSER_PROFILE_IMPORT_SITE_DATA_H_
