// Copyright 2026 Bananify Creative. MIT; see LICENSE.

package org.chromium.blanc.sync;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import android.content.SharedPreferences;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;
import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.annotation.Config;

import org.chromium.base.Callback;
import org.chromium.base.test.BaseRobolectricTestRunner;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

@RunWith(BaseRobolectricTestRunner.class)
@Config(manifest = Config.NONE)
public class ProfileSyncTest implements ProfileSync.Host {
    private static final String ON = "{\"ok\":true,\"value\":{\"enabled\":true,\"lastSyncedAt\":1797000000000}}";
    private final Map<String, String> mReplies = new HashMap<>();
    private final List<String> mCalls = new ArrayList<>();
    private final Map<String, String> mArgs = new HashMap<>();
    private final List<String> mApplied = new ArrayList<>();
    /** What happens on the phone while the runner works on a call, before it answers. */
    private final Map<String, Runnable> mDuring = new HashMap<>();
    private boolean mBlocking = true;
    private String mModel = "[]";
    private static final String FOLDERS = "{\"run\":\"run\",\"root\":\"root\",\"folders\":[]}";
    private final List<String> mFoldersApplied = new ArrayList<>();
    private boolean mFoldersDone = true;
    private final List<Boolean> mSchedules = new ArrayList<>();
    private final List<Runnable> mLater = new ArrayList<>();
    private long mNow;
    // A real date (December 2026), as the runner and Chromium's bookmarks keep them; mNow counts from boot.
    private long mWall = 1_797_000_000_000L;
    private SharedPreferences mPrefs;

    @Before
    public void setUp() {
        mPrefs = RuntimeEnvironment.getApplication().getSharedPreferences("test", 0);
        mPrefs.edit().clear().commit();
        mReplies.put("sync.status", ON);
        mReplies.put("bookmarks.listBookmarks", "{\"ok\":true,\"value\":[]}");
        runnerSettings("{\"theme\":\"system\",\"adblockEnabled\":true}", "{}");
    }

    /** What the runner holds, and the clock of each setting some device set (its defaults have none). */
    private void runnerSettings(String values, String clocks) {
        mReplies.put("settings.exportForSync",
                "{\"ok\":true,\"value\":{\"values\":" + values + ",\"meta\":" + clocks + ",\"tieBreakers\":{}}}");
    }

    @Override
    public void call(String method, String args, Callback<String> done) {
        mCalls.add(method);
        mArgs.put(method, args);
        Runnable during = mDuring.remove(method);
        if (during != null) during.run();
        done.onResult(mReplies.getOrDefault(method, "{\"ok\":true,\"value\":null}"));
    }

    @Override public String favoritesList() { return mModel; }
    @Override public void favoritesApply(String plan) { mApplied.add(plan); }
    @Override public String foldersDescribe() { return FOLDERS; }
    @Override
    public boolean foldersApply(String described, String answer) {
        assertEquals(FOLDERS, described);
        mFoldersApplied.add(answer);
        return mFoldersDone;
    }
    @Override public boolean blockingEnabled() { return mBlocking; }
    @Override public void setBlockingEnabled(boolean on) { mBlocking = on; }
    @Override public SharedPreferences prefs() { return mPrefs; }
    @Override public void schedule(boolean on) { mSchedules.add(on); }
    @Override public long now() { return mNow; }
    @Override public long wallClock() { return mWall; }
    @Override public void later(Runnable run, long millis) { mLater.add(run); }

    @Override
    public String canonicalUrls(String urls) {
        try {
            JSONArray in = new JSONArray(urls);
            JSONArray out = new JSONArray();
            for (int i = 0; i < in.length(); i++) {
                String url = in.getString(i);
                // Chromium writes an address its own way: "a/" here stands for "a" with its slash added.
                out.put(url.equals("bad") ? "" : url.endsWith("/") ? url.substring(0, url.length() - 1) : url);
            }
            return out.toString();
        } catch (JSONException e) {
            throw new AssertionError(e);
        }
    }

    private void seen(String... urls) {
        mPrefs.edit().putStringSet(ProfileSync.SEEN_FAVORITES, new HashSet<>(List.of(urls))).commit();
    }

    private Set<String> seen() {
        return mPrefs.getStringSet(ProfileSync.SEEN_FAVORITES, Set.of());
    }

    private static String favorite(String url) {
        return "{\"id\":\"" + url + "\",\"url\":\"" + url + "\",\"title\":\"" + url + "\",\"folder\":null}";
    }

    private void reconcile() {
        new ProfileSync(this).reconcile();
    }

    @Test
    public void anOldChampagneRevisionDoesNotUndoAReselection() {
        runnerSettings("{\"theme\":\"system\",\"visualTheme\":\"champagne\"}", "{\"visualTheme\":12}");
        reconcile();
        assertEquals("golden", mPrefs.getString("blanc.sync.visualTheme.seen", null));
        assertFalse(mCalls.contains("settings.setSettings"));
        mPrefs.edit().putString("blanc.visual_theme", "champagne").commit();
        reconcile();
        assertTrue(mArgs.get("settings.setSettings").contains("\"visualTheme\":\"champagne\""));
        assertEquals("champagne", mPrefs.getString("blanc.sync.visualTheme.seen", null));
        mReplies.put("settings.exportForSync",
                "{\"ok\":true,\"value\":{\"values\":{\"theme\":\"system\",\"visualTheme\":\"champagne\"},"
                + "\"meta\":{\"visualTheme\":13},\"tieBreakers\":{\"visualTheme\":\"v2:new\"}}}");
        mCalls.clear();
        reconcile();
        assertFalse(mCalls.contains("settings.setSettings"));
        assertEquals("champagne", mPrefs.getString("blanc.visual_theme", null));
    }

    @Test
    public void aRefusedSaveNeverReadsAsARemoval() {
        mModel = "[" + favorite("a") + "]";
        mReplies.put("phone.saveFavorite", "{\"ok\":false,\"error\":\"ended\"}");
        reconcile();
        assertTrue(seen().isEmpty());
        mReplies.remove("phone.saveFavorite");
        mCalls.clear();
        reconcile();
        assertTrue(mApplied.toString(), mApplied.isEmpty());
        assertTrue(mCalls.contains("phone.saveFavorite"));
    }

    @Test
    public void aSaveTheRunnerSilentlyDropsIsTriedAgainNotDeleted() {
        mModel = "[" + favorite("a") + "]";
        reconcile();
        reconcile();
        assertTrue(mApplied.toString(), mApplied.isEmpty());
    }

    @Test
    public void aFailedFlushKeepsWhatWasAgreed() {
        seen("a");
        mModel = "[" + favorite("a") + "," + favorite("b") + "]";
        mReplies.put("bookmarks.listBookmarks", "{\"ok\":true,\"value\":[" + favorite("a") + "," + favorite("b") + "]}");
        mReplies.put("runner.flush", "{\"ok\":false,\"error\":\"ended\"}");
        reconcile();
        assertEquals(Set.of("a"), seen());
    }

    @Test
    public void aRunnerThatDoesntAnswerLeavesWhatWasAgreed() {
        seen("a");
        mReplies.put("sync.status", "{\"ok\":false,\"error\":\"unavailable\"}");
        reconcile();
        assertEquals(Set.of("a"), seen());
    }

    @Test
    public void syncOffForgetsWhatWasAgreed() {
        seen("a");
        mReplies.put("sync.status", "{\"ok\":true,\"value\":{\"enabled\":false}}");
        reconcile();
        assertTrue(seen().isEmpty());
    }

    @Test
    public void aFailedRemovalIsTriedAgainNotBroughtBack() {
        seen("a");
        mReplies.put("bookmarks.listBookmarks", "{\"ok\":true,\"value\":[" + favorite("a") + "]}");
        mReplies.put("phone.removeFavorite", "{\"ok\":false,\"error\":\"ended\"}");
        reconcile();
        assertEquals(Set.of("a"), seen());
        mReplies.remove("phone.removeFavorite");
        mCalls.clear();
        reconcile();
        assertTrue(mCalls.contains("phone.removeFavorite"));
        assertTrue(mApplied.toString(), mApplied.isEmpty());
    }

