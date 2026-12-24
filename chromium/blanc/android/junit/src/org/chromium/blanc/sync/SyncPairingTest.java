// Copyright 2026 Bananify Creative. MIT; see LICENSE.

package org.chromium.blanc.sync;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.annotation.Config;

import org.chromium.base.test.BaseRobolectricTestRunner;
import org.chromium.blanc.island.R;
import org.chromium.blanc.sync.SyncSheetModel.Row;

import java.util.List;

@RunWith(BaseRobolectricTestRunner.class)
@Config(manifest = Config.NONE)
public class SyncPairingTest {
    // The shared pairLinks vectors (ios/Blanc/BlancTests/Sync/Fixtures/sync-vectors.json).
    private static final String[][] LINKS = {
        {"https://blanc.day/pair#K7MR4PX2", "K7MR4PX2"},
        {"https://blanc.day/pair#K7MR-4PX2", "K7MR4PX2"},
        {"https://blanc.day/pair#k7mr4px2", "K7MR4PX2"},
        {"https://BLANC.DAY/pair#K7MR4PX2", "K7MR4PX2"},
        {"http://blanc.day/pair#K7MR4PX2", null},
        {"https://www.blanc.day/pair#K7MR4PX2", null},
        {"https://blanc.day.example/pair#K7MR4PX2", null},
        {"https://blanc.day:443/pair#K7MR4PX2", null},
        {"https://blanc.day:8443/pair#K7MR4PX2", null},
        {"https://user@blanc.day/pair#K7MR4PX2", null},
        {"https://blanc.day/pair/#K7MR4PX2", null},
        {"https://blanc.day/Pair#K7MR4PX2", null},
        {"https://blanc.day/pair?x=1#K7MR4PX2", null},
        {"https://blanc.day/pair?#K7MR4PX2", null},
        {"https://blanc.day/pair#K7MR4PX", null},
        {"https://blanc.day/pair#K7MR4PX22", null},
        {"https://blanc.day/pair#K7MR4P02", null},
        {"https://blanc.day/pair#K7MR4PO2", null},
        {"https://blanc.day/pair#K7MR4P12", null},
        {"https://blanc.day/pair#K7MR4PI2", null},
        {"https://blanc.day/pair#K7MR4PL2", null},
        {"https://blanc.day/pair", null},
        {"https://blanc.day/pair#", null},
        {"K7MR4PX2", null},
        {"blanc://pair#K7MR4PX2", null},
        {"", null},
        {"https://blanc.day/pa\tir#K7MR4PX2", null},
        {"https://blanc.day/pair#K7MR\n4PX2", null},
        {"https://blanc.\rday/pair#K7MR4PX2", null},
        {" https://blanc.day/pair#K7MR4PX2", null},
        {"https://blanc.day/pair#K7MR4PX2\n", null},
        {"https://blanc.day/pair#K7MR 4PX2", null},
        {"https://blanc.day:/pair#K7MR4PX2", null},
        {"https://blanc.day/./pair#K7MR4PX2", null},
        {"https://blanc.day/x/../pair#K7MR4PX2", null},
        {"https://@blanc.day/pair#K7MR4PX2", null},
    };

    @Test
    public void pairLinksMatchTheSharedVectors() {
        for (String[] vector : LINKS) assertEquals(vector[0], vector[1], PairLink.code(vector[0]));
    }

    @Test
    public void codesNormalizeAsDesktopDoes() {
        assertEquals("K7MR4PX2", SyncCode.normalize(" k7mr-4px2\n"));
        assertEquals("K7MR4PX2", SyncCode.normalize("K7MR 4PX2"));
        assertNull(SyncCode.normalize("K7MR4PX"));
        assertNull(SyncCode.normalize("K7MR4P02"));
        assertEquals("K7MR-4PX2", SyncCode.format("K7MR4PX2"));
    }

    // What the runner can answer or leave in its status, each with the words shipping gives it.
    @Test
    public void theRunnersErrorsGetTheirOwnWords() {
        assertEquals(R.string.blanc_shared_spaces_account_full, SyncSheet.errorString("account-quota"));
        assertEquals(R.string.blanc_settings_sync_sheet_not_ready, SyncSheet.errorString("not-ready"));
        assertEquals(R.string.blanc_sync_error_name_too_short, SyncSheet.errorString("name-too-short"));
        assertEquals(R.string.blanc_sync_error_weak_passphrase, SyncSheet.errorString("weak-passphrase"));
        assertEquals(R.string.blanc_sync_error_erasure_pending, SyncSheet.errorString("erasure-pending"));
        assertEquals(R.string.blanc_sync_error_conflict, SyncSheet.errorString("conflict"));
    }

    @Test
    public void anErrorWithoutWordsOfItsOwnReadsAsAServerError() {
        assertEquals(R.string.blanc_sync_error_server, SyncSheet.errorString("server"));
        assertEquals(R.string.blanc_sync_error_server, SyncSheet.errorString("something-new"));
        assertEquals(R.string.blanc_sync_error_offline, SyncSheet.errorString("offline"));
    }

    private static final long MINUTE = 60_000;

    // The sheet used to show a code for as long as it stayed open, ten minutes and beyond.
    @Test
    public void aCodeIsDeadOnceItsTimeHasPassed() {
        long expiresAt = 1_000_000 + 10 * MINUTE;
        assertTrue(SyncSheetModel.codeCheckDelay(expiresAt, 1_000_000) > 0);
        assertTrue(SyncSheetModel.codeCheckDelay(expiresAt, expiresAt - 1) > 0);
        assertEquals(0, SyncSheetModel.codeCheckDelay(expiresAt, expiresAt));
        assertEquals(0, SyncSheetModel.codeCheckDelay(expiresAt, expiresAt + MINUTE));
    }

