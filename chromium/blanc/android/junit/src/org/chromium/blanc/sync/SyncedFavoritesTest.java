// Copyright 2026 Bananify Creative. MIT; see LICENSE.

package org.chromium.blanc.sync;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;

import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.annotation.Config;

import org.chromium.base.test.BaseRobolectricTestRunner;
import org.chromium.blanc.sync.SyncedFavorites.Entry;
import org.chromium.blanc.sync.SyncedFavorites.Plan;

import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;

@RunWith(BaseRobolectricTestRunner.class)
@Config(manifest = Config.NONE)
public class SyncedFavoritesTest {
    private static Entry entry(String url) {
        return new Entry(url, url, null);
    }

    private static List<String> urls(List<Entry> entries) {
        return entries.stream().map(e -> e.url).collect(Collectors.toList());
    }

    private static Set<String> seen(String... urls) {
        return new HashSet<>(List.of(urls));
    }

    @Test
    public void aRemoteFavoriteComesHereAndDoesNotEcho() {
        Plan plan = SyncedFavorites.plan(List.of(), List.of(entry("a")), seen());
        assertEquals(List.of("a"), urls(plan.addToModel));
        assertTrue(plan.addToRunner.isEmpty());
        assertTrue(plan.seen.isEmpty());
        Plan next = SyncedFavorites.plan(List.of(entry("a")), List.of(entry("a")), plan.seen);
        assertTrue(next.isEmpty());
        assertEquals(seen("a"), next.seen);
    }

    @Test
    public void aLocalFavoriteReachesTheRunner() {
        Plan plan = SyncedFavorites.plan(List.of(entry("a")), List.of(), seen());
        assertEquals(List.of("a"), urls(plan.addToRunner));
        assertTrue(plan.addToModel.isEmpty());
    }

    @Test
    public void aFavoriteRemovedElsewhereGoesHereToo() {
        Plan plan = SyncedFavorites.plan(List.of(entry("a")), List.of(), seen("a"));
        assertEquals(List.of("a"), urls(plan.removeFromModel));
        assertTrue(plan.addToRunner.isEmpty());
        assertEquals("kept until it's gone from both", seen("a"), plan.seen);
        assertTrue(SyncedFavorites.plan(List.of(), List.of(), plan.seen).seen.isEmpty());
    }

    @Test
    public void aFavoriteRemovedHereGoesFromTheRunner() {
        Plan plan = SyncedFavorites.plan(List.of(), List.of(entry("a")), seen("a"));
        assertEquals(List.of("a"), urls(plan.removeFromRunner));
        assertTrue(plan.addToModel.isEmpty());
    }

    @Test
    public void aRemoteRenameComesHere() {
        Plan plan = SyncedFavorites.plan(List.of(new Entry("a", "old", null)), List.of(new Entry("a", "new", null)), seen("a"));
        assertEquals("new", plan.retitleModel.get(0).title);
    }

    @Test
    public void aFirstPairingKeepsBothSides() {
        Plan plan = SyncedFavorites.plan(List.of(entry("local")), List.of(entry("remote")), seen());
        assertEquals(List.of("local"), urls(plan.addToRunner));
        assertEquals(List.of("remote"), urls(plan.addToModel));
        assertTrue(plan.seen.isEmpty());
    }

    @Test
    public void aRemoteFolderMoveComesHere() {
        Plan plan = SyncedFavorites.plan(List.of(entry("a")), List.of(new Entry("a", "a", "work")), seen("a"));
        assertEquals("work", plan.retitleModel.get(0).folder);
    }

    @Test
    public void whitespaceChromiumTidiedIsNoChange() {
        Plan plan = SyncedFavorites.plan(List.of(new Entry("a", "two words", null)), List.of(new Entry("a", "two\n words ", null)), seen("a"));
        assertTrue(plan.isEmpty());
    }

    @Test
    public void theSameAddressInTwoFoldersCountsOnce() {
        Plan plan = SyncedFavorites.plan(List.of(entry("a"), new Entry("a", "a", "work")), List.of(), seen());
        assertEquals(1, plan.addToRunner.size());
    }

    // A favorite moved on this phone (the Favorites page's Move) goes to the runner, so other
    // devices see it, instead of the runner's older folder undoing it at the next pass. `agreed` is
    // the folder both sides last held ("" for none); only the side that left it changed.
    @Test
    public void aMoveHereReachesTheRunner() {
        Plan plan = SyncedFavorites.plan(List.of(new Entry("a", "a", "work")), List.of(entry("a")), seen("a"), Map.of("a", ""));
        assertEquals(List.of("a"), urls(plan.moveInRunner));
        assertEquals("work", plan.moveInRunner.get(0).folder);
        assertTrue(plan.retitleModel.isEmpty());
        assertEquals("work", plan.agreed.get("a"));
    }

