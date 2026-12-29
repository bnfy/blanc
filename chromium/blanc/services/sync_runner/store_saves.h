// Copyright 2026 Bananify Creative. MIT; see LICENSE.
#ifndef BLANC_SERVICES_SYNC_RUNNER_STORE_SAVES_H_
#define BLANC_SERVICES_SYNC_RUNNER_STORE_SAVES_H_

#include <memory>
#include <string>
#include <utility>

namespace blanc {
// The Sync runner's saves on their way to the disk. Shipping's code saves the store with its
// request log before and after every request, so one pass hands over the same store ten times in a
// row; only the last of them is worth writing. A save never passes one of another store, so a
// browser that ends part way leaves the stores as some earlier moment had them.
// Not thread-safe: the caller holds a lock.
class StoreSaves {
 public:
  StoreSaves();
  ~StoreSaves();
  struct Save {
    Save();
    ~Save();
    std::string name, data;
    bool taken = false;
  };
  // The save to hand to the writer, or null when the last one still waiting takes the new bytes.
  std::shared_ptr<Save> Add(std::string name, std::string data) {
    if (last_ && !last_->taken && last_->name == name) {
      last_->data = std::move(data);
      return nullptr;
    }
    last_ = std::make_shared<Save>();
    last_->name = std::move(name);
    last_->data = std::move(data);
    return last_;
  }
  // The writer was asked for something else: saves from here on go behind it.
  void Seal() { last_.reset(); }
  static std::string Take(Save& save) {
    save.taken = true;
    return std::move(save.data);
  }

 private:
  std::shared_ptr<Save> last_;
};
}  // namespace blanc
#endif  // BLANC_SERVICES_SYNC_RUNNER_STORE_SAVES_H_
