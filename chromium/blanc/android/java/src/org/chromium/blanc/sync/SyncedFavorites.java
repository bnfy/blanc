// Copyright 2026 Bananify Creative. MIT; see LICENSE.

package org.chromium.blanc.sync;

import org.chromium.build.annotations.NullMarked;
import org.chromium.build.annotations.Nullable;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;

/**
 * Keeps Chromium's bookmarks and the runner's Favorites alike. The runner is sync's truth and its
 * clocks decide between devices; this only carries changes across the two sides. `seen` is every
 * address both sides held, which tells a new Favorite from a removed one. An address goes in only
 * once both hold it, and leaves only once neither does, so a step that never landed is tried again
 * and can't read as a removal. `agreed` is the folder both sides last held for each address ("" for
 * none) and `agreedTitles` its name: a folder or name only this phone changed (the Favorites page)
 * goes to the runner, and every other difference is the runner's. Folders are whole paths ("Work ›
 * Clients"), the same folder however its names are capitalized. A favorite this phone can't match
 * one to one (an address saved twice, a path too long to store) is `blocked` and left alone on
 * both sides, as desktop leaves it. One removed elsewhere but saved here again since the last pass
 * (or put back by Undo) is published again instead of removed here. `arrived` is every address
 * this phone took from the runner that isn't in `seen` yet, and every one the last run of the app
 * removed without knowing that Chromium saved it: if the runner lacks one of those, it is removed
 * here like a seen one, where any other address only this phone holds is a new Favorite.
 */
@NullMarked
public final class SyncedFavorites {
    /** A Favorite as both sides can say it. */
    public static final class Entry {
        public final String url;
        public final String title;
        public final @Nullable String folder;
        /** This phone leaves it out of Sync (model side only). */
        public final boolean blocked;
        /** When it was saved or put back here, in ms (model side only; 0 for unknown). */
        public final long changedAt;

        public Entry(String url, String title, @Nullable String folder) {
            this(url, title, folder, false, 0);
        }

        public Entry(String url, String title, @Nullable String folder, boolean blocked, long changedAt) {
            this.url = url;
            this.title = title;
            this.folder = folder;
            this.blocked = blocked;
            this.changedAt = changedAt;
        }
    }

    /** What to do to each side, and what they agree on afterwards. */
    public static final class Plan {
        public final List<Entry> addToModel = new ArrayList<>();
        public final List<Entry> removeFromModel = new ArrayList<>();
        public final List<Entry> retitleModel = new ArrayList<>();
        /** Moved on this phone: the runner takes their folders. */
        public final List<Entry> moveInRunner = new ArrayList<>();
        /** Renamed on this phone: the runner takes their names (with the folder they end up in). */
        public final List<Entry> renameInRunner = new ArrayList<>();
        public final List<Entry> addToRunner = new ArrayList<>();
        public final List<Entry> removeFromRunner = new ArrayList<>();
        public final Set<String> seen = new HashSet<>();
        /** The folder both sides hold after this pass, for each address both hold. */
        public final Map<String, String> agreed = new HashMap<>();
        /** The name both sides hold after this pass, for each address both hold. */
        public final Map<String, String> agreedTitles = new HashMap<>();

        public boolean isEmpty() {
            return addToModel.isEmpty() && removeFromModel.isEmpty() && retitleModel.isEmpty()
                    && moveInRunner.isEmpty() && renameInRunner.isEmpty() && addToRunner.isEmpty()
                    && removeFromRunner.isEmpty();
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

    static boolean sameTitle(String a, String b) {
        return tidy(a).equals(tidy(b));
    }

    // The same folder however its names are capitalized, as desktop matches them.
    static boolean sameFolder(String a, String b) {
        return a.toLowerCase(Locale.ROOT).equals(b.toLowerCase(Locale.ROOT));
    }

    private static @Nullable String nullable(String folder) {
        return folder.isEmpty() ? null : folder;
    }

    static String folderKey(@Nullable String folder) {
        return folder == null ? "" : folder;
    }

    public static Plan plan(List<Entry> modelEntries, List<Entry> runnerEntries, Set<String> seen) {
        return plan(modelEntries, runnerEntries, seen, Map.of());
    }

    public static Plan plan(List<Entry> modelEntries, List<Entry> runnerEntries, Set<String> seen,
            Map<String, String> agreed) {
        return plan(modelEntries, runnerEntries, seen, agreed, Map.of(), 0);
    }

    /** `lastPass` is when the last pass was written down, in ms; 0 for never. */
    public static Plan plan(List<Entry> modelEntries, List<Entry> runnerEntries, Set<String> seen,
            Map<String, String> agreed, Map<String, String> agreedTitles, long lastPass) {
        return plan(modelEntries, runnerEntries, seen, agreed, agreedTitles, lastPass, Set.of());
    }

    /**
     * `arrived` is every address this phone took from the runner and hasn't yet written into `seen`,
     * and every one whose removal Chromium may have lost.
     */
    public static Plan plan(List<Entry> modelEntries, List<Entry> runnerEntries, Set<String> seen,
            Map<String, String> agreed, Map<String, String> agreedTitles, long lastPass, Set<String> arrived) {
        Map<String, Entry> model = byUrl(modelEntries);
        Map<String, Entry> runner = byUrl(runnerEntries);
        Plan plan = new Plan();
        Set<String> blocked = new HashSet<>();
        for (Entry entry : modelEntries) {
            if (!entry.blocked || !blocked.add(entry.url)) continue;
            // Left alone on both sides: what was agreed stays agreed until it can be matched again.
            if (seen.contains(entry.url)) plan.seen.add(entry.url);
            String folder = agreed.get(entry.url);
            if (folder != null) plan.agreed.put(entry.url, folder);
            String title = agreedTitles.get(entry.url);
            if (title != null) plan.agreedTitles.put(entry.url, title);
        }
        for (Entry entry : model.values()) {
            if (blocked.contains(entry.url)) continue;
            Entry other = runner.get(entry.url);
            if (other != null) {
                plan.seen.add(entry.url);
                String wasFolder = agreed.get(entry.url);
                String mine = folderKey(entry.folder);
                String theirs = folderKey(other.folder);
                boolean movedHere = wasFolder != null && sameFolder(theirs, wasFolder) && !sameFolder(mine, wasFolder);
                String wasTitle = agreedTitles.get(entry.url);
                boolean renamedHere = wasTitle != null && sameTitle(other.title, wasTitle)
                        && !sameTitle(entry.title, wasTitle);
                String folder = movedHere ? mine : theirs;
                String title = renamedHere ? entry.title : other.title;
                if (movedHere) plan.moveInRunner.add(entry);
                if (renamedHere) plan.renameInRunner.add(new Entry(entry.url, entry.title, nullable(folder)));
                if (!sameFolder(mine, folder) || !sameTitle(entry.title, title)) {
                    plan.retitleModel.add(new Entry(entry.url, title, nullable(folder)));
                }
                plan.agreed.put(entry.url, folder);
                plan.agreedTitles.put(entry.url, title);
            } else if ((seen.contains(entry.url) || arrived.contains(entry.url))
                    && !(lastPass > 0 && entry.changedAt > lastPass)) {
                // Removed elsewhere. One that only arrived was the runner's, never this phone's to
                // publish, and it stays out of `seen`: it was never written down as held by both.
                plan.removeFromModel.add(entry);
                if (seen.contains(entry.url)) plan.seen.add(entry.url);
            } else {
                plan.addToRunner.add(entry);
            }
        }
        for (Entry entry : runner.values()) {
            if (model.containsKey(entry.url) || blocked.contains(entry.url)) continue;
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
