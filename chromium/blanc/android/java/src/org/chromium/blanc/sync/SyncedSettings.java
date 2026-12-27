// Copyright 2026 Bananify Creative. MIT; see LICENSE.

package org.chromium.blanc.sync;

import org.chromium.blanc.settings.VisualThemes;
import org.chromium.build.annotations.NullMarked;

import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * The settings this phone follows, Blanc for iPhone's: the mode, color scheme, blocking switch and the search
 * engine (a synced `custom` or a value from a newer Blanc isn't applied, and never republished). Every other synced key stays in the
 * runner untouched. `seen` holds what both sides last agreed on, and `chosen` names the runner's
 * settings that some device set (they carry a clock); the rest are its defaults.
 */
@NullMarked
public final class SyncedSettings {
    private static final Map<String, List<String>> KEYS = Map.of(
            "visualTheme", VisualThemes.IDS,
            "theme", List.of("system", "light", "dark"),
            "adblockEnabled", List.of("true", "false"),
            "searchEngine", List.of("duckduckgo", "google", "bing", "brave", "kagi"));

    /** What to change on the phone, and what to tell the runner. */
    public static final class Plan {
        public final Map<String, String> apply = new HashMap<>();
        public final Map<String, String> publish = new HashMap<>();
    }

    private SyncedSettings() {}

    // Read the winning revision without rewriting the settings blob or giving the upgrade a clock.
    static String resolvedScheme(String id, String tie) {
        return id.equals("champagne") && !tie.startsWith("v2:") ? VisualThemes.DEFAULT : id;
    }

    public static Plan plan(Map<String, String> local, Map<String, String> runner, Map<String, String> seen,
            Set<String> chosen) {
        Plan plan = new Plan();
        for (Map.Entry<String, List<String>> key : KEYS.entrySet()) {
            String name = key.getKey();
            String mine = local.get(name);
            String theirs = runner.get(name);
            String agreed = seen.get(name);
            if (mine == null) continue;
            if (name.equals("visualTheme") && !chosen.contains(name)) {
                // No clock means no choice. Never publish a fresh install's default.
                if (!VisualThemes.DEFAULT.equals(mine) || (agreed != null && !mine.equals(agreed))) {
                    plan.publish.put(name, mine);
                }
                continue;
            }
            if (theirs == null || mine.equals(theirs)) continue;
            // Nothing agreed yet: Sync was just turned on. The runner starts with shipping's defaults,
            // which nobody chose, and one of those never replaces what this phone's owner did.
            boolean theirsWins = agreed == null ? chosen.contains(name) : !theirs.equals(agreed);
            if (theirsWins) {
                if (key.getValue().contains(theirs)) plan.apply.put(name, theirs);
            } else {
                plan.publish.put(name, mine);
            }
        }
        return plan;
    }
}