    // The sheet's timer doesn't count time the phone spent asleep, so it looks often rather than
    // once at the end.
    @Test
    public void aLiveCodeIsLookedAtAgainSoonAndNeverPastItsEnd() {
        long expiresAt = 1_000_000 + 10 * MINUTE;
        assertEquals(SyncSheetModel.CODE_CHECK_MILLIS, SyncSheetModel.codeCheckDelay(expiresAt, 1_000_000));
        assertEquals(1_500, SyncSheetModel.codeCheckDelay(expiresAt, expiresAt - 1_500));
        assertTrue(SyncSheetModel.CODE_CHECK_MILLIS <= MINUTE);
    }

    @Test
    public void aCodeEndsWhenTheRunnerSaysOrTenMinutesOnIfItSaysNothing() {
        assertEquals(5_000_000, SyncSheetModel.codeExpiry(5_000_000, 1_000_000));
        assertEquals(1_000_000 + 10 * MINUTE, SyncSheetModel.codeExpiry(0, 1_000_000));
    }

    private static SyncSheetModel.State state() {
        return new SyncSheetModel.State();
    }

    @Test
    public void offStartsWithPairingAndHidesTheCodeField() {
        List<Row> rows = SyncSheetModel.rows(state());
        assertTrue(rows.indexOf(Row.PAIR_WITH_BLANC) < rows.indexOf(Row.OTHER_WAYS));
        assertFalse(rows.contains(Row.CODE_FIELD));
        assertFalse(rows.contains(Row.DISCONNECT));
    }

    @Test
    public void otherWaysShowsTheCodeThenThePassphrase() {
        SyncSheetModel.State s = state();
        s.otherWays = true;
        List<Row> rows = SyncSheetModel.rows(s);
        assertTrue(rows.indexOf(Row.CODE_FIELD) < rows.indexOf(Row.PASSPHRASE_FIELD));
        assertFalse(rows.contains(Row.CANCEL_SWITCH));
    }

    @Test
    public void onListsTheDeviceThenTheAccountActions() {
        SyncSheetModel.State s = state();
        s.enabled = true;
        s.hasLastSynced = true;
        List<Row> rows = SyncSheetModel.rows(s);
        assertTrue(rows.contains(Row.LAST_SYNCED));
        assertTrue(rows.indexOf(Row.SYNC_NOW) < rows.indexOf(Row.PAIR_DEVICE));
        assertEquals(Row.DISCONNECT, rows.get(rows.size() - 1));
        assertFalse(rows.contains(Row.PAIR_WITH_BLANC));
    }

    @Test
    public void switchingShowsOnlyTheCodeAndCancel() {
        SyncSheetModel.State s = state();
        s.enabled = true;
        s.switching = true;
        List<Row> rows = SyncSheetModel.rows(s);
        assertTrue(rows.contains(Row.CODE_FIELD));
        assertTrue(rows.contains(Row.CANCEL_SWITCH));
        assertFalse(rows.contains(Row.HANDLE_FIELD));
        assertFalse(rows.contains(Row.DISCONNECT));
    }

    @Test
    public void onGroupsStatusThisPhoneSpacesThenTheAccount() {
        SyncSheetModel.State s = state();
        s.enabled = true;
        s.hasLastSynced = true;
        assertEquals(List.of(
                List.of(Row.STATUS, Row.ACCOUNT, Row.LAST_SYNCED, Row.HELP),
                List.of(Row.DEVICE_NAME, Row.SHARE_TABS, Row.SYNC_NOW, Row.SHARE_HELP),
                List.of(Row.SPACES),
                List.of(Row.PAIR_DEVICE, Row.COPY_RECOVERY, Row.SWITCH_ACCOUNT, Row.DISCONNECT)),
                SyncSheetModel.groups(s));
    }

    @Test
    public void offGroupsStatusThenPairingThenTheOtherWays() {
        SyncSheetModel.State s = state();
        assertEquals(List.of(
                List.of(Row.STATUS, Row.HELP),
                List.of(Row.OFF_INTRO, Row.PAIR_WITH_BLANC, Row.OTHER_WAYS)),
                SyncSheetModel.groups(s));
        s.otherWays = true;
        s.typeCodeHint = true;
        assertEquals(List.of(
                List.of(Row.STATUS, Row.HELP),
                List.of(Row.OFF_INTRO, Row.PAIR_WITH_BLANC, Row.OTHER_WAYS),
                List.of(Row.CODE_HEADER, Row.CODE_FIELD, Row.CONNECT, Row.TYPE_CODE_HINT, Row.PAIRING_HELP),
                List.of(Row.PASSPHRASE_HEADER, Row.HANDLE_FIELD, Row.PASSPHRASE_FIELD, Row.SIGN_IN,
                        Row.DESKTOP_ACCOUNT)),
                SyncSheetModel.groups(s));
    }

    @Test
    public void rowsAreTheGroupsInOrder() {
        SyncSheetModel.State s = state();
        s.enabled = true;
        s.switching = true;
        List<Row> flat = new java.util.ArrayList<>();
        for (List<Row> group : SyncSheetModel.groups(s)) flat.addAll(group);
        assertEquals(flat, SyncSheetModel.rows(s));
    }
}