    @Test
    public void anAddressChromiumCantHoldIsLeftInTheRunner() {
        seen("bad");
        mReplies.put("bookmarks.listBookmarks", "{\"ok\":true,\"value\":[" + favorite("bad") + "]}");
        reconcile();
        assertFalse(mCalls.contains("phone.removeFavorite"));
        assertTrue(mApplied.toString(), mApplied.isEmpty());
    }

    @Test
    public void aFailedPublishIsTriedAgain() {
        mPrefs.edit().putString("blanc.sync.theme.seen", "system").putString("blanc.sync.blocking.seen", "true")
                .putInt("ui_theme_setting", 2).commit();
        mReplies.put("settings.setSettings", "{\"ok\":false,\"error\":\"ended\"}");
        reconcile();
        assertEquals("system", mPrefs.getString("blanc.sync.theme.seen", null));
        assertEquals(2, mPrefs.getInt("ui_theme_setting", 0));
        mReplies.remove("settings.setSettings");
        mCalls.clear();
        reconcile();
        assertTrue(mCalls.contains("settings.setSettings"));
    }

    private static final String FOLDER_ANSWER =
            "{\"ok\":true,\"value\":{\"token\":7,\"create\":[\"Later\"],\"remove\":[],\"order\":[]}}";

    @Test
    public void foldersAreComparedOnceBothSidesHoldTheSameFavorites() {
        mModel = "[" + favorite("a") + "]";
        mReplies.put("favorites.mirror", FOLDER_ANSWER);
        reconcile();
        assertEquals("[" + FOLDERS + "]", mArgs.get("favorites.mirror"));
        assertTrue(mCalls.toString(), mCalls.indexOf("phone.saveFavorite") < mCalls.indexOf("favorites.mirror"));
        assertEquals(1, mFoldersApplied.size());
        assertTrue(mFoldersApplied.get(0), mFoldersApplied.get(0).contains("Later"));
        assertEquals("[7]", mArgs.get("favorites.mirrored"));
        assertTrue(mCalls.toString(), mCalls.indexOf("favorites.mirrored") < mCalls.indexOf("settings.exportForSync"));
    }

    @Test
    public void nothingToChangeInTheFoldersIsNotReported() {
        mReplies.put("favorites.mirror", "{\"ok\":true,\"value\":{\"token\":null,\"create\":[],\"remove\":[],\"order\":[]}}");
        reconcile();
        assertTrue(mFoldersApplied.isEmpty());
        assertFalse(mCalls.contains("favorites.mirrored"));
        assertTrue(mCalls.contains("settings.exportForSync"));
    }

    @Test
    public void anAnswerNotCarriedOutInFullIsNotReported() {
        mReplies.put("favorites.mirror", FOLDER_ANSWER);
        mFoldersDone = false;
        reconcile();
        assertFalse(mCalls.contains("favorites.mirrored"));
        assertTrue(mCalls.contains("settings.exportForSync"));
    }

    @Test
    public void foldersTheRunnerCantCompareDontHoldTheSettingsUp() {
        mReplies.put("favorites.mirror", "{\"ok\":false,\"error\":\"ended\"}");
        reconcile();
        assertTrue(mFoldersApplied.isEmpty());
        assertTrue(mCalls.contains("settings.exportForSync"));
    }

    // Until the account's folders have come down once, this phone's would read as the newer word.
    @Test
    public void foldersWaitForTheFirstSync() {
        mReplies.put("sync.status", "{\"ok\":true,\"value\":{\"enabled\":true,\"lastSyncedAt\":0}}");
        reconcile();
        assertFalse(mCalls.contains("favorites.mirror"));
    }

    @Test
    public void favoritesTheRunnerRefusedLeaveTheFoldersForLater() {
        mModel = "[" + favorite("a") + "]";
        mReplies.put("phone.saveFavorite", "{\"ok\":false,\"error\":\"ended\"}");
        reconcile();
        assertFalse(mCalls.contains("favorites.mirror"));
    }

    private void engineOnTheRunner(String engine) {
        runnerSettings("{\"theme\":\"system\",\"adblockEnabled\":true,\"searchEngine\":\"" + engine + "\"}",
                "{\"searchEngine\":1796000000000}");
    }

    // Blanc for Android 1.1.0: turning Sync on put the runner's defaults over the phone's theme and
    // search engine. The runner starts with shipping's defaults, which no device chose.
    @Test
    public void turningSyncOnKeepsThePhonesSettings() {
        mPrefs.edit().putInt("ui_theme_setting", 2).putString("blanc.search_engine", "kagi").commit();
        runnerSettings("{\"theme\":\"system\",\"adblockEnabled\":true,\"searchEngine\":\"duckduckgo\"}", "{}");
        reconcile();
        assertEquals(2, mPrefs.getInt("ui_theme_setting", 0));
        assertEquals("kagi", mPrefs.getString("blanc.search_engine", null));
        String published = mArgs.get("settings.setSettings");
        assertTrue(published, published != null && published.contains("\"theme\":\"dark\"")
                && published.contains("\"searchEngine\":\"kagi\""));
        assertEquals("dark", mPrefs.getString("blanc.sync.theme.seen", null));
    }

    @Test
    public void aSettingAnotherDeviceChoseStillComesToThePhoneAtTurnOn() {
        mPrefs.edit().putInt("ui_theme_setting", 1).commit();
        runnerSettings("{\"theme\":\"dark\",\"adblockEnabled\":true}", "{\"theme\":1796000000000}");
        reconcile();
        assertEquals(2, mPrefs.getInt("ui_theme_setting", 0));
        assertFalse(mCalls.contains("settings.setSettings"));
    }

    // Until the first pull lands the runner can't yet hold what the account's devices chose, and a
    // setting published now would carry a newer clock than theirs.
    @Test
    public void settingsWaitForTheFirstSync() {
        mReplies.put("sync.status", "{\"ok\":true,\"value\":{\"enabled\":true,\"lastSyncedAt\":0}}");
        mPrefs.edit().putInt("ui_theme_setting", 2).commit();
        reconcile();
        assertFalse(mCalls.contains("settings.exportForSync"));
        assertFalse(mCalls.contains("settings.setSettings"));
        assertEquals(2, mPrefs.getInt("ui_theme_setting", 0));
        assertEquals(null, mPrefs.getString("blanc.sync.theme.seen", null));
    }

    // Nothing else is sure to start a pass once the first sync has landed, so the wait asks again.
    @Test
    public void settingsFollowOnceTheFirstSyncLands() {
        mReplies.put("sync.status", "{\"ok\":true,\"value\":{\"enabled\":true,\"lastSyncedAt\":0}}");
        mPrefs.edit().putInt("ui_theme_setting", 2).commit();
        ProfileSync profile = new ProfileSync(this);
        profile.reconcile();
        assertEquals(1, mLater.size());
        mReplies.put("sync.status", ON);
        mLater.remove(0).run();
        assertTrue(mCalls.contains("settings.setSettings"));
        assertTrue(mLater.isEmpty());
    }

    @Test
    public void aPhoneThatNeverSyncsStopsAsking() {
        mReplies.put("sync.status", "{\"ok\":true,\"value\":{\"enabled\":true,\"lastSyncedAt\":0}}");
        ProfileSync profile = new ProfileSync(this);
        profile.reconcile();
        int asked = 0;
        while (!mLater.isEmpty() && asked < 100) {
            mLater.remove(0).run();
            asked++;
        }
        assertTrue(String.valueOf(asked), asked > 0 && asked < 100);
        // Any later pass (the app coming to the front, a favorite) starts the wait again.
        profile.reconcile();
        assertEquals(1, mLater.size());
    }

