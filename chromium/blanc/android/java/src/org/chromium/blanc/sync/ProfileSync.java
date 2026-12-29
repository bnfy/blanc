// Copyright 2026 Bananify Creative. MIT; see LICENSE.

package org.chromium.blanc.sync;

import android.content.SharedPreferences;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import org.chromium.base.Callback;
import org.chromium.base.Log;
import org.chromium.blanc.settings.SettingsStore;
import org.chromium.blanc.sync.SyncedFavorites.Entry;
import org.chromium.build.annotations.NullMarked;
import org.chromium.build.annotations.Nullable;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Iterator;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import java.util.TreeSet;

/**
 * Carries Favorites and settings between the runner and the rest of the app while Sync is on. What
 * both sides agree on is written down only after the runner has confirmed and saved its half, so a
 * refused or interrupted step is tried again and never reads as a removal.
 */
@NullMarked
final class ProfileSync {
    /** The app around this: SyncBridge's natives and the app's preferences. */
    interface Host {
        void call(String method, String argsJson, Callback<String> done);

        @Nullable String favoritesList();

        void favoritesApply(String planJson);

        /** The folders under Favorites and what is in them, or null until Chromium has them. */
        @Nullable String foldersDescribe();

        /** Carries out the runner's answer about them. Whether all of it was done. */
        boolean foldersApply(String describedJson, String answerJson);

        /** Chromium's form of each address, or "" where it can't hold one. */
        String canonicalUrls(String urlsJson);

        boolean blockingEnabled();

        void setBlockingEnabled(boolean on);

        SharedPreferences prefs();

        /** Background sync on or off. */
        void schedule(boolean on);

        /**
         * Milliseconds awake since boot: for how long ago, never for a date. Time asleep doesn't
         * count, as it doesn't for the timer Chromium saves its bookmarks on.
         */
        long now();

        /** The date in Unix milliseconds, the clock favorites and the runner keep. */
        long wallClock();

        void later(Runnable run, long millis);
    }

    private static final String TAG = "BlancSync";
    // Chromium writes its bookmarks a few seconds after a change. Until it surely has, an address
    // this added isn't recorded as held by both, so dying in the gap can't read as a removal.
    // Meanwhile mFresh remembers that the address came from the runner, so one removed elsewhere in
    // those seconds is removed here and not published again as if it had been saved on this phone.
    // Unsaved remembers the same for the next run.
    static final long SETTLE_MILLIS = 10_000;
    /** How often, and how many times, a phone that just turned Sync on asks whether its first pass is done. */
    private static final long FIRST_SYNC_MILLIS = 4_000;
    private static final int FIRST_SYNC_TRIES = 15;
    static final String SEEN_FAVORITES = "blanc.sync.favorites.seen";
    // The folder both sides last held for each address, as a JSON object ("" for none).
    static final String AGREED_FOLDERS = "blanc.sync.favorites.folders";
    // The name both sides last held for each address, as a JSON object.
    static final String AGREED_TITLES = "blanc.sync.favorites.titles";
    // When the last pass was written down, in ms: a favorite saved here (or put back by Undo) after
    // it is this phone's newer word, not one removed elsewhere.
    static final String LAST_PASS = "blanc.sync.favorites.lastPass";
    // What this run of the app changed, as Unsaved.
    static final String UNSAVED_FAVORITES = "blanc.sync.favorites.unsaved";
    private static final String SEEN_SCHEME = "blanc.sync.visualTheme.seen";
    private static final String SEEN_THEME = "blanc.sync.theme.seen";
    private static final String SEEN_BLOCKING = "blanc.sync.blocking.seen";
    private static final String SEEN_SEARCH_ENGINE = "blanc.sync.searchEngine.seen";

