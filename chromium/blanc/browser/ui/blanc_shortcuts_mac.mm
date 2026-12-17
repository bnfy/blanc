// Copyright 2026 Bananify Creative. MIT; see the Blanc repository LICENSE.
#include "blanc/browser/ui/blanc_shortcuts.h"

#import <AppKit/AppKit.h>

#include <string>

#include "base/no_destructor.h"

namespace blanc {
namespace {

namespace s = shortcuts;

// Virtual key codes (HIToolbox/Events.h), named here to avoid Carbon.
struct KeyCode {
  unsigned short code;
  const char* name;
};
constexpr KeyCode kKeyCodes[] = {
    {0, "a"},  {11, "b"}, {8, "c"},  {2, "d"},  {14, "e"}, {3, "f"},  {5, "g"},  {4, "h"},
    {34, "i"}, {38, "j"}, {40, "k"}, {37, "l"}, {46, "m"}, {45, "n"}, {31, "o"}, {35, "p"},
    {12, "q"}, {15, "r"}, {1, "s"},  {17, "t"}, {32, "u"}, {9, "v"},  {13, "w"}, {7, "x"},
    {16, "y"}, {6, "z"},  {29, "0"}, {18, "1"}, {19, "2"}, {20, "3"}, {21, "4"}, {23, "5"},
    {22, "6"}, {26, "7"}, {28, "8"}, {25, "9"}, {44, "/"}, {43, ","}, {123, "left"},
    {124, "right"}, {125, "down"}, {126, "up"},
};

const char* NameOfCode(unsigned short code) {
  for (const auto& key : kKeyCodes)
    if (key.code == code) return key.name;
  return nullptr;
}

ShortcutRunner& Runner() {
  static base::NoDestructor<ShortcutRunner> run;
  return *run;
}
id g_monitor = nil;

unsigned ModifiersOf(NSEventModifierFlags flags) {
  return ((flags & NSEventModifierFlagCommand) ? s::kMeta : 0) |
         ((flags & NSEventModifierFlagControl) ? s::kCtrl : 0) |
         ((flags & NSEventModifierFlagOption) ? s::kAlt : 0) |
         ((flags & NSEventModifierFlagShift) ? s::kShift : 0);
}

NSEventModifierFlags ModifierFlags(unsigned modifiers) {
  return ((modifiers & s::kMeta) ? NSEventModifierFlagCommand : 0) |
         ((modifiers & s::kCtrl) ? NSEventModifierFlagControl : 0) |
         ((modifiers & s::kAlt) ? NSEventModifierFlagOption : 0) |
         ((modifiers & s::kShift) ? NSEventModifierFlagShift : 0);
}

// The key a press names. Arrows by their code; with ⌥ letters and digits by
// their physical key, since ⌥ changes the character (⌥V is √), as shipping's
// inputMatchesAccelerator; otherwise the character the layout types, without
// modifiers, so ⌘/ follows the layout as shipping's input.key does.
std::string KeyName(NSEvent* event, unsigned modifiers) {
  const unsigned short code = event.keyCode;
  if (code >= 123 && code <= 126) return NameOfCode(code);
  if (modifiers & s::kAlt) {
    const char* name = NameOfCode(code);
    return name ? name : "";
  }
  NSString* characters = event.charactersIgnoringModifiers.lowercaseString;
  if (characters.length != 1) return "";
  return characters.UTF8String;
}

}  // namespace

void WatchShortcutKeys(ShortcutRunner run) {
  Runner() = std::move(run);
  if (g_monitor) return;
  g_monitor = [NSEvent addLocalMonitorForEventsMatchingMask:NSEventMaskKeyDown
                                                    handler:^NSEvent*(NSEvent* event) {
    const unsigned modifiers = ModifiersOf(event.modifierFlags & NSEventModifierFlagDeviceIndependentFlagsMask);
    if (!(modifiers & (s::kMeta | s::kCtrl))) return event;
    const char* id = s::Match(s::Platform::kMac, modifiers, KeyName(event, modifiers));
    NSWindow* window = event.window ?: NSApp.keyWindow;
    if (!id || !window) return event;
    // A shortcut may replace the runner; run a copy.
    ShortcutRunner runner = Runner();
    return runner && runner.Run(gfx::NativeWindow(window), id, event.ARepeat) ? nil : event;
  }];
}

void SetShortcutKeyEquivalent(NSMenuItem* item, std::string_view id) {
  const auto* shortcut = s::Find(s::Platform::kMac, id);
  if (!shortcut) return;
  item.keyEquivalent = [NSString stringWithUTF8String:shortcut->key];
  item.keyEquivalentModifierMask = ModifierFlags(shortcut->modifiers);
}

bool PostShortcutKeyForTesting(gfx::NativeWindow window, std::string_view id) {
  NSWindow* ns_window = window.GetNativeNSWindow();
  const auto* shortcut = s::Find(s::Platform::kMac, id);
  if (!ns_window || !shortcut) return false;
  unsigned short code = 0xFFFF;
  for (const auto& key : kKeyCodes)
    if (std::string_view(key.name) == shortcut->key) code = key.code;
  if (code == 0xFFFF) return false;
  NSEventModifierFlags flags = ModifierFlags(shortcut->modifiers);
  NSString* characters = @"";
  if (code >= 123 && code <= 126) {
    const unichar arrow = code == 123 ? NSLeftArrowFunctionKey : code == 124 ? NSRightArrowFunctionKey
                        : code == 125 ? NSDownArrowFunctionKey : NSUpArrowFunctionKey;
    characters = [NSString stringWithCharacters:&arrow length:1];
    flags |= NSEventModifierFlagFunction | NSEventModifierFlagNumericPad;
  } else {
    characters = [NSString stringWithUTF8String:shortcut->key];
  }
  NSEvent* event = [NSEvent keyEventWithType:NSEventTypeKeyDown
                                    location:NSZeroPoint
                               modifierFlags:flags
                                   timestamp:NSProcessInfo.processInfo.systemUptime
                                windowNumber:ns_window.windowNumber
                                     context:nil
                                  characters:characters
                 charactersIgnoringModifiers:characters
                                   isARepeat:NO
                                     keyCode:code];
  if (!event) return false;
  [NSApp postEvent:event atStart:NO];
  return true;
}

}  // namespace blanc