    // The runner keeps its settings through Sync being off, so what the two last agreed has to be
    // kept too: a setting changed meanwhile is the phone's newer word, not a difference to undo.
    @Test
    public void aSettingChangedWhileSyncWasOffIsKeptWhenItIsTurnedOnAgain() {
        mPrefs.edit().putString("blanc.sync.theme.seen", "light").putString("blanc.sync.blocking.seen", "true")
                .putString("blanc.sync.searchEngine.seen", "duckduckgo").putInt("ui_theme_setting", 1).commit();
        seen("a");
        mReplies.put("sync.status", "{\"ok\":true,\"value\":{\"enabled\":false}}");
        reconcile();
        assertTrue(seen().isEmpty());
        assertEquals("light", mPrefs.getString("blanc.sync.theme.seen", null));
        mPrefs.edit().putInt("ui_theme_setting", 2).commit();
        mReplies.put("sync.status", ON);
        runnerSettings("{\"theme\":\"light\",\"adblockEnabled\":true,\"searchEngine\":\"duckduckgo\"}",
                "{\"theme\":1796000000000}");
        mCalls.clear();
        reconcile();
        assertEquals(2, mPrefs.getInt("ui_theme_setting", 0));
        assertTrue(mCalls.contains("settings.setSettings"));
    }

    @Test
    public void aSyncedSearchEngineIsAppliedToThePhone() {
        engineOnTheRunner("kagi");
        reconcile();
        assertEquals("kagi", mPrefs.getString("blanc.search_engine", null));
    }

    @Test
    public void aSyncedCustomEngineIsNeitherAppliedNorRepublished() {
        engineOnTheRunner("custom");
        reconcile();
        assertEquals(null, mPrefs.getString("blanc.search_engine", null));
        assertFalse(mCalls.contains("settings.setSettings"));
        mPrefs.edit().putString("blanc.search_engine", "kagi").commit();
        mCalls.clear();
        reconcile();
        assertFalse(mCalls.contains("settings.setSettings"));
    }

    @Test
    public void aLocalEngineChangeIsPublishedOnce() {
        mPrefs.edit().putString("blanc.search_engine", "brave").putString("blanc.sync.searchEngine.seen", "duckduckgo")
                .putString("blanc.sync.theme.seen", "system").putString("blanc.sync.blocking.seen", "true").commit();
        engineOnTheRunner("duckduckgo");
        reconcile();
        assertTrue(mCalls.contains("settings.setSettings"));
        assertEquals("brave", mPrefs.getString("blanc.sync.searchEngine.seen", null));
        engineOnTheRunner("brave");
        mCalls.clear();
        reconcile();
        assertFalse(mCalls.contains("settings.setSettings"));
    }

    // What both sides agree on is what the pass planned with. A setting changed while the runner was
    // saving used to be written down as agreed though it never went out, and the next pass put the
    // runner's older value back over it.

    private void agreedOnSettings(String theme, String blocking, String engine) {
        mPrefs.edit().putString("blanc.sync.theme.seen", theme).putString("blanc.sync.blocking.seen", blocking)
                .putString("blanc.sync.searchEngine.seen", engine).commit();
    }

    @Test
    public void aThemeChangedWhileTheLastOneWasGoingOutIsKeptAndPublishedNext() {
        agreedOnSettings("system", "true", "duckduckgo");
        mPrefs.edit().putInt("ui_theme_setting", 2).commit();
        runnerSettings("{\"theme\":\"system\",\"adblockEnabled\":true,\"searchEngine\":\"duckduckgo\"}", "{}");
        mDuring.put("settings.setSettings", () -> mPrefs.edit().putInt("ui_theme_setting", 1).commit());
        reconcile();
        assertTrue(mArgs.get("settings.setSettings"), mArgs.get("settings.setSettings").contains("\"theme\":\"dark\""));
        assertEquals("what went out, not what the phone holds now", "dark", mPrefs.getString("blanc.sync.theme.seen", null));
        // The runner took dark. The phone's light is newer and goes out; dark doesn't come back.
        runnerSettings("{\"theme\":\"dark\",\"adblockEnabled\":true,\"searchEngine\":\"duckduckgo\"}",
                "{\"theme\":1797000000000}");
        mCalls.clear();
        reconcile();
        assertEquals(1, mPrefs.getInt("ui_theme_setting", 0));
        assertTrue(mCalls.toString(), mCalls.contains("settings.setSettings"));
        assertTrue(mArgs.get("settings.setSettings"), mArgs.get("settings.setSettings").contains("\"theme\":\"light\""));
        assertEquals("light", mPrefs.getString("blanc.sync.theme.seen", null));
    }

    @Test
    public void aSettingChangedWhileAnotherDevicesWasBeingSavedIsPublishedNext() {
        agreedOnSettings("system", "true", "duckduckgo");
        runnerSettings("{\"theme\":\"system\",\"adblockEnabled\":false,\"searchEngine\":\"kagi\"}",
                "{\"adblockEnabled\":1796000000000,\"searchEngine\":1796000000000}");
        // The runner's blocking switch and engine come here; meanwhile the person picks Brave and
        // turns blocking back on.
        // (The favorites half of the pass saves first; this is the save after the settings are read.)
        mDuring.put("settings.exportForSync", () -> mDuring.put("runner.flush", () -> {
            mPrefs.edit().putString("blanc.search_engine", "brave").commit();
            mBlocking = true;
        }));
        reconcile();
        assertEquals("kagi", mPrefs.getString("blanc.sync.searchEngine.seen", null));
        assertEquals("false", mPrefs.getString("blanc.sync.blocking.seen", null));
        mCalls.clear();
        reconcile();
        assertEquals("brave", mPrefs.getString("blanc.search_engine", null));
        assertTrue(mBlocking);
        String published = mArgs.get("settings.setSettings");
        assertTrue(published, published != null && published.contains("\"searchEngine\":\"brave\"")
                && published.contains("\"adblockEnabled\":true"));
    }

    @Test
    public void backgroundSyncFollowsSyncOnceEachWay() {
        ProfileSync profile = new ProfileSync(this);
        profile.reconcile();
        profile.reconcile();
        assertEquals(List.of(true), mSchedules);
        mReplies.put("sync.status", "{\"ok\":true,\"value\":{\"enabled\":false}}");
        profile.reconcile();
        profile.reconcile();
        assertEquals(List.of(true, false), mSchedules);
    }

    @Test
    public void aNewLaunchSchedulesAgainBecauseAForceStopDropsTheJob() {
        new ProfileSync(this).reconcile();
        new ProfileSync(this).reconcile();
        assertEquals(List.of(true, true), mSchedules);
    }

    @Test
    public void aRunnerThatDoesntAnswerLeavesTheScheduleAlone() {
        mReplies.put("sync.status", "{\"ok\":false,\"error\":\"unavailable\"}");
        reconcile();
        assertTrue(mSchedules.isEmpty());
    }

    @Test
    public void anAddressJustAddedHereIsntAgreedUntilChromiumHasSavedIt() {
        mReplies.put("bookmarks.listBookmarks", "{\"ok\":true,\"value\":[" + favorite("a") + "]}");
        ProfileSync profile = new ProfileSync(this);
        profile.reconcile();
        assertEquals(1, mApplied.size());
        assertEquals(1, mLater.size());
        mModel = "[" + favorite("a") + "]";
        mNow = 1000;
        profile.reconcile();
        assertTrue("too soon", seen().isEmpty());
        mNow = ProfileSync.SETTLE_MILLIS + 1000;
        mLater.get(0).run();
        assertEquals(Set.of("a"), seen());
    }

    // A favorite that came from another device and was removed there seconds later isn't yet written
    // down as held by both, so it used to read as one saved on this phone and went out to every device
    // again.

    /** The favorite arrives from the runner and Chromium takes it; then the other device removes it. */
    private ProfileSync arrivedThenRemovedElsewhere() {
        mReplies.put("bookmarks.listBookmarks", "{\"ok\":true,\"value\":[" + held("a", "a", null, mWall) + "]}");
        ProfileSync profile = new ProfileSync(this);
        profile.reconcile();
        assertEquals(1, mApplied.size());
        mModel = "[" + held("a", "a", null, mWall) + "]";
        mReplies.put("bookmarks.listBookmarks", "{\"ok\":true,\"value\":[]}");
        mApplied.clear();
        mCalls.clear();
        return profile;
    }