    private final Host mHost;
    private @Nullable Boolean mScheduled;
    private final Map<String, Long> mFresh = new HashMap<>();
    // What arrived in this run and Chromium has held since. In one run Chromium forgets nothing, so
    // one of these that is gone was deleted here, however soon after it arrived.
    private final Set<String> mLanded = new HashSet<>();
    // The folder and name both sides last held for each address, as in AGREED_FOLDERS and
    // AGREED_TITLES but from the moment it is true. Those wait for `seen`, and a favorite moved or
    // renamed here meanwhile would read as the runner's difference and be put back.
    private final Map<String, String> mHeldFolders = new HashMap<>();
    private final Map<String, String> mHeldTitles = new HashMap<>();
    /** This run's, or null until its first pass has dealt with the last run's. */
    private @Nullable Unsaved mUnsaved;
    private final List<Runnable> mDone = new ArrayList<>();
    private boolean mRunning;
    /** Whether the runner has finished a pass with the account since Sync was turned on. */
    private boolean mSynced;
    /** The wait for that first pass: a retry is queued, this pass is one, and how many have run. */
    private boolean mWaiting;
    private boolean mWaitPass;
    private int mWaits;
    private boolean mAgain;

    ProfileSync(Host host) {
        mHost = host;
    }

    /** Runs `done` once no pass is left to run. */
    void reconcile(Runnable done) {
        mDone.add(done);
        reconcile();
    }

    /** One pass at a time; a change during a pass runs another after it. */
    void reconcile() {
        if (mRunning) {
            mAgain = true;
            return;
        }
        mRunning = true;
        mHost.call("sync.status", "[]", reply -> {
            JSONObject outer = parse(reply);
            JSONObject status = outer != null && outer.optBoolean("ok") ? outer.optJSONObject("value") : null;
            if (status == null) {
                // The runner didn't answer. That says nothing about Sync being off.
                finish();
            } else if (!status.optBoolean("enabled")) {
                // What the phone and the runner last agreed about settings stays: the runner keeps its
                // settings while Sync is off, so a setting changed here meanwhile is the newer one.
                mHost.prefs().edit().remove(SEEN_FAVORITES).remove(AGREED_FOLDERS).remove(AGREED_TITLES).remove(LAST_PASS)
                        .remove(UNSAVED_FAVORITES).apply();
                // With Sync off the phone's favorites are the phone's, wherever they came from.
                mFresh.clear();
                mLanded.clear();
                mHeldFolders.clear();
                mHeldTitles.clear();
                mUnsaved = null;
                schedule(false);
                finish();
            } else {
                mSynced = status.optDouble("lastSyncedAt", 0) > 0;
                schedule(true);
                favorites();
            }
        });
    }

    // Once per launch and per change, not once ever: a force-stop makes Android drop the job.
    private void schedule(boolean on) {
        if (mScheduled != null && mScheduled == on) return;
        mHost.schedule(on);
        mScheduled = on;
    }

    private void finish() {
        mRunning = false;
        if (mAgain) {
            mAgain = false;
            reconcile();
            return;
        }
        List<Runnable> done = new ArrayList<>(mDone);
        mDone.clear();
        for (Runnable run : done) run.run();
    }

    private static @Nullable JSONObject parse(String reply) {
        try {
            return new JSONObject(reply);
        } catch (JSONException e) {
            return null;
        }
    }

    private static boolean ok(String reply) {
        JSONObject outer = parse(reply);
        return outer != null && outer.optBoolean("ok");
    }

    private static @Nullable String folder(JSONObject item) {
        return item.isNull("folder") ? null : item.optString("folder");
    }

    private void favorites() {
        String model = mHost.favoritesList();
        if (model == null) {
            // Chromium's bookmarks haven't loaded; they say when they have.
            settings();
            return;
        }
        mHost.call("bookmarks.listBookmarks", "[]", reply -> {
            JSONObject outer = parse(reply);
            JSONArray runner = outer != null && outer.optBoolean("ok") ? outer.optJSONArray("value") : null;
            if (runner == null) {
                finish();
                return;
            }
            try {
                plan(new JSONArray(model), runner);
            } catch (JSONException e) {
                Log.w(TAG, "favorites: " + e.getMessage());
                finish();
            }
        });
    }

