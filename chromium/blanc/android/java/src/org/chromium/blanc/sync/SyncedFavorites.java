// Copyright 2026 Bananify Creative. MIT; see LICENSE.

package org.chromium.blanc.sync;

import org.chromium.build.annotations.NullMarked;
import org.chromium.build.annotations.Nullable;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;

/**
 * Keeps Chromium's bookmarks and the runner's Favorites alike. The runner is sync's truth and its
 * clocks decide between devices; this only carries changes across the two sides. `seen` is every
 * address both sides held, which tells a new Favorite from a removed one. An address goes in only
 * once both hold it, and leaves only once neither does, so a step that never landed is tried again
 * and can't read as a removal. `agreed` is the folder both sides last held for each address ("" for
 * none): a folder only this phone left (the Favorites page's Move) goes to the runner, and every
 * other difference is the runner's.
 */
@NullMarked
public final class SyncedFavorites {
    /** A Favorite as both sides can say it. */
    public static final class Entry {
        public final String url;
        public final String title;
        public final @Nullable String folder;

        public Entry(String url, String title, @Nullable String folder) {
            this.url = url;
            this.title = title;
            this.folder = folder;
        }
    }

    /** What to do to each side, and what they agree on afterwards. */
    public static final class Plan {
        public final List<Entry> addToModel = new ArrayList<>();
        public final List<Entry> removeFromModel = new ArrayList<>();
        public final List<Entry> retitleModel = new ArrayList<>();
        /** Moved on this phone: the runner takes their folders. */
        public final List<Entry> moveInRunner = new ArrayList<>();
        public final List<Entry> addToRunner = new ArrayList<>();
        public final List<Entry> removeFromRunner = new ArrayList<>();
        public final Set<String> seen = new HashSet<>();
        /** The folder both sides hold after this pass, for each address both hold. */
        public final Map<String, String> agreed = new HashMap<>();

        public boolean isEmpty() {
            return addToModel.isEmpty() && removeFromModel.isEmpty() && retitleModel.isEmpty()
                    && moveInRunner.isEmpty() && addToRunner.isEmpty() && removeFromRunner.isEmpty();
        }
    }

    private SyncedFavorites() {}

    private static Map<String, Entry> byUrl(List<Entry> entries) {
        Map<String, Entry> out = new LinkedHashMap<>();
        for (Entry entry : entries) out.putIfAbsent(entry.url, entry);
        return out;
    }

    // Chromium tidies whitespace in a title, which mustn't read as a change on every pass.
    private static String tidy(String title) {
        return title.replaceAll("\\s+", " ").trim();
    }

    private static boolean differs(Entry mine, Entry theirs) {
        return !tidy(mine.title).equals(tidy(theirs.title)) || !Objects.equals(mine.folder, theirs.folder);
    }

    private static String folderKey(@Nullable String folder) {
        return folder == null ? "" : folder;
    }

    public static Plan plan(List<Entry> modelEntries, List<Entry> runnerEntries, Set<String> seen) {
        return plan(modelEntries, runnerEntries, seen, Map.of());
    }

    public static Plan plan(List<Entry> modelEntries, List<Entry> runnerEntries, Set<String> seen,
            Map<String, String> agreed) {
        Map<String, Entry> model = byUrl(modelEntries);
        Map<String, Entry> runner = byUrl(runnerEntries);
        Plan plan = new Plan();
        for (Entry entry : model.values()) {
            Entry other = runner.get(entry.url);
            if (other != null) {
                plan.seen.add(entry.url);
                String was = agreed.get(entry.url);
                String mine = folderKey(entry.folder);
                String theirs = folderKey(other.folder);
                if (was != null && theirs.equals(was) && !mine.equals(was)) {
                    plan.moveInRunner.add(entry);
                    if (!tidy(entry.title).equals(tidy(other.title))) {
                        plan.retitleModel.add(new Entry(entry.url, other.title, entry.folder));
                    }
                    plan.agreed.put(entry.url, mine);
                } else {
                    if (differs(entry, other)) plan.retitleModel.add(other);
                    plan.agreed.put(entry.url, theirs);
                }
            } else if (seen.contains(entry.url)) {
                plan.removeFromModel.add(entry);
                plan.seen.add(entry.url);
            } else {
                plan.addToRunner.add(entry);
            }
        }
        for (Entry entry : runner.values()) {
            if (model.containsKey(entry.url)) continue;
            if (seen.contains(entry.url)) {
                plan.removeFromRunner.add(entry);
                plan.seen.add(entry.url);
            } else {
                plan.addToModel.add(entry);
            }
        }
        return plan;
    }
}