    @Test
    public void aFavoriteRemovedElsewhereSecondsAfterItArrivedIsRemovedHere() {
        ProfileSync profile = arrivedThenRemovedElsewhere();
        mNow = 3000;
        mWall += 3000;
        profile.reconcile();
        assertFalse(mCalls.toString(), mCalls.contains("phone.saveFavorite"));
        assertEquals(1, mApplied.size());
        assertTrue(mApplied.toString(), mApplied.get(0).contains("\"remove\":[{"));
        assertTrue(seen().isEmpty());
    }

    @Test
    public void aFavoriteRemovedElsewhereIsRemovedHereAtThePassThatWouldHaveAgreedIt() {
        ProfileSync profile = arrivedThenRemovedElsewhere();
        mNow = ProfileSync.SETTLE_MILLIS + 1000;
        mWall += ProfileSync.SETTLE_MILLIS + 1000;
        mLater.get(0).run();
        assertFalse(mCalls.toString(), mCalls.contains("phone.saveFavorite"));
        assertTrue(mApplied.toString(), mApplied.toString().contains("\"remove\":[{"));
    }

    // Blanc can end before the pass that writes an arrival down as held by both, and the next launch
    // can be hours later, with the favorite deleted elsewhere in between.
    @Test
    public void afterARestartAFavoriteThatArrivedAndWasRemovedElsewhereIsRemovedNotPublished() {
        arrivedThenRemovedElsewhere();
        mNow = 3000;
        new ProfileSync(this).reconcile();
        assertFalse(mCalls.toString(), mCalls.contains("phone.saveFavorite"));
        assertTrue(mApplied.toString(), mApplied.toString().contains("\"remove\":[{"));
    }

    // Until a pass is confirmed nothing else says where it came from, however long that takes.
    @Test
    public void anArrivalIsRememberedUntilItIsWrittenDownAsHeldByBoth() {
        theRunnerHolds("a");
        ProfileSync profile = new ProfileSync(this);
        profile.reconcile();
        mModel = "[" + favorite("a") + "]";
        mNow = ProfileSync.SETTLE_MILLIS * 2;
        mReplies.put("runner.flush", "{\"ok\":false,\"error\":\"ended\"}");
        profile.reconcile();
        reconcile();
        mReplies.remove("runner.flush");
        mReplies.put("bookmarks.listBookmarks", NONE);
        mCalls.clear();
        mApplied.clear();
        reconcile();
        assertFalse(mCalls.toString(), mCalls.contains("phone.saveFavorite"));
        assertTrue(mApplied.toString(), mApplied.toString().contains("\"remove\":[{"));
    }

    @Test
    public void aFavoriteThatArrivedAndWasSavedHereAgainBeforeARestartIsPublished() {
        arrivedThenRemovedElsewhere();
        mNow = 3000;
        mWall += 3000;
        mModel = "[" + held("a", "a", null, mWall) + "]";
        new ProfileSync(this).reconcile();
        assertTrue(mCalls.toString(), mCalls.contains("phone.saveFavorite"));
        assertTrue(mApplied.toString(), mApplied.isEmpty());
    }

    @Test
    public void aFavoriteSavedHereAgainAfterItArrivedIsPublished() {
        ProfileSync profile = arrivedThenRemovedElsewhere();
        mNow = 3000;
        mWall += 3000;
        // Removed here and saved again: this phone's newer word, as after any pass.
        mModel = "[" + held("a", "a", null, mWall) + "]";
        profile.reconcile();
        assertTrue(mCalls.toString(), mCalls.contains("phone.saveFavorite"));
        assertTrue(mApplied.toString(), mApplied.isEmpty());
    }

    // Chromium saves its bookmarks a few seconds after a change. A favorite removed for Sync, or
    // removed here and told to the runner, was forgotten by then: if Blanc ended first, it was back at
    // the next launch, read as one saved on this phone, and went out to every device again.

    private static final String NONE = "{\"ok\":true,\"value\":[]}";

    private void theRunnerHolds(String url) {
        mReplies.put("bookmarks.listBookmarks", "{\"ok\":true,\"value\":[" + favorite(url) + "]}");
    }

    /** Both sides have dropped "a", and the pass after that has forgotten it was ever shared. */
    private ProfileSync removedForSync() {
        seen("a");
        mModel = "[" + favorite("a") + "]";
        ProfileSync profile = new ProfileSync(this);
        profile.reconcile();
        assertTrue(mApplied.toString(), mApplied.toString().contains("\"remove\":[{"));
        mModel = "[]";
        profile.reconcile();
        assertTrue(seen().isEmpty());
        mApplied.clear();
        mCalls.clear();
        return profile;
    }

    private void assertRemovedAgainNotPublished() {
        assertFalse(mCalls.toString(), mCalls.contains("phone.saveFavorite"));
        assertTrue(mApplied.toString(), mApplied.toString().contains("\"remove\":[{"));
    }

    @Test
    public void aRemovalChromiumNeverSavedIsDoneAgainNotPublished() {
        removedForSync();
        // Twice, for a phone that ends Blanc again just as fast.
        for (int launch = 0; launch < 2; launch++) {
            mApplied.clear();
            mModel = "[" + favorite("a") + "]";
            ProfileSync profile = new ProfileSync(this);
            profile.reconcile();
            assertRemovedAgainNotPublished();
            mModel = "[]";
            profile.reconcile();
        }
    }

    @Test
    public void aRemovalMadeHereThatChromiumNeverSavedIsDoneAgain() {
        seen("a");
        theRunnerHolds("a");
        ProfileSync profile = new ProfileSync(this);
        profile.reconcile();
        assertTrue(mCalls.contains("phone.removeFavorite"));
        mReplies.put("bookmarks.listBookmarks", NONE);
        profile.reconcile();
        mModel = "[" + favorite("a") + "]";
        reconcile();
        assertRemovedAgainNotPublished();
    }

    @Test
    public void aRemovalSecondsAfterTheFavoriteArrivedIsAlsoDoneAgain() {
        ProfileSync profile = arrivedThenRemovedElsewhere();
        mNow = 3000;
        mWall += 3000;
        profile.reconcile();
        String unsaved = mModel;
        mModel = "[]";
        profile.reconcile();
        mApplied.clear();
        mModel = unsaved;
        reconcile();
        assertRemovedAgainNotPublished();
    }

    // In the same run Chromium has the removal, saved or not, so a favorite that is back was put
    // back by a person, however the clocks read.
    @Test
    public void aFavoriteSavedHereAgainAfterItsRemovalIsPublished() {
        ProfileSync profile = removedForSync();
        mModel = "[" + favorite("a") + "]";
        profile.reconcile();
        assertTrue(mCalls.toString(), mCalls.contains("phone.saveFavorite"));
        assertTrue(mApplied.toString(), mApplied.isEmpty());
        // And it is nobody's removal any more, even if the runner hasn't taken it when Blanc ends.
        mCalls.clear();
        reconcile();
        assertTrue(mCalls.toString(), mCalls.contains("phone.saveFavorite"));
        assertTrue(mApplied.toString(), mApplied.isEmpty());
    }

    @Test
    public void aFavoriteSavedHereAfterARestartIsPublishedThoughItWasOnceRemoved() {
        removedForSync();
        mModel = "[" + held("a", "a", null, mWall + 1000) + "]";
        reconcile();
        assertTrue(mCalls.toString(), mCalls.contains("phone.saveFavorite"));
        assertTrue(mApplied.toString(), mApplied.isEmpty());
    }