    private void plan(JSONArray model, JSONArray runner) throws JSONException {
        JSONArray typed = new JSONArray();
        for (int i = 0; i < runner.length(); i++) typed.put(runner.getJSONObject(i).optString("url"));
        JSONArray canonical = new JSONArray(mHost.canonicalUrls(typed.toString()));
        // Chromium can't hold every address the runner can. Those stay in the runner, out of the plan.
        List<Entry> theirs = new ArrayList<>();
        Map<String, String> addresses = new HashMap<>(); // as the runner writes them
        Map<String, JSONObject> items = new HashMap<>();
        for (int i = 0; i < runner.length(); i++) {
            JSONObject item = runner.getJSONObject(i);
            String url = canonical.optString(i);
            // The runner keeps addresses as typed, so it can hold two that Chromium writes the same
            // way ("https://example.com" and "https://example.com/"). The first stands for the
            // address everywhere here: the plan compares with it, and a move, a rename or a removal
            // goes to it, never to a copy the next pass wouldn't look at.
            if (url.isEmpty() || items.containsKey(url)) continue;
            theirs.add(new Entry(url, item.optString("title", url), folder(item)));
            addresses.put(url, item.optString("url"));
            items.put(url, item);
        }
        List<Entry> mine = new ArrayList<>();
        for (int i = 0; i < model.length(); i++) {
            JSONObject item = model.getJSONObject(i);
            String url = item.optString("url");
            long changedAt = Math.max(item.optLong("addedAt"), item.optLong("restoredAt"));
            mine.add(new Entry(url, item.optString("title", url), folder(item), item.optBoolean("blocked"), changedAt));
        }
        Map<String, String> agreedFolders = agreed(AGREED_FOLDERS);
        Map<String, String> agreedTitles = agreed(AGREED_TITLES);
        agreedFolders.putAll(mHeldFolders);
        agreedTitles.putAll(mHeldTitles);
        Set<String> seen = new HashSet<>(mHost.prefs().getStringSet(SEEN_FAVORITES, new HashSet<>()));
        Set<String> arrived = new HashSet<>(mFresh.keySet());
        for (Entry entry : mine) {
            if (mFresh.containsKey(entry.url)) mLanded.add(entry.url);
        }
        seen.addAll(mLanded);
        // Only this run's first pass looks back: from then on a difference is what a person did.
        if (mUnsaved == null) {
            mUnsaved = new Unsaved();
            Unsaved last = Unsaved.read(mHost.prefs().getString(UNSAVED_FAVORITES, null));
            last.undo(mine, seen, arrived, agreedFolders, agreedTitles);
            mUnsaved.mArrived.addAll(last.mArrived);
        }
        SyncedFavorites.Plan plan = SyncedFavorites.plan(mine, theirs, seen, agreedFolders,
                agreedTitles, mHost.prefs().getLong(LAST_PASS, 0), arrived);
        for (Entry entry : plan.removeFromModel) mLanded.remove(entry.url);
        mLanded.removeIf(url -> !items.containsKey(url) && !holds(mine, url));
        long now = mHost.now();
        // Written before Chromium is changed.
        mUnsaved.expire(now);
        boolean changed = mUnsaved.add(plan, mine, theirs, agreedFolders, agreedTitles, now);
        mHost.prefs().edit().putString(UNSAVED_FAVORITES, mUnsaved.write()).apply();
        // The pass below does this too, when there is one.
        if (changed && plan.addToModel.isEmpty()) mHost.later(this::expireUnsaved, SETTLE_MILLIS + 1000);
        mFresh.values().removeIf(at -> now - at >= SETTLE_MILLIS);
        for (Entry entry : plan.addToModel) mFresh.put(entry.url, now);
        // Saved here since it arrived: this phone's own now.
        for (Entry entry : plan.addToRunner) mFresh.remove(entry.url);
        hold(plan.addToModel);
        plan.seen.removeAll(mFresh.keySet());
        if (!plan.addToModel.isEmpty()) mHost.later(this::reconcile, SETTLE_MILLIS + 1000);
        if (!plan.addToModel.isEmpty() || !plan.removeFromModel.isEmpty() || !plan.retitleModel.isEmpty()) {
            mHost.favoritesApply(new JSONObject().put("add", json(plan.addToModel))
                    .put("remove", json(plan.removeFromModel)).put("retitle", json(plan.retitleModel)).toString());
        }
        List<String[]> calls = new ArrayList<>();
        for (Entry entry : plan.addToRunner) {
            // The phone's own calls: shipping's saveFavorite reads its folder as text a person typed,
            // and its removals and moves take every favorite with one id.
            calls.add(new String[] {"phone.saveFavorite", new JSONArray().put(entry.url).put(entry.title)
                    .put(entry.folder == null ? JSONObject.NULL : entry.folder).toString()});
        }
        for (Entry entry : plan.removeFromRunner) {
            calls.add(new String[] {"phone.removeFavorite", new JSONArray().put(addresses.get(entry.url)).toString()});
        }
        // A favorite both moved and renamed here goes in the merge below with its folder and name, as
        // one change: a move first would advance the runner's clock past the rename.
        Set<String> renaming = new HashSet<>();
        for (Entry entry : plan.renameInRunner) renaming.add(entry.url);
        for (Entry entry : plan.moveInRunner) {
            if (renaming.contains(entry.url)) continue;
            calls.add(new String[] {"phone.moveFavorite", new JSONArray().put(addresses.get(entry.url))
                    .put(entry.folder == null ? JSONObject.NULL : entry.folder).toString()});
        }
        // The runner has no call that renames a favorite: its merge takes the name with a newer clock,
        // as it would from another device. The runner keeps dates, so this is one too, and newer than
        // the runner's copy even if that clock ran ahead.
        long renamedAt = mHost.wallClock();
        JSONArray renamed = new JSONArray();
        for (Entry entry : plan.renameInRunner) {
            JSONObject item = items.get(entry.url);
            if (item == null) continue;
            renamed.put(new JSONObject(item.toString()).put("title", entry.title)
                    .put("folder", entry.folder == null ? JSONObject.NULL : entry.folder)
                    .put("updatedAt", Math.max(renamedAt, item.optLong("updatedAt") + 1)));
        }
        if (renamed.length() > 0) {
            calls.add(new String[] {"bookmarks.mergeFromSync", new JSONArray()
                    .put(new JSONObject().put("items", renamed).put("tombstones", new JSONArray())).toString()});
        }
        calls.add(new String[] {"runner.flush", "[]"});
        run(calls, 0, confirmed -> {
            if (!confirmed) {
                finish();
                return;
            }
            mHeldFolders.keySet().retainAll(mFresh.keySet());
            mHeldTitles.keySet().retainAll(mFresh.keySet());
            mHeldFolders.putAll(plan.agreed);
            mHeldTitles.putAll(plan.agreedTitles);
            hold(plan.addToRunner);
            plan.agreed.keySet().retainAll(plan.seen);
            plan.agreedTitles.keySet().retainAll(plan.seen);
            // Written after this pass's changes reached the model, so a favorite it added there isn't
            // newer than the pass.
            mHost.prefs().edit().putStringSet(SEEN_FAVORITES, plan.seen)
                    .putString(AGREED_FOLDERS, new JSONObject(plan.agreed).toString())
                    .putString(AGREED_TITLES, new JSONObject(plan.agreedTitles).toString())
                    .putString(UNSAVED_FAVORITES, unsaved(plan.seen))
                    .putLong(LAST_PASS, mHost.wallClock()).apply();
            // A merge isn't a change the runner uploads by itself, so a rename goes out now.
            if (renamed.length() > 0) mHost.call("sync.syncNow", "[[\"bookmarks\"]]", reply -> {});
            folders();
        });
    }