    @Test
    public void aMoveElsewhereStillComesHere() {
        Plan plan = SyncedFavorites.plan(List.of(entry("a")), List.of(new Entry("a", "a", "work")), seen("a"), Map.of("a", ""));
        assertTrue(plan.moveInRunner.isEmpty());
        assertEquals("work", plan.retitleModel.get(0).folder);
        assertEquals("work", plan.agreed.get("a"));
    }

    @Test
    public void aMoveOnBothSidesLeavesTheRunnersFolder() {
        Plan plan = SyncedFavorites.plan(List.of(new Entry("a", "a", "mine")), List.of(new Entry("a", "a", "theirs")), seen("a"), Map.of("a", "old"));
        assertTrue(plan.moveInRunner.isEmpty());
        assertEquals("theirs", plan.retitleModel.get(0).folder);
    }

    @Test
    public void withNothingAgreedYetTheRunnersFolderStands() {
        Plan plan = SyncedFavorites.plan(List.of(new Entry("a", "a", "work")), List.of(entry("a")), seen("a"), Map.of());
        assertTrue(plan.moveInRunner.isEmpty());
        assertEquals(null, plan.retitleModel.get(0).folder);
        assertEquals("", plan.agreed.get("a"));
    }

    @Test
    public void aMoveHereKeepsARenameFromElsewhere() {
        Plan plan = SyncedFavorites.plan(List.of(new Entry("a", "old", "work")), List.of(new Entry("a", "new", null)), seen("a"), Map.of("a", ""));
        assertEquals(List.of("a"), urls(plan.moveInRunner));
        assertEquals("new", plan.retitleModel.get(0).title);
        assertEquals("work", plan.retitleModel.get(0).folder);
    }

    @Test
    public void onlyAddressesBothHoldAreAgreed() {
        Plan plan = SyncedFavorites.plan(List.of(entry("a"), entry("local")), List.of(entry("a"), entry("remote")), seen("a"), Map.of());
        assertEquals(Map.of("a", ""), plan.agreed);
    }

    // Folder manager (December 2026): names, paths and favorites Sync leaves alone.

    private static Entry blocked(String url, String folder) {
        return new Entry(url, url, folder, true, 0);
    }

    private static Entry saved(String url, long at) {
        return new Entry(url, url, null, false, at);
    }

    @Test
    public void aPhoneRenameIsPublished() {
        Plan plan = SyncedFavorites.plan(List.of(new Entry("a", "Mine", null)), List.of(new Entry("a", "Was", null)),
                seen("a"), Map.of("a", ""), Map.of("a", "Was"), 0);
        assertEquals(List.of("a"), urls(plan.renameInRunner));
        assertEquals("Mine", plan.renameInRunner.get(0).title);
        assertTrue(plan.retitleModel.isEmpty());
        assertEquals("Mine", plan.agreedTitles.get("a"));
    }

    @Test
    public void bothRenamedTheRunnerDecides() {
        Plan plan = SyncedFavorites.plan(List.of(new Entry("a", "Mine", null)), List.of(new Entry("a", "Theirs", null)),
                seen("a"), Map.of("a", ""), Map.of("a", "Was"), 0);
        assertTrue(plan.renameInRunner.isEmpty());
        assertEquals("Theirs", plan.retitleModel.get(0).title);
        assertEquals("Theirs", plan.agreedTitles.get("a"));
    }

    @Test
    public void aRenameElsewhereStillComesHere() {
        Plan plan = SyncedFavorites.plan(List.of(new Entry("a", "Was", null)), List.of(new Entry("a", "Theirs", null)),
                seen("a"), Map.of("a", ""), Map.of("a", "Was"), 0);
        assertTrue(plan.renameInRunner.isEmpty());
        assertEquals("Theirs", plan.retitleModel.get(0).title);
    }

    @Test
    public void withNoTitleAgreedYetNothingIsPublished() {
        Plan plan = SyncedFavorites.plan(List.of(new Entry("a", "Mine", null)), List.of(new Entry("a", "Theirs", null)),
                seen("a"), Map.of("a", ""));
        assertTrue(plan.renameInRunner.isEmpty());
        assertEquals("Theirs", plan.retitleModel.get(0).title);
        assertEquals("Theirs", plan.agreedTitles.get("a"));
    }

    @Test
    public void aMoveAndARenameHereBothReachTheRunner() {
        Plan plan = SyncedFavorites.plan(List.of(new Entry("a", "Mine", "Work › Clients")), List.of(new Entry("a", "Was", null)),
                seen("a"), Map.of("a", ""), Map.of("a", "Was"), 0);
        assertEquals(List.of("a"), urls(plan.moveInRunner));
        assertEquals(List.of("a"), urls(plan.renameInRunner));
        assertEquals("Work › Clients", plan.renameInRunner.get(0).folder);
        assertTrue(plan.retitleModel.isEmpty());
    }