    // Remembering a removal must never turn into removing the favorite from the account.
    @Test
    public void aFavoriteSavedElsewhereAgainIsKeptThoughChromiumLostItsRemoval() {
        removedForSync();
        mModel = "[" + favorite("a") + "]";
        theRunnerHolds("a");
        ProfileSync profile = new ProfileSync(this);
        profile.reconcile();
        profile.reconcile();
        assertFalse(mCalls.toString(), mCalls.contains("phone.removeFavorite"));
        assertTrue(mApplied.toString(), mApplied.isEmpty());
        assertEquals(Set.of("a"), seen());
    }

    @Test
    public void aFavoriteSavedElsewhereAgainAfterTheRemovalWasDoneAgainComesBackHere() {
        removedForSync();
        mModel = "[" + favorite("a") + "]";
        ProfileSync profile = new ProfileSync(this);
        profile.reconcile();
        assertRemovedAgainNotPublished();
        mModel = "[]";
        mApplied.clear();
        theRunnerHolds("a");
        profile.reconcile();
        assertFalse(mCalls.toString(), mCalls.contains("phone.removeFavorite"));
        assertTrue(mApplied.toString(), mApplied.toString().contains("\"add\":[{"));
    }

    @Test
    public void anUndoAfterTheLastPassIsPublishedThoughTheRemovalIsRemembered() {
        removedForSync();
        mModel = "[{\"url\":\"a\",\"title\":\"a\",\"folder\":null,\"addedAt\":5,\"restoredAt\":" + (mWall + 1000) + "}]";
        reconcile();
        assertTrue(mCalls.toString(), mCalls.contains("phone.saveFavorite"));
        assertTrue(mApplied.toString(), mApplied.isEmpty());
    }

    // The runner may answer nothing more before Blanc ends, so the memory can't wait for it.
    @Test
    public void aRemovalIsRememberedBeforeTheRunnerConfirmsAnything() {
        ProfileSync profile = arrivedThenRemovedElsewhere();
        String unsaved = mModel;
        mReplies.put("runner.flush", "{\"ok\":false,\"error\":\"ended\"}");
        profile.reconcile();
        mApplied.clear();
        mModel = unsaved;
        reconcile();
        assertRemovedAgainNotPublished();
    }

    @Test
    public void aRemovalChromiumSavedIsForgottenAtTheNextLaunch() {
        removedForSync();
        reconcile();
        mModel = "[" + favorite("a") + "]";
        reconcile();
        assertTrue(mCalls.toString(), mCalls.contains("phone.saveFavorite"));
        assertTrue(mApplied.toString(), mApplied.isEmpty());
    }

    @Test
    public void removalsAreForgottenWhenSyncIsTurnedOff() {
        removedForSync();
        mReplies.put("sync.status", "{\"ok\":true,\"value\":{\"enabled\":false}}");
        reconcile();
        mReplies.put("sync.status", ON);
        mModel = "[" + favorite("a") + "]";
        reconcile();
        assertTrue(mCalls.toString(), mCalls.contains("phone.saveFavorite"));
        assertTrue(mApplied.toString(), mApplied.isEmpty());
    }

    // The same few seconds for a favorite saved, renamed or moved: what Chromium still has at the next
    // launch is from before the change, and must not read as this phone's newer word.

    private static String named(String title, String folder) {
        return held("a", title, folder, 5);
    }

    private void bothHold(String title, String folder) {
        seen("a");
        mPrefs.edit().putString(ProfileSync.AGREED_FOLDERS, "{\"a\":\"" + (folder == null ? "" : folder) + "\"}")
                .putString(ProfileSync.AGREED_TITLES, "{\"a\":\"" + title + "\"}").commit();
        mModel = "[" + named(title, folder) + "]";
        mReplies.put("bookmarks.listBookmarks", "{\"ok\":true,\"value\":" + mModel + "}");
    }

    private void assertPutBackNotPublished(String title, String folder) throws JSONException {
        assertFalse(mCalls.toString(), mCalls.contains("bookmarks.mergeFromSync"));
        assertFalse(mCalls.toString(), mCalls.contains("phone.moveFavorite"));
        JSONObject changed = new JSONObject(mApplied.get(mApplied.size() - 1)).getJSONArray("retitle").getJSONObject(0);
        assertEquals(title, changed.getString("title"));
        assertEquals(folder, changed.isNull("folder") ? null : changed.getString("folder"));
    }

    /** Changed from Old in `from` to `title` in `to`, on one side; then Chromium loses it, twice. */
    private void changedThenLost(boolean here, String title, String from, String to) throws JSONException {
        bothHold("Old", from);
        String before = mModel;
        String after = "[" + named(title, to) + "]";
        if (here) mModel = after;
        else mReplies.put("bookmarks.listBookmarks", "{\"ok\":true,\"value\":" + after + "}");
        ProfileSync profile = new ProfileSync(this);
        profile.reconcile();
        mModel = after;
        mReplies.put("bookmarks.listBookmarks", "{\"ok\":true,\"value\":" + after + "}");
        profile.reconcile();
        for (int launch = 0; launch < 2; launch++) {
            mCalls.clear();
            mApplied.clear();
            mModel = before;
            profile = new ProfileSync(this);
            profile.reconcile();
            assertPutBackNotPublished(title, to);
            mModel = after;
            profile.reconcile();
        }
    }

    @Test
    public void aRenameElsewhereThatChromiumNeverSavedIsDoneAgain() throws JSONException {
        changedThenLost(false, "New", "work", "work");
    }

    @Test
    public void aMoveElsewhereThatChromiumNeverSavedIsDoneAgain() throws JSONException {
        changedThenLost(false, "Old", "work", null);
    }

    @Test
    public void aRenameHereThatChromiumNeverSavedIsDoneAgain() throws JSONException {
        changedThenLost(true, "New", null, null);
    }

    @Test
    public void aMoveHereThatChromiumNeverSavedIsDoneAgain() throws JSONException {
        changedThenLost(true, "Old", null, "work");
    }

    @Test
    public void aMoveAndRenameHereThatChromiumNeverSavedAreDoneAgain() throws JSONException {
        changedThenLost(true, "New", "home", "work");
    }

    // Chromium may have saved the first of two changes and lost the second.
    @Test
    public void theLastOfTwoRenamesIsTheOneDoneAgain() throws JSONException {
        bothHold("Old", null);
        ProfileSync profile = new ProfileSync(this);
        for (String title : List.of("Middle", "New")) {
            mReplies.put("bookmarks.listBookmarks", "{\"ok\":true,\"value\":[" + named(title, null) + "]}");
            profile.reconcile();
            mModel = "[" + named(title, null) + "]";
        }
        profile.reconcile();
        mCalls.clear();
        mModel = "[" + named("Middle", null) + "]";
        reconcile();
        assertPutBackNotPublished("New", null);
    }

    // Only the first pass after a launch looks back: from then on an old name is a person's choice.
    @Test
    public void aFavoriteGivenItsOldNameAndFolderAgainIsPublished() throws JSONException {
        bothHold("Old", "work");
        mReplies.put("bookmarks.listBookmarks", "{\"ok\":true,\"value\":[" + named("New", null) + "]}");
        reconcile();
        mModel = "[" + named("New", null) + "]";
        ProfileSync profile = new ProfileSync(this);
        profile.reconcile();
        mCalls.clear();
        mApplied.clear();
        mModel = "[" + named("Old", "work") + "]";
        profile.reconcile();
        JSONObject item = new JSONArray(mArgs.get("bookmarks.mergeFromSync")).getJSONObject(0).getJSONArray("items").getJSONObject(0);
        assertEquals("Old", item.getString("title"));
        assertEquals("work", item.getString("folder"));
        assertTrue(mApplied.toString(), mApplied.isEmpty());
    }

    @Test
    public void aRenameHereTheRunnerNeverHeardOfIsStillPublishedAfterARestart() {
        bothHold("Old", null);
        mReplies.put("bookmarks.listBookmarks", "{\"ok\":true,\"value\":[" + named("New", null) + "]}");
        reconcile();
        mCalls.clear();
        mModel = "[" + named("Mine", null) + "]";
        reconcile();
        assertTrue(mCalls.toString(), mCalls.contains("bookmarks.mergeFromSync"));
    }