    /**
     * The order inside each folder, and the folders that hold nothing: the runner compares the two
     * sides and says what to change here (shims/favorites-mirror.js). Only once both hold the same
     * favorites, and only after the account's own folders have come down once. Whatever goes wrong
     * here is tried again by a later pass and never holds the settings up.
     */
    private void folders() {
        String described = mSynced ? mHost.foldersDescribe() : null;
        if (described == null) {
            settings();
            return;
        }
        mHost.call("favorites.mirror", "[" + described + "]", reply -> {
            JSONObject outer = parse(reply);
            JSONObject answer = outer != null && outer.optBoolean("ok") ? outer.optJSONObject("value") : null;
            // No token: nothing to change. Not all of it done: a later pass asks again.
            if (answer == null || answer.isNull("token") || !mHost.foldersApply(described, answer.toString())) {
                settings();
                return;
            }
            mHost.call("favorites.mirrored", "[" + answer.optInt("token") + "]", confirmed -> settings());
        });
    }

    private static boolean holds(List<Entry> entries, String url) {
        for (Entry entry : entries) {
            if (entry.url.equals(url)) return true;
        }
        return false;
    }

    /** What to store once `seen` is, or null when Sync was turned off meanwhile. */
    private @Nullable String unsaved(Set<String> seen) {
        if (mUnsaved == null) return null;
        mUnsaved.mArrived.removeAll(seen);
        return mUnsaved.write();
    }

