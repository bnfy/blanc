// Copyright 2026 Bananify Creative. MIT; see the Blanc repository LICENSE.
#ifndef BLANC_BROWSER_UI_ISLAND_EXTENSION_ATTENTION_H_
#define BLANC_BROWSER_UI_ISLAND_EXTENSION_ATTENTION_H_

#include <string>

class Profile;
namespace extensions {
class Extension;
}

namespace blanc_prototype {

bool IslandExtensionVisible(const extensions::Extension& extension);

// Empty for ordinary On and Off rows. Callers use the original profile.
std::string IslandExtensionReason(Profile* profile,
                                  const extensions::Extension& extension);
bool IslandExtensionsNeedAttention(Profile* profile);

}  // namespace blanc_prototype

#endif  // BLANC_BROWSER_UI_ISLAND_EXTENSION_ATTENTION_H_