    @Test
    public void aFavoriteSavedHereThatChromiumNeverSavedComesBackAndStaysInTheAccount() {
        mModel = "[" + favorite("a") + "]";
        ProfileSync profile = new ProfileSync(this);
        profile.reconcile();
        theRunnerHolds("a");
        profile.reconcile();
        assertEquals(Set.of("a"), seen());
        mCalls.clear();
        mModel = "[]";
        reconcile();
        assertFalse(mCalls.toString(), mCalls.contains("phone.removeFavorite"));
        assertTrue(mApplied.toString(), mApplied.toString().contains("\"add\":[{"));
    }

    @Test
    public void aFavoriteSavedHereAndRemovedElsewhereAfterARestartIsRemovedHere() {
        mModel = "[" + favorite("a") + "]";
        ProfileSync profile = new ProfileSync(this);
        profile.reconcile();
        theRunnerHolds("a");
        profile.reconcile();
        mReplies.put("bookmarks.listBookmarks", NONE);
        mCalls.clear();
        reconcile();
        assertRemovedAgainNotPublished();
    }

    @Test
    public void aFavoriteSavedAndDeletedHereStaysDeleted() {
        mModel = "[" + favorite("a") + "]";
        ProfileSync profile = new ProfileSync(this);
        profile.reconcile();
        theRunnerHolds("a");
        profile.reconcile();
        mModel = "[]";
        mReplies.put("phone.removeFavorite", "{\"ok\":false,\"error\":\"ended\"}");
        profile.reconcile();
        // Blanc ends before the runner has taken it.
        mReplies.remove("phone.removeFavorite");
        mCalls.clear();
        mApplied.clear();
        reconcile();
        assertTrue(mCalls.toString(), mCalls.contains("phone.removeFavorite"));
        assertTrue(mApplied.toString(), mApplied.isEmpty());
    }

    // Putting it back is no safer from the next end than the save was, and the runner may not have
    // confirmed the pass in between.
    @Test
    public void aFavoriteSavedHereThatChromiumLosesTwiceStaysInTheAccount() {
        mModel = "[" + favorite("a") + "]";
        ProfileSync profile = new ProfileSync(this);
        profile.reconcile();
        theRunnerHolds("a");
        profile.reconcile();
        mModel = "[]";
        mReplies.put("runner.flush", "{\"ok\":false,\"error\":\"ended\"}");
        reconcile();
        mReplies.remove("runner.flush");
        mCalls.clear();
        mApplied.clear();
        reconcile();
        assertFalse(mCalls.toString(), mCalls.contains("phone.removeFavorite"));
        assertTrue(mApplied.toString(), mApplied.toString().contains("\"add\":[{"));
    }

    // Deleted, and saved again somewhere else under another name, all before Chromium saved any of it:
    // Chromium still has it as it was before the deletion.
    @Test
    public void aFavoriteDeletedAndSavedAgainElsewhereKeepsItsNewPlaceAndName() throws JSONException {
        for (boolean here : new boolean[] {true, false}) {
            mPrefs.edit().clear().commit();
            mLater.clear();
            bothHold("Old", "Reading");
            String old = mModel;
            ProfileSync profile = new ProfileSync(this);
            if (here) {
                mModel = "[]";
            } else {
                mReplies.put("bookmarks.listBookmarks", NONE);
            }
            profile.reconcile();
            mModel = "[]";
            mReplies.put("bookmarks.listBookmarks", NONE);
            mWall += 1000;
            mModel = "[" + held("a", "New", "Work", mWall) + "]";
            profile.reconcile();
            mReplies.put("bookmarks.listBookmarks", "{\"ok\":true,\"value\":[" + named("New", "Work") + "]}");
            mCalls.clear();
            mApplied.clear();
            mModel = old;
            reconcile();
            assertPutBackNotPublished("New", "Work");
        }
    }

    // Once Chromium has surely saved a change, whatever differs at the next launch is a person's edit
    // that no pass got to, not a loss.
    @Test
    public void aFavoriteDeletedHereRightAfterARestartIsDeletedThoughItWasSavedInTheLastRun() {
        mModel = "[" + favorite("a") + "]";
        ProfileSync profile = new ProfileSync(this);
        profile.reconcile();
        theRunnerHolds("a");
        profile.reconcile();
        mNow = ProfileSync.SETTLE_MILLIS + 1000;
        while (!mLater.isEmpty()) mLater.remove(0).run();
        mCalls.clear();
        mModel = "[]";
        reconcile();
        assertTrue(mCalls.toString(), mCalls.contains("phone.removeFavorite"));
        assertTrue(mApplied.toString(), mApplied.isEmpty());
    }

    @Test
    public void aFavoriteGivenItsOldNameRightAfterARestartIsPublished() {
        bothHold("Old", null);
        mReplies.put("bookmarks.listBookmarks", "{\"ok\":true,\"value\":[" + named("New", null) + "]}");
        reconcile();
        mNow = ProfileSync.SETTLE_MILLIS + 1000;
        while (!mLater.isEmpty()) mLater.remove(0).run();
        mCalls.clear();
        mApplied.clear();
        mModel = "[" + named("Old", null) + "]";
        reconcile();
        assertTrue(mCalls.toString(), mCalls.contains("bookmarks.mergeFromSync"));
        assertTrue(mApplied.toString(), mApplied.isEmpty());
    }

    // Looking again later is for forgetting, not for asking a runner that keeps refusing forever.
    @Test
    public void aSaveTheRunnerDropsStartsNoPassOfItsOwn() {
        mModel = "[" + favorite("a") + "]";
        reconcile();
        mCalls.clear();
        mNow = ProfileSync.SETTLE_MILLIS + 1000;
        while (!mLater.isEmpty()) mLater.remove(0).run();
        assertTrue(mCalls.toString(), mCalls.isEmpty());
    }

    /** The favorite arrived a moment ago and Chromium has it; then it is deleted on this phone. */
    @Test
    public void aFavoriteDeletedHereSecondsAfterItArrivedStaysDeleted() {
        mReplies.put("bookmarks.listBookmarks", "{\"ok\":true,\"value\":[" + favorite("a") + "]}");
        ProfileSync profile = new ProfileSync(this);
        profile.reconcile();
        mModel = "[" + favorite("a") + "]";
        mNow = 1000;
        profile.reconcile();
        mApplied.clear();
        mModel = "[]";
        mNow = 3000;
        mReplies.put("phone.removeFavorite", "{\"ok\":false,\"error\":\"ended\"}");
        profile.reconcile();
        assertTrue(mCalls.toString(), mCalls.contains("phone.removeFavorite"));
        // Refused, so asked again, however much later.
        mReplies.remove("phone.removeFavorite");
        mCalls.clear();
        mNow = ProfileSync.SETTLE_MILLIS * 3;
        profile.reconcile();
        assertTrue(mCalls.toString(), mCalls.contains("phone.removeFavorite"));
        assertTrue(mApplied.toString(), mApplied.isEmpty());
        // Gone from both; saved elsewhere again, it is a new arrival.
        mReplies.put("bookmarks.listBookmarks", NONE);
        profile.reconcile();
        mCalls.clear();
        theRunnerHolds("a");
        profile.reconcile();
        assertFalse(mCalls.toString(), mCalls.contains("phone.removeFavorite"));
        assertTrue(mApplied.toString(), mApplied.toString().contains("\"add\":[{"));
    }

    // A new address is a removal and a new favorite in one. Losing it must not lose the favorite.
    @Test
    public void aNewAddressThatChromiumNeverSavedIsDoneAgain() throws JSONException {
        seen("a");
        mModel = "[" + favorite("b") + "]";
        theRunnerHolds("a");
        ProfileSync profile = new ProfileSync(this);
        profile.reconcile();
        theRunnerHolds("b");
        profile.reconcile();
        mCalls.clear();
        mModel = "[" + favorite("a") + "]";
        reconcile();
        assertFalse(mCalls.toString(), mCalls.contains("phone.removeFavorite"));
        assertFalse(mCalls.toString(), mCalls.contains("phone.saveFavorite"));
        JSONObject plan = new JSONObject(mApplied.get(mApplied.size() - 1));
        assertEquals("b", plan.getJSONArray("add").getJSONObject(0).getString("url"));
        assertEquals("a", plan.getJSONArray("remove").getJSONObject(0).getString("url"));
    }