    @Test
    public void aFolderSpelledDifferentlyIsTheSameFolder() {
        Plan plan = SyncedFavorites.plan(List.of(new Entry("a", "a", "Work › Clients")), List.of(new Entry("a", "a", "work › clients")),
                seen("a"), Map.of("a", "work › clients"), Map.of("a", "a"), 0);
        assertTrue(plan.isEmpty());
        assertEquals("work › clients", plan.agreed.get("a"));
    }

    @Test
    public void blockedUrlsAreNeverPlanned() {
        Plan plan = SyncedFavorites.plan(List.of(blocked("dup", "Work"), blocked("long", null)), List.of(entry("long")),
                seen("dup", "long"), Map.of("dup", "Home"), Map.of(), 0);
        assertTrue(plan.isEmpty());
        assertEquals("what was agreed stays", seen("dup", "long"), plan.seen);
        assertEquals("Home", plan.agreed.get("dup"));
    }

    @Test
    public void aFavoriteSavedAgainAfterTheLastPassIsPublished() {
        Plan plan = SyncedFavorites.plan(List.of(saved("a", 2000)), List.of(), seen("a"), Map.of(), Map.of(), 1000);
        assertEquals(List.of("a"), urls(plan.addToRunner));
        assertTrue(plan.removeFromModel.isEmpty());
    }

    @Test
    public void aFavoriteSavedBeforeTheLastPassStillGoes() {
        Plan plan = SyncedFavorites.plan(List.of(saved("a", 500)), List.of(), seen("a"), Map.of(), Map.of(), 1000);
        assertEquals(List.of("a"), urls(plan.removeFromModel));
        Plan unknown = SyncedFavorites.plan(List.of(saved("a", 2000)), List.of(), seen("a"), Map.of(), Map.of(), 0);
        assertEquals("no pass recorded yet: removed elsewhere", List.of("a"), urls(unknown.removeFromModel));
    }

    // `arrived`: addresses this phone took from the runner and hasn't yet written down as held by both.

    @Test
    public void anArrivalTheRunnerNoLongerHasIsRemovedNotPublished() {
        Plan plan = SyncedFavorites.plan(List.of(saved("a", 500)), List.of(), seen(), Map.of(), Map.of(), 1000, Set.of("a"));
        assertEquals(List.of("a"), urls(plan.removeFromModel));
        assertTrue(plan.addToRunner.isEmpty());
        assertTrue("never written down as held by both", plan.seen.isEmpty());
    }

    @Test
    public void anArrivalSavedAgainHereSinceTheLastPassIsPublished() {
        Plan plan = SyncedFavorites.plan(List.of(saved("a", 2000)), List.of(), seen(), Map.of(), Map.of(), 1000, Set.of("a"));
        assertEquals(List.of("a"), urls(plan.addToRunner));
        assertTrue(plan.removeFromModel.isEmpty());
    }

    @Test
    public void anArrivalChangesNothingElse() {
        Plan both = SyncedFavorites.plan(List.of(entry("a")), List.of(entry("a")), seen(), Map.of(), Map.of(), 1000, Set.of("a"));
        assertTrue(both.isEmpty());
        assertEquals(seen("a"), both.seen);
        // Not in Chromium yet (or it never took it): it is added again, never removed from the runner.
        Plan missing = SyncedFavorites.plan(List.of(), List.of(entry("a")), seen(), Map.of(), Map.of(), 1000, Set.of("a"));
        assertEquals(List.of("a"), urls(missing.addToModel));
        assertTrue(missing.removeFromRunner.isEmpty());
        Plan other = SyncedFavorites.plan(List.of(entry("b")), List.of(), seen(), Map.of(), Map.of(), 1000, Set.of("a"));
        assertEquals("a favorite saved here still goes out", List.of("b"), urls(other.addToRunner));
    }

    @Test
    public void aSecondPassWritesNothing() {
        List<Entry> mine = List.of(new Entry("a", "Mine", "Work"), entry("b"));
        Plan first = SyncedFavorites.plan(mine, List.of(new Entry("a", "Was", null), entry("b")),
                seen("a", "b"), Map.of("a", "", "b", ""), Map.of("a", "Was", "b", "b"), 0);
        assertEquals(List.of("a"), urls(first.renameInRunner));
        Plan second = SyncedFavorites.plan(mine, List.of(new Entry("a", "Mine", "Work"), entry("b")),
                first.seen, first.agreed, first.agreedTitles, 0);
        assertTrue(second.isEmpty());
        assertEquals(first.agreed, second.agreed);
        assertEquals(first.agreedTitles, second.agreedTitles);
    }
}