    private void expireUnsaved() {
        if (mUnsaved == null) return;
        mUnsaved.expire(mHost.now());
        mHost.prefs().edit().putString(UNSAVED_FAVORITES, mUnsaved.write()).apply();
    }

    private void hold(List<Entry> entries) {
        for (Entry entry : entries) {
            mHeldFolders.put(entry.url, entry.folder == null ? "" : entry.folder);
            mHeldTitles.put(entry.url, entry.title);
        }
    }

    private Map<String, String> agreed(String key) {
        Map<String, String> out = new HashMap<>();
        String raw = mHost.prefs().getString(key, null);
        if (raw == null) return out;
        try {
            JSONObject saved = new JSONObject(raw);
            for (Iterator<String> keys = saved.keys(); keys.hasNext(); ) {
                String url = keys.next();
                out.put(url, saved.optString(url));
            }
        } catch (JSONException e) {
            // Nothing agreed yet: the runner's folders and names stand for one pass.
        }
        return out;
    }

    /** The calls in order, stopping at the first the runner refuses. */
    private void run(List<String[]> calls, int index, Callback<Boolean> done) {
        if (index == calls.size()) {
            done.onResult(true);
            return;
        }
        String[] call = calls.get(index);
        mHost.call(call[0], call[1], reply -> {
            if (ok(reply)) run(calls, index + 1, done);
            else done.onResult(false);
        });
    }

    private static JSONArray json(List<Entry> entries) throws JSONException {
        JSONArray out = new JSONArray();
        for (Entry entry : entries) {
            out.put(new JSONObject().put("url", entry.url).put("title", entry.title)
                    .put("folder", entry.folder == null ? JSONObject.NULL : entry.folder));
        }
        return out;
    }

    private Map<String, String> local() {
        Map<String, String> out = new HashMap<>();
        SettingsStore store = new SettingsStore(mHost.prefs());
        out.put("theme", store.theme());
        out.put("visualTheme", store.visualTheme());
        out.put("searchEngine", store.searchEngine());
        out.put("adblockEnabled", String.valueOf(mHost.blockingEnabled()));
        return out;
    }