    @Test
    public void whatArrivedIsForgottenWhenSyncIsTurnedOff() {
        ProfileSync profile = arrivedThenRemovedElsewhere();
        mReplies.put("sync.status", "{\"ok\":true,\"value\":{\"enabled\":false}}");
        profile.reconcile();
        // Sync comes back on, perhaps to another account: the phone's favorite is the phone's.
        mReplies.put("sync.status", ON);
        mCalls.clear();
        mNow = 3000;
        profile.reconcile();
        assertTrue(mCalls.toString(), mCalls.contains("phone.saveFavorite"));
        assertTrue(mApplied.toString(), mApplied.isEmpty());
    }

    @Test
    public void aRunWaitsForThePassToSettle() {
        List<String> order = new ArrayList<>();
        new ProfileSync(this).reconcile(() -> order.add("done"));
        assertEquals(List.of("done"), order);
    }

    private static String favorite(String url, String folder) {
        return "{\"id\":\"" + url + "\",\"url\":\"" + url + "\",\"title\":\"" + url + "\",\"folder\":\"" + folder + "\"}";
    }

    private String agreed() {
        return mPrefs.getString(ProfileSync.AGREED_FOLDERS, null);
    }

    @Test
    public void aMoveHereIsPublishedAndRemembered() throws JSONException {
        seen("a");
        mPrefs.edit().putString(ProfileSync.AGREED_FOLDERS, "{\"a\":\"\"}").commit();
        mModel = "[" + favorite("a", "work") + "]";
        mReplies.put("bookmarks.listBookmarks", "{\"ok\":true,\"value\":[" + favorite("a") + "]}");
        reconcile();
        assertEquals("[\"a\",\"work\"]", mArgs.get("phone.moveFavorite"));
        assertTrue(mApplied.toString(), mApplied.isEmpty());
        assertEquals("work", new JSONObject(agreed()).getString("a"));
    }

    // A folder renamed within seconds of its favorites arriving was put back, name and all.
    @Test
    public void aMoveHereSecondsAfterAFavoriteArrivedIsPublished() {
        ProfileSync sync = new ProfileSync(this);
        mNow = 1000;
        mReplies.put("bookmarks.listBookmarks", "{\"ok\":true,\"value\":[" + favorite("a", "Reading") + "]}");
        sync.reconcile();
        assertEquals(1, mApplied.size());
        mModel = "[" + favorite("a", "Articles") + "]";
        mNow = 3000;
        sync.reconcile();
        assertEquals("[\"a\",\"Articles\"]", mArgs.get("phone.moveFavorite"));
        assertEquals(mApplied.toString(), 1, mApplied.size());
        // The runner took it, and it moves again before the first agreement is written down.
        mReplies.put("bookmarks.listBookmarks", "{\"ok\":true,\"value\":[" + favorite("a", "Articles") + "]}");
        mModel = "[" + favorite("a", "Papers") + "]";
        mNow = 5000;
        sync.reconcile();
        assertEquals("[\"a\",\"Papers\"]", mArgs.get("phone.moveFavorite"));
        assertEquals(mApplied.toString(), 1, mApplied.size());
    }

    @Test
    public void aMoveElsewhereSecondsAfterAFavoriteArrivedComesHere() {
        ProfileSync sync = new ProfileSync(this);
        mNow = 1000;
        mReplies.put("bookmarks.listBookmarks", "{\"ok\":true,\"value\":[" + favorite("a", "Reading") + "]}");
        sync.reconcile();
        mModel = "[" + favorite("a", "Reading") + "]";
        mReplies.put("bookmarks.listBookmarks", "{\"ok\":true,\"value\":[" + favorite("a", "Articles") + "]}");
        mNow = 3000;
        sync.reconcile();
        assertFalse(mCalls.contains("phone.moveFavorite"));
        assertEquals(2, mApplied.size());
        assertTrue(mApplied.get(1), mApplied.get(1).contains("Articles"));
    }

    @Test
    public void aMoveHereRightAfterSavingIsPublished() {
        ProfileSync sync = new ProfileSync(this);
        mModel = "[" + favorite("a", "Reading") + "]";
        sync.reconcile();
        mReplies.put("bookmarks.listBookmarks", "{\"ok\":true,\"value\":[" + favorite("a", "Reading") + "]}");
        mModel = "[" + favorite("a", "Articles") + "]";
        sync.reconcile();
        assertEquals("[\"a\",\"Articles\"]", mArgs.get("phone.moveFavorite"));
        assertTrue(mApplied.toString(), mApplied.isEmpty());
    }

    @Test
    public void aRefusedMoveKeepsTheOldAgreement() throws JSONException {
        seen("a");
        mPrefs.edit().putString(ProfileSync.AGREED_FOLDERS, "{\"a\":\"\"}").commit();
        mModel = "[" + favorite("a", "work") + "]";
        mReplies.put("bookmarks.listBookmarks", "{\"ok\":true,\"value\":[" + favorite("a") + "]}");
        mReplies.put("phone.moveFavorite", "{\"ok\":false,\"error\":\"ended\"}");
        reconcile();
        assertEquals("", new JSONObject(agreed()).getString("a"));
    }

    @Test
    public void theFirstPassRemembersWhatBothHold() throws JSONException {
        seen("a");
        mModel = "[" + favorite("a", "work") + "]";
        mReplies.put("bookmarks.listBookmarks", "{\"ok\":true,\"value\":[" + favorite("a", "work") + "]}");
        reconcile();
        assertEquals("work", new JSONObject(agreed()).getString("a"));
    }

    @Test
    public void syncOffForgetsTheAgreedFolders() {
        mPrefs.edit().putString(ProfileSync.AGREED_FOLDERS, "{\"a\":\"\"}").commit();
        mReplies.put("sync.status", "{\"ok\":true,\"value\":{\"enabled\":false}}");
        reconcile();
        assertEquals(null, agreed());
    }

    // Folder manager (December 2026): names, re-saves and favorites Sync leaves alone.

    private static String titled(String url, String title) {
        return "{\"id\":\"" + url + "\",\"url\":\"" + url + "\",\"title\":\"" + title + "\",\"folder\":null,\"addedAt\":5}";
    }

    @Test
    public void aRenameHereIsMergedIntoTheRunnerAndSentOut() throws JSONException {
        seen("a");
        mNow = 9000;
        mPrefs.edit().putString(ProfileSync.AGREED_FOLDERS, "{\"a\":\"\"}")
                .putString(ProfileSync.AGREED_TITLES, "{\"a\":\"Was\"}").commit();
        mModel = "[" + titled("a", "Mine") + "]";
        mReplies.put("bookmarks.listBookmarks", "{\"ok\":true,\"value\":[" + titled("a", "Was") + "]}");
        reconcile();
        JSONObject merged = new JSONArray(mArgs.get("bookmarks.mergeFromSync")).getJSONObject(0);
        JSONObject item = merged.getJSONArray("items").getJSONObject(0);
        assertEquals("Mine", item.getString("title"));
        assertEquals("a", item.getString("id"));
        assertEquals(mWall, item.getLong("updatedAt"));
        assertEquals(0, merged.getJSONArray("tombstones").length());
        assertTrue(mCalls.toString(), mCalls.indexOf("runner.flush") > mCalls.indexOf("bookmarks.mergeFromSync"));
        assertEquals("[[\"bookmarks\"]]", mArgs.get("sync.syncNow"));
        assertTrue(mApplied.toString(), mApplied.isEmpty());
        assertEquals("Mine", new JSONObject(mPrefs.getString(ProfileSync.AGREED_TITLES, null)).getString("a"));
        assertEquals(mWall, mPrefs.getLong(ProfileSync.LAST_PASS, 0));
    }

