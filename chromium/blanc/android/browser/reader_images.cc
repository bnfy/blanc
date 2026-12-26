// Copyright 2026 Bananify Creative. MIT; see LICENSE.

#include "blanc/android/browser/reader_images.h"

#include <utility>

#include "base/functional/bind.h"
#include "base/task/thread_pool.h"
#include "content/public/browser/render_frame_host.h"
#include "content/public/browser/web_contents.h"
#include "third_party/skia/include/core/SkBitmap.h"
#include "ui/gfx/codec/jpeg_codec.h"
#include "ui/gfx/codec/png_codec.h"
#include "ui/gfx/geometry/size.h"

namespace blanc {
namespace {

// The longest side a picture is decoded to: wider than any phone's reading column.
constexpr uint32_t kLongestSide = 2048;
constexpr int kJpegQuality = 90;

// A photograph as PNG would pass the 5 MB limit at the sizes phones need, so only a picture with
// transparency is kept as one.
std::optional<std::vector<uint8_t>> Encode(const SkBitmap& bitmap) {
  if (SkBitmap::ComputeIsOpaque(bitmap)) return gfx::JPEGCodec::Encode(bitmap, kJpegQuality);
  return gfx::PNGCodec::EncodeBGRASkBitmap(bitmap, /*discard_transparency=*/false);
}

}  // namespace

ReaderImages::Job::Job() = default;
ReaderImages::Job::~Job() = default;

ReaderImages::ReaderImages(content::RenderFrameHost& page, std::vector<GURL> images)
    : page_(page.GetWeakDocumentPtr()), images_(std::move(images)) {}

ReaderImages::~ReaderImages() {
  weak_.InvalidateWeakPtrs();
  for (auto& job : waiting_) std::move(job->callback).Run(nullptr);
  for (auto& [id, job] : running_) std::move(job->callback).Run(nullptr);
}

void ReaderImages::Get(int index, Callback callback) {
  if (index < 0 || static_cast<size_t>(index) >= images_.size() || images_[index].is_empty() ||
      asked_ >= kMostImages) {
    std::move(callback).Run(nullptr);
    return;
  }
  ++asked_;
  auto job = std::make_unique<Job>();
  job->url = images_[index];
  job->callback = std::move(callback);
  waiting_.push_back(std::move(job));
  StartNext();
}

void ReaderImages::StartNext() {
  while (!waiting_.empty() && running_.size() < static_cast<size_t>(kMostAtOnce)) {
    std::unique_ptr<Job> job = std::move(waiting_.front());
    waiting_.pop_front();
    content::RenderFrameHost* page = page_.AsRenderFrameHostIfValid();
    if (!page || bytes_ >= kMostBytesInAll) {
      std::move(job->callback).Run(nullptr);
      continue;
    }
    const int id = next_job_++;
    const GURL url = job->url;
    job->timer.Start(FROM_HERE, kLongestWait,
                     base::BindOnce(&ReaderImages::Finish, base::Unretained(this), id, nullptr));
    running_[id] = std::move(job);
    content::WebContents::FromRenderFrameHost(page)->DownloadImageInFrame(
        page->GetGlobalId(), url, /*is_favicon=*/false, gfx::Size(), kLongestSide,
        /*bypass_cache=*/false,
        base::BindOnce(&ReaderImages::OnDownloaded, weak_.GetWeakPtr(), id));
  }
}

void ReaderImages::OnDownloaded(int job,
                                int id,
                                int status,
                                const GURL& url,
                                const std::vector<SkBitmap>& bitmaps,
                                const std::vector<gfx::Size>& sizes) {
  const SkBitmap* largest = nullptr;
  for (const SkBitmap& bitmap : bitmaps) {
    if (!bitmap.drawsNothing() && (!largest || bitmap.width() > largest->width())) largest = &bitmap;
  }
  if (!largest || !running_.contains(job)) {
    Finish(job, nullptr);
    return;
  }
  base::ThreadPool::PostTaskAndReplyWithResult(
      FROM_HERE, {base::TaskPriority::USER_VISIBLE}, base::BindOnce(&Encode, *largest),
      base::BindOnce(&ReaderImages::OnEncoded, weak_.GetWeakPtr(), job));
}

void ReaderImages::OnEncoded(int job, std::optional<std::vector<uint8_t>> bytes) {
  if (!running_.contains(job)) return;
  if (!bytes || bytes->empty() || bytes->size() > kMostBytesEach ||
      bytes_ + bytes->size() > kMostBytesInAll) {
    Finish(job, nullptr);
    return;
  }
  bytes_ += bytes->size();
  Finish(job, base::MakeRefCounted<base::RefCountedBytes>(std::move(*bytes)));
}

void ReaderImages::Finish(int job, scoped_refptr<base::RefCountedMemory> bytes) {
  auto found = running_.find(job);
  if (found == running_.end()) return;
  std::unique_ptr<Job> done = std::move(found->second);
  running_.erase(found);
  base::WeakPtr<ReaderImages> self = weak_.GetWeakPtr();
  std::move(done->callback).Run(std::move(bytes));
  if (self) StartNext();
}

}  // namespace blanc