    private void settings() {
        // Before the first pull the runner can't hold what the account's devices chose, and a phone
        // setting published now would carry a newer clock than theirs and replace them.
        if (!mSynced) {
            // Nothing else is sure to start a pass once that pull has landed, so ask again for about
            // a minute. A pass anything else starts (the app coming to the front) begins the wait anew.
            if (!mWaitPass) mWaits = 0;
            mWaitPass = false;
            if (!mWaiting && mWaits < FIRST_SYNC_TRIES) {
                mWaiting = true;
                mWaits++;
                mHost.later(() -> {
                    mWaiting = false;
                    mWaitPass = true;
                    reconcile();
                }, FIRST_SYNC_MILLIS);
            }
            finish();
            return;
        }
        mWaitPass = false;
        // The export carries a clock for each setting some device set. The runner's own defaults have
        // none, and settings.getSettings can't tell the two apart.
        mHost.call("settings.exportForSync", "[]", reply -> {
            JSONObject outer = parse(reply);
            JSONObject export = outer != null && outer.optBoolean("ok") ? outer.optJSONObject("value") : null;
            if (export == null) {
                finish();
                return;
            }
            JSONObject runner = export.optJSONObject("values");
            if (runner == null) {
                finish();
                return;
            }
            JSONObject clocks = export.optJSONObject("meta");
            Set<String> chosen = new HashSet<>();
            if (clocks != null) {
                for (Iterator<String> keys = clocks.keys(); keys.hasNext();) {
                    String key = keys.next();
                    if (clocks.optDouble(key, 0) > 0) chosen.add(key);
                }
            }
            Map<String, String> theirs = new HashMap<>();
            if (runner.has("visualTheme")) {
                JSONObject ties = export.optJSONObject("tieBreakers");
                theirs.put("visualTheme", SyncedSettings.resolvedScheme(runner.optString("visualTheme"),
                        ties == null ? "" : ties.optString("visualTheme")));
            }
            theirs.put("theme", runner.optString("theme"));
            theirs.put("adblockEnabled", String.valueOf(runner.optBoolean("adblockEnabled", true)));
            if (runner.has("searchEngine")) theirs.put("searchEngine", runner.optString("searchEngine"));
            Map<String, String> seen = new HashMap<>();
            String engine = mHost.prefs().getString(SEEN_SEARCH_ENGINE, null);
            if (engine != null) seen.put("searchEngine", engine);
            String scheme = mHost.prefs().getString(SEEN_SCHEME, null);
            if (scheme != null) seen.put("visualTheme", scheme);
            String theme = mHost.prefs().getString(SEEN_THEME, null);
            String blocking = mHost.prefs().getString(SEEN_BLOCKING, null);
            if (theme != null) seen.put("theme", theme);
            if (blocking != null) seen.put("adblockEnabled", blocking);
            Map<String, String> mine = local();
            SyncedSettings.Plan plan = SyncedSettings.plan(mine, theirs, seen, chosen);
            // What both sides hold once this pass lands: the runner's value where the phone took it,
            // the phone's as it was planned with everywhere else. Not a later read of the phone: a
            // setting changed while the runner saves hasn't gone out, and written down as agreed it
            // would read next time as the runner's older value being the new one.
            Map<String, String> agreed = new HashMap<>(mine);
            agreed.putAll(plan.apply);
            String nextScheme = plan.apply.get("visualTheme");
            if (nextScheme != null) new SettingsStore(mHost.prefs()).setVisualTheme(nextScheme);
            String nextTheme = plan.apply.get("theme");
            if (nextTheme != null) {
                new SettingsStore(mHost.prefs()).setTheme(nextTheme);
            }
            String nextEngine = plan.apply.get("searchEngine");
            if (nextEngine != null) new SettingsStore(mHost.prefs()).setSearchEngine(nextEngine);
            String nextBlocking = plan.apply.get("adblockEnabled");
            if (nextBlocking != null) mHost.setBlockingEnabled(Boolean.parseBoolean(nextBlocking));
            List<String[]> calls = new ArrayList<>();
            try {
                if (!plan.publish.isEmpty()) calls.add(new String[] {"settings.setSettings", patch(plan).toString()});
            } catch (JSONException e) {
                finish();
                return;
            }
            calls.add(new String[] {"runner.flush", "[]"});
            run(calls, 0, confirmed -> {
                if (confirmed) {
                    mHost.prefs().edit().putString(SEEN_THEME, agreed.get("theme"))
                            .putString(SEEN_SCHEME, agreed.get("visualTheme"))
                            .putString(SEEN_BLOCKING, agreed.get("adblockEnabled"))
                            .putString(SEEN_SEARCH_ENGINE, agreed.get("searchEngine")).apply();
                }
                finish();
            });
        });
    }