    private static String held(String url, String title, String folder, long at) {
        return "{\"id\":\"" + url + "\",\"url\":\"" + url + "\",\"title\":\"" + title + "\",\"folder\":"
                + (folder == null ? "null" : "\"" + folder + "\"") + ",\"addedAt\":" + at + ",\"updatedAt\":" + at + "}";
    }

    @Test
    public void aFavoriteRemovedElsewhereIsRemovedHereWithRealClocks() {
        long saved = mWall - 86_400_000L;
        mNow = 9000;
        mModel = "[" + held("a", "a", null, saved) + "]";
        mReplies.put("bookmarks.listBookmarks", "{\"ok\":true,\"value\":[" + held("a", "a", null, saved) + "]}");
        reconcile();
        assertEquals(Set.of("a"), seen());
        mReplies.put("bookmarks.listBookmarks", "{\"ok\":true,\"value\":[]}");
        mCalls.clear();
        mNow = 20000;
        mWall += 60_000;
        reconcile();
        assertFalse(mCalls.toString(), mCalls.contains("phone.saveFavorite"));
        assertTrue(mApplied.toString(), mApplied.toString().contains("remove"));
    }

    @Test
    public void aRenameIsNewerThanTheRunnersCopyEvenWhenItsClockIsAhead() throws JSONException {
        seen("a");
        mPrefs.edit().putString(ProfileSync.AGREED_FOLDERS, "{\"a\":\"\"}")
                .putString(ProfileSync.AGREED_TITLES, "{\"a\":\"Was\"}").commit();
        mModel = "[" + held("a", "Mine", null, 5) + "]";
        mReplies.put("bookmarks.listBookmarks", "{\"ok\":true,\"value\":[" + held("a", "Was", null, mWall + 5000) + "]}");
        reconcile();
        JSONObject item = new JSONArray(mArgs.get("bookmarks.mergeFromSync")).getJSONObject(0).getJSONArray("items").getJSONObject(0);
        assertEquals(mWall + 5001, item.getLong("updatedAt"));
    }

    @Test
    public void aMoveAndARenameGoAsOneMerge() throws JSONException {
        seen("a");
        mPrefs.edit().putString(ProfileSync.AGREED_FOLDERS, "{\"a\":\"\"}")
                .putString(ProfileSync.AGREED_TITLES, "{\"a\":\"Was\"}").commit();
        mModel = "[" + held("a", "Mine", "work", 5) + "]";
        mReplies.put("bookmarks.listBookmarks", "{\"ok\":true,\"value\":[" + held("a", "Was", null, 5) + "]}");
        reconcile();
        assertFalse(mCalls.toString(), mCalls.contains("phone.moveFavorite"));
        JSONObject item = new JSONArray(mArgs.get("bookmarks.mergeFromSync")).getJSONObject(0).getJSONArray("items").getJSONObject(0);
        assertEquals("Mine", item.getString("title"));
        assertEquals("work", item.getString("folder"));
        assertEquals("work", new JSONObject(agreed()).getString("a"));
    }

    @Test
    public void aFavoriteSavedAgainHereAfterTheLastPassIsPublished() {
        seen("a");
        mPrefs.edit().putLong(ProfileSync.LAST_PASS, 1000).commit();
        mModel = "[{\"url\":\"a\",\"title\":\"a\",\"folder\":null,\"addedAt\":500,\"restoredAt\":2000}]";
        reconcile();
        assertTrue(mCalls.contains("phone.saveFavorite"));
        assertTrue(mApplied.toString(), mApplied.isEmpty());
    }

    @Test
    public void aBlockedFavoriteIsLeftAloneOnBothSides() {
        seen("a");
        mModel = "[{\"url\":\"a\",\"title\":\"a\",\"folder\":null,\"blocked\":true}]";
        reconcile();
        assertFalse(mCalls.contains("phone.removeFavorite"));
        assertFalse(mCalls.contains("phone.saveFavorite"));
        assertTrue(mApplied.toString(), mApplied.isEmpty());
        assertEquals(Set.of("a"), seen());
    }

    // The runner keeps addresses as typed, so it can hold "https://example.com" and
    // "https://example.com/" as two favorites; Chromium holds one. The phone compares with the
    // first, so a move or a rename has to go to the first too, or the next pass moves it back.

    private static String copy(String id, String url, String title, String folder) {
        return "{\"id\":\"" + id + "\",\"url\":\"" + url + "\",\"title\":\"" + title + "\",\"folder\":"
                + (folder == null ? "null" : "\"" + folder + "\"") + ",\"addedAt\":5,\"updatedAt\":5}";
    }

    @Test
    public void aMoveHereStaysWhenTheRunnerHoldsTheAddressTwice() throws JSONException {
        seen("a");
        mPrefs.edit().putString(ProfileSync.AGREED_FOLDERS, "{\"a\":\"\"}")
                .putString(ProfileSync.AGREED_TITLES, "{\"a\":\"a\"}").commit();
        mModel = "[" + favorite("a", "work") + "]";
        mReplies.put("bookmarks.listBookmarks",
                "{\"ok\":true,\"value\":[" + copy("1", "a", "a", null) + "," + copy("2", "a/", "a", null) + "]}");
        reconcile();
        String moved = new JSONArray(mArgs.get("phone.moveFavorite")).getString(0);
        // The runner as that call left it: only the copy it named is in the folder.
        mReplies.put("bookmarks.listBookmarks", "{\"ok\":true,\"value\":["
                + copy("1", "a", "a", moved.equals("a") ? "work" : null) + ","
                + copy("2", "a/", "a", moved.equals("a/") ? "work" : null) + "]}");
        mCalls.clear();
        reconcile();
        assertTrue(mApplied.toString(), mApplied.isEmpty());
        assertFalse(mCalls.toString(), mCalls.contains("phone.moveFavorite"));
        assertEquals("work", new JSONObject(agreed()).getString("a"));
        assertEquals("a", moved);
    }

    @Test
    public void aRenameHereGoesToTheCopyThePhoneComparesWith() throws JSONException {
        seen("a");
        mPrefs.edit().putString(ProfileSync.AGREED_FOLDERS, "{\"a\":\"\"}")
                .putString(ProfileSync.AGREED_TITLES, "{\"a\":\"Was\"}").commit();
        mModel = "[" + titled("a", "Mine") + "]";
        mReplies.put("bookmarks.listBookmarks",
                "{\"ok\":true,\"value\":[" + copy("1", "a", "Was", null) + "," + copy("2", "a/", "Was", null) + "]}");
        reconcile();
        JSONArray items = new JSONArray(mArgs.get("bookmarks.mergeFromSync")).getJSONObject(0).getJSONArray("items");
        assertEquals(1, items.length());
        assertEquals("1", items.getJSONObject(0).getString("id"));
        assertEquals("a", items.getJSONObject(0).getString("url"));
        assertEquals("Mine", items.getJSONObject(0).getString("title"));
    }

    @Test
    public void aRemovalHereTakesTheCopyThePhoneComparesWith() throws JSONException {
        seen("a");
        mReplies.put("bookmarks.listBookmarks",
                "{\"ok\":true,\"value\":[" + copy("1", "a", "a", null) + "," + copy("2", "a/", "a", null) + "]}");
        reconcile();
        assertEquals("[\"a\"]", mArgs.get("phone.removeFavorite"));
    }

    @Test
    public void syncOffForgetsTheAgreedNamesAndLastPass() {
        mPrefs.edit().putString(ProfileSync.AGREED_TITLES, "{\"a\":\"x\"}").putLong(ProfileSync.LAST_PASS, 5).commit();
        mReplies.put("sync.status", "{\"ok\":true,\"value\":{\"enabled\":false}}");
        reconcile();
        assertEquals(null, mPrefs.getString(ProfileSync.AGREED_TITLES, null));
        assertEquals(0, mPrefs.getLong(ProfileSync.LAST_PASS, 0));
    }
}
