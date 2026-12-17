// Copyright 2026 Bananify Creative. MIT; see the Blanc repository LICENSE.
// Blanc's key layer on Windows and Linux: one system-priority pre-target
// handler on aura::Env, which sees a key before the focused view, Chromium's
// accelerators and the page (PLATFORMS.md, "Ctrl+Tab").
#include "blanc/browser/ui/blanc_shortcuts.h"

#include <memory>
#include <string>
#include <tuple>
#include <utility>

#include "base/functional/bind.h"
#include "base/location.h"
#include "base/no_destructor.h"
#include "base/task/sequenced_task_runner.h"
#include "build/build_config.h"
#include "ui/aura/env.h"
#include "ui/aura/window.h"
#include "ui/aura/window_tracker.h"
#include "ui/aura/window_tree_host.h"
#include "ui/base/accelerators/accelerator.h"
#include "ui/events/event.h"
#include "ui/events/event_handler.h"
#include "ui/events/event_sink.h"
#include "ui/events/keycodes/keyboard_codes.h"

namespace blanc {
namespace {

namespace s = shortcuts;

constexpr s::Platform kPlatform =
#if BUILDFLAG(IS_WIN)
    s::Platform::kWindows;
#else
    s::Platform::kLinux;
#endif

std::string KeyName(ui::KeyboardCode code) {
  if (code >= ui::VKEY_A && code <= ui::VKEY_Z) return std::string(1, static_cast<char>('a' + (code - ui::VKEY_A)));
  if (code >= ui::VKEY_0 && code <= ui::VKEY_9) return std::string(1, static_cast<char>('0' + (code - ui::VKEY_0)));
  switch (code) {
    case ui::VKEY_OEM_2: return "/";
    case ui::VKEY_OEM_COMMA: return ",";
    case ui::VKEY_LEFT: return "left";
    case ui::VKEY_RIGHT: return "right";
    case ui::VKEY_UP: return "up";
    case ui::VKEY_DOWN: return "down";
    default: return "";
  }
}

ui::KeyboardCode CodeOf(std::string_view name) {
  if (name.size() == 1 && name[0] >= 'a' && name[0] <= 'z') return static_cast<ui::KeyboardCode>(ui::VKEY_A + (name[0] - 'a'));
  if (name.size() == 1 && name[0] >= '0' && name[0] <= '9') return static_cast<ui::KeyboardCode>(ui::VKEY_0 + (name[0] - '0'));
  if (name == "/") return ui::VKEY_OEM_2;
  if (name == ",") return ui::VKEY_OEM_COMMA;
  if (name == "left") return ui::VKEY_LEFT;
  if (name == "right") return ui::VKEY_RIGHT;
  if (name == "up") return ui::VKEY_UP;
  if (name == "down") return ui::VKEY_DOWN;
  return ui::VKEY_UNKNOWN;
}

class Watcher : public ui::EventHandler {
 public:
  static Watcher& Get() {
    static base::NoDestructor<Watcher> watcher;
    return *watcher;
  }
  void Install(ShortcutRunner run) {
    run_ = std::move(run);
    if (installed_) return;
    aura::Env::GetInstance()->AddPreTargetHandler(this, ui::EventTarget::Priority::kSystem);
    installed_ = true;
  }

  void OnKeyEvent(ui::KeyEvent* event) override {
    if (event->type() != ui::EventType::kKeyPressed || event->is_char()) return;
    const int flags = event->flags();
    // AltGr types characters (Ctrl+Alt on Windows layouts that have it); the
    // Windows key is the system's.
    if (flags & (ui::EF_ALTGR_DOWN | ui::EF_COMMAND_DOWN)) return;
    const unsigned modifiers = ((flags & ui::EF_CONTROL_DOWN) ? s::kCtrl : 0) |
                               ((flags & ui::EF_ALT_DOWN) ? s::kAlt : 0) |
                               ((flags & ui::EF_SHIFT_DOWN) ? s::kShift : 0);
    if (!(modifiers & s::kCtrl)) return;
    const char* id = s::Match(kPlatform, modifiers, KeyName(event->key_code()));
    auto* target = static_cast<aura::Window*>(event->target());
    aura::Window* window = target ? target->GetToplevelWindow() : nullptr;
    if (!id || !window) return;
    // |run_| may replace itself; run a copy.
    ShortcutRunner run = run_;
    if (run && run.Run(window, id, (flags & ui::EF_IS_REPEAT) != 0)) event->StopPropagation();
  }

 private:
  ShortcutRunner run_;
  bool installed_ = false;
};

}  // namespace

void WatchShortcutKeys(ShortcutRunner run) {
  Watcher::Get().Install(std::move(run));
}

bool GetShortcutAccelerator(std::string_view id, ui::Accelerator* accelerator) {
  const auto* shortcut = s::Find(kPlatform, id);
  if (!shortcut) return false;
  const ui::KeyboardCode code = CodeOf(shortcut->key);
  if (code == ui::VKEY_UNKNOWN) return false;
  const int flags = ((shortcut->modifiers & s::kCtrl) ? ui::EF_CONTROL_DOWN : 0) |
                    ((shortcut->modifiers & s::kAlt) ? ui::EF_ALT_DOWN : 0) |
                    ((shortcut->modifiers & s::kShift) ? ui::EF_SHIFT_DOWN : 0);
  *accelerator = ui::Accelerator(code, flags);
  return true;
}

bool PostShortcutKeyForTesting(gfx::NativeWindow window, std::string_view id) {
  ui::Accelerator accelerator;
  if (!window || !window->GetHost() || !GetShortcutAccelerator(id, &accelerator)) return false;
  // Dispatched after this call returns, to the window's own host, so the real
  // key path (this handler, then accelerators and the page) runs.
  auto tracker = std::make_unique<aura::WindowTracker>();
  tracker->Add(window);
  base::SequencedTaskRunner::GetCurrentDefault()->PostTask(
      FROM_HERE, base::BindOnce(
                     [](std::unique_ptr<aura::WindowTracker> tracker, ui::KeyboardCode code, int flags) {
                       if (tracker->windows().empty()) return;
                       aura::Window* target = tracker->windows().front();
                       if (!target->GetHost()) return;
                       ui::KeyEvent event(ui::EventType::kKeyPressed, code, flags);
                       std::ignore = target->GetHost()->GetEventSink()->OnEventFromSource(&event);
                     },
                     std::move(tracker), accelerator.key_code(), accelerator.modifiers()));
  return true;
}

}  // namespace blanc