    private static JSONArray patch(SyncedSettings.Plan plan) throws JSONException {
        JSONObject patch = new JSONObject();
        String scheme = plan.publish.get("visualTheme");
        if (scheme != null) patch.put("visualTheme", scheme);
        String theme = plan.publish.get("theme");
        if (theme != null) patch.put("theme", theme);
        String blocking = plan.publish.get("adblockEnabled");
        if (blocking != null) patch.put("adblockEnabled", Boolean.parseBoolean(blocking));
        String engine = plan.publish.get("searchEngine");
        if (engine != null) patch.put("searchEngine", engine);
        return new JSONArray().put(patch);
    }

    /**
     * What this run of the app changed in Favorites in the last few seconds, here or for Sync, and when.
     * Chromium saves its bookmarks a few seconds after a change; by then both sides have agreed on it.
     * If the app ends first, the next launch finds Chromium as it was before, which would read as this
     * phone's newer word: a favorite removed would be published again, one saved removed from the
     * account, and one renamed or moved given its old name or folder everywhere. An edit a person makes
     * after such an end and before the next run's first pass can't be told from that.
     */
    private static final class Unsaved {
        /** New in Chromium. */
        private final Map<String, Long> mSaved = new TreeMap<>();
        /** Came from the runner and isn't in `seen` yet: kept until it is, however long that takes. */
        private final Set<String> mArrived = new TreeSet<>();
        /** Removed, wherever that was done. */
        private final Map<String, Long> mRemoved = new TreeMap<>();
        /** The folders ("" for none) and names an address had here before each change. */
        private final Map<String, Map<String, Long>> mFolders = new TreeMap<>();
        private final Map<String, Map<String, Long>> mTitles = new TreeMap<>();

        /** Makes what Chromium lost read as the runner's to put right. */
        void undo(List<Entry> mine, Set<String> seen, Set<String> arrived, Map<String, String> agreedFolders,
                Map<String, String> agreedTitles) {
            Set<String> held = new HashSet<>();
            for (Entry entry : mine) {
                held.add(entry.url);
                if (entry.blocked) continue;
                for (String was : mFolders.getOrDefault(entry.url, Map.of()).keySet()) {
                    if (SyncedFavorites.sameFolder(was, SyncedFavorites.folderKey(entry.folder))) agreedFolders.remove(entry.url);
                }
                for (String was : mTitles.getOrDefault(entry.url, Map.of()).keySet()) {
                    if (SyncedFavorites.sameTitle(was, entry.title)) agreedTitles.remove(entry.url);
                }
            }
            for (String url : mSaved.keySet()) {
                if (!held.contains(url)) seen.remove(url);
            }
            arrived.addAll(mRemoved.keySet());
            arrived.addAll(mArrived);
        }

