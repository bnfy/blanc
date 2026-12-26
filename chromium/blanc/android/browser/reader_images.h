// Copyright 2026 Bananify Creative. MIT; see LICENSE.
#ifndef BLANC_ANDROID_BROWSER_READER_IMAGES_H_
#define BLANC_ANDROID_BROWSER_READER_IMAGES_H_

#include <stddef.h>
#include <stdint.h>

#include <map>
#include <memory>
#include <optional>
#include <vector>

#include "base/containers/circular_deque.h"
#include "base/functional/callback.h"
#include "base/memory/ref_counted_memory.h"
#include "base/memory/weak_ptr.h"
#include "base/timer/timer.h"
#include "content/public/browser/weak_document_ptr.h"
#include "url/gurl.h"

class SkBitmap;

namespace content {
class RenderFrameHost;
}
namespace gfx {
class Size;
}

namespace blanc {

// One article's pictures, fetched through the frame of the page it came from, as the page's own
// pictures are: Blanc Blocker decides about each and the page's cache is used. The reading page
// asks by number, and its policy keeps it from fetching an address itself.
class ReaderImages {
 public:
  // Null when the picture is refused, blocked, broken or too slow.
  using Callback = base::OnceCallback<void(scoped_refptr<base::RefCountedMemory>)>;

  static constexpr int kMostImages = 30;
  static constexpr int kMostAtOnce = 3;
  static constexpr size_t kMostBytesEach = 5 * 1024 * 1024;
  static constexpr size_t kMostBytesInAll = 20 * 1024 * 1024;
  static constexpr base::TimeDelta kLongestWait = base::Seconds(8);

  // `images` keeps the article's own numbering; an address that may not be fetched is empty.
  ReaderImages(content::RenderFrameHost& page, std::vector<GURL> images);
  ReaderImages(const ReaderImages&) = delete;
  ReaderImages& operator=(const ReaderImages&) = delete;
  // Refuses every picture still on its way.
  ~ReaderImages();

  void Get(int index, Callback callback);

 private:
  struct Job {
    Job();
    ~Job();
    GURL url;
    Callback callback;
    base::OneShotTimer timer;
  };

  void StartNext();
  void OnDownloaded(int job,
                    int id,
                    int status,
                    const GURL& url,
                    const std::vector<SkBitmap>& bitmaps,
                    const std::vector<gfx::Size>& sizes);
  void OnEncoded(int job, std::optional<std::vector<uint8_t>> bytes);
  void Finish(int job, scoped_refptr<base::RefCountedMemory> bytes);

  const content::WeakDocumentPtr page_;
  const std::vector<GURL> images_;
  base::circular_deque<std::unique_ptr<Job>> waiting_;
  std::map<int, std::unique_ptr<Job>> running_;
  int next_job_ = 0;
  int asked_ = 0;
  size_t bytes_ = 0;
  base::WeakPtrFactory<ReaderImages> weak_{this};
};

}  // namespace blanc

#endif  // BLANC_ANDROID_BROWSER_READER_IMAGES_H_