        /** Whether this pass changed anything. */
        boolean add(SyncedFavorites.Plan plan, List<Entry> mine, List<Entry> theirs, Map<String, String> agreedFolders,
                Map<String, String> agreedTitles, long now) {
            // An address either side still holds is nobody's removal.
            Set<String> held = new HashSet<>();
            for (Entry entry : mine) held.add(entry.url);
            for (Entry entry : theirs) held.add(entry.url);
            mRemoved.keySet().removeAll(held);
            mArrived.retainAll(held);
            for (List<Entry> removed : List.of(plan.removeFromModel, plan.removeFromRunner)) {
                for (Entry entry : removed) {
                    mRemoved.put(entry.url, now);
                    mSaved.remove(entry.url);
                    mArrived.remove(entry.url);
                    // Saved again in another folder or by another name, it can be back as it was.
                    had(mFolders, entry.url, SyncedFavorites.folderKey(entry.folder), now);
                    had(mTitles, entry.url, entry.title, now);
                }
            }
            for (List<Entry> saved : List.of(plan.addToModel, plan.addToRunner)) {
                for (Entry entry : saved) mSaved.put(entry.url, now);
            }
            for (Entry entry : plan.addToModel) mArrived.add(entry.url);
            for (Entry entry : plan.addToRunner) mArrived.remove(entry.url);
            Map<String, Entry> before = new HashMap<>();
            for (Entry entry : mine) before.put(entry.url, entry);
            for (Entry entry : plan.retitleModel) {
                Entry was = before.get(entry.url);
                if (was == null) continue;
                String folder = SyncedFavorites.folderKey(was.folder);
                if (!SyncedFavorites.sameFolder(folder, SyncedFavorites.folderKey(entry.folder))) had(mFolders, entry.url, folder, now);
                if (!SyncedFavorites.sameTitle(was.title, entry.title)) had(mTitles, entry.url, was.title, now);
            }
            for (Entry entry : plan.moveInRunner) had(mFolders, entry.url, agreedFolders.get(entry.url), now);
            for (Entry entry : plan.renameInRunner) had(mTitles, entry.url, agreedTitles.get(entry.url), now);
            return !plan.isEmpty();
        }

        private static void had(Map<String, Map<String, Long>> values, String url, @Nullable String value, long now) {
            if (value != null) values.computeIfAbsent(url, key -> new TreeMap<>()).put(value, now);
        }

        /** Chromium has surely saved what is older than this. */
        void expire(long now) {
            mSaved.values().removeIf(at -> now - at >= SETTLE_MILLIS);
            mRemoved.values().removeIf(at -> now - at >= SETTLE_MILLIS);
            for (Map<String, Map<String, Long>> values : List.of(mFolders, mTitles)) {
                for (Map<String, Long> each : values.values()) each.values().removeIf(at -> now - at >= SETTLE_MILLIS);
                values.values().removeIf(Map::isEmpty);
            }
        }

        // The times stay behind: they count from boot, and the next run reads this once.
        String write() {
            Map<String, Object> out = new HashMap<>();
            out.put("saved", new JSONArray(mSaved.keySet()));
            out.put("removed", new JSONArray(mRemoved.keySet()));
            out.put("arrived", new JSONArray(mArrived));
            out.put("folders", json(mFolders));
            out.put("titles", json(mTitles));
            return new JSONObject(out).toString();
        }

        private static JSONObject json(Map<String, Map<String, Long>> values) {
            Map<String, Object> out = new HashMap<>();
            for (Map.Entry<String, Map<String, Long>> each : values.entrySet()) {
                out.put(each.getKey(), new JSONArray(each.getValue().keySet()));
            }
            return new JSONObject(out);
        }

        static Unsaved read(@Nullable String text) {
            Unsaved out = new Unsaved();
            JSONObject from = text == null ? null : parse(text);
            if (from == null) return out;
            strings(from.optJSONArray("saved"), out.mSaved);
            strings(from.optJSONArray("removed"), out.mRemoved);
            Map<String, Long> arrived = new HashMap<>();
            strings(from.optJSONArray("arrived"), arrived);
            out.mArrived.addAll(arrived.keySet());
            byUrl(from.optJSONObject("folders"), out.mFolders);
            byUrl(from.optJSONObject("titles"), out.mTitles);
            return out;
        }

        private static void strings(@Nullable JSONArray from, Map<String, Long> into) {
            for (int i = 0; from != null && i < from.length(); i++) into.put(from.optString(i), 0L);
        }

        private static void byUrl(@Nullable JSONObject from, Map<String, Map<String, Long>> into) {
            if (from == null) return;
            for (Iterator<String> keys = from.keys(); keys.hasNext();) {
                String url = keys.next();
                strings(from.optJSONArray(url), into.computeIfAbsent(url, key -> new TreeMap<>()));
            }
        }
    }
}
