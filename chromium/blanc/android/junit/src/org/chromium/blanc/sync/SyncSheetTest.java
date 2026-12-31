// Copyright 2026 Bananify Creative. MIT; see LICENSE.

package org.chromium.blanc.sync;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;
import static org.robolectric.Shadows.shadowOf;

import android.app.Activity;
import android.app.AlertDialog;
import android.app.Dialog;
import android.os.Looper;
import android.text.TextUtils;
import android.view.View;
import android.view.ViewGroup;
import android.widget.Button;
import android.widget.CompoundButton;
import android.widget.EditText;
import android.widget.TextView;

import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.Robolectric;
import org.robolectric.android.controller.ActivityController;
import org.robolectric.annotation.Config;
import org.robolectric.shadows.ShadowDialog;

import org.chromium.base.Callback;
import org.chromium.base.test.BaseRobolectricTestRunner;
import org.chromium.blanc.island.R;

import java.time.Duration;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

@RunWith(BaseRobolectricTestRunner.class)
@Config(manifest = Config.NONE)
public class SyncSheetTest {
    private final Map<String, String> mReplies = new HashMap<>();
    private final List<String> mCalls = new ArrayList<>();
    private ActivityController<Activity> mController;
    private Activity mActivity;
    private String mScanned;
    /** A method whose answer waits in mHeld. */
    private String mHold;
    private Callback<String> mHeld;

    private void reply(String method, String value) {
        mReplies.put(method, "{\"ok\":true,\"value\":" + value + "}");
    }

    private void call(String method, String args, Callback<String> done) {
        mCalls.add(method + " " + args);
        if (method.equals(mHold)) {
            mHeld = done;
            return;
        }
        done.onResult(mReplies.getOrDefault(method, "{\"ok\":true,\"value\":{\"ok\":true}}"));
    }

    @Before
    public void setUp() {
        mController = Robolectric.buildActivity(Activity.class).setup();
        mActivity = mController.get();
        reply("sync.status", "{\"enabled\":false}");
    }

    private final SyncSheet.Runner mRunner = new SyncSheet.Runner() {
        @Override
        public void call(String method, String args, Callback<String> done) {
            SyncSheetTest.this.call(method, args, done);
        }

        @Override
        public boolean keyLost() {
            return mKeyLost;
        }
    };
    private boolean mKeyLost = true;

    private void open() {
        new SyncSheet(mActivity, mRunner, done -> done.onResult(mScanned)).show();
    }

    private void collect(View view, List<View> out) {
        out.add(view);
        if (view instanceof ViewGroup group) {
            for (int i = 0; i < group.getChildCount(); i++) collect(group.getChildAt(i), out);
        }
    }

    private List<View> views() {
        Dialog dialog = ShadowDialog.getLatestDialog();
        List<View> out = new ArrayList<>();
        collect(dialog.getWindow().getDecorView(), out);
        return out;
    }

    /** The row (or field's action) titled `id`: the clickable view around that text. */
    private View action(int id) {
        String label = mActivity.getString(id);
        for (View view : views()) {
            if (view instanceof TextView t && !(view instanceof EditText) && label.contentEquals(t.getText())) {
                View at = view;
                while (at != null && !at.isClickable()) {
                    at = at.getParent() instanceof View parent ? parent : null;
                }
                // A heading can share an action's words; only a clickable row counts.
                if (at != null) return at;
            }
        }
        return null;
    }

    private boolean showsText(String value) {
        for (View view : views()) {
            if (view instanceof TextView t && value.contentEquals(t.getText())) return true;
        }
        return false;
    }

    private boolean shows(int id) {
        String label = mActivity.getString(id);
        for (View view : views()) {
            if (view instanceof TextView t && label.contentEquals(t.getText())) return true;
        }
        return false;
    }

    private EditText field(int hint) {
        String label = mActivity.getString(hint);
        for (View view : views()) {
            if (view instanceof EditText e && label.contentEquals(e.getHint())) return e;
        }
        return null;
    }

    @Test
    public void closingTheSheetTellsWhoOpenedIt() {
        // Settings' Sync row reads the status again when the sheet closes, so a pairing made in
        // the sheet shows as Connected without leaving Settings.
        int[] closed = {0};
        SyncSheet sheet = new SyncSheet(mActivity, mRunner, done -> done.onResult(mScanned));
        sheet.setOnClosed(() -> closed[0]++);
        sheet.show();
        assertEquals(0, closed[0]);
        backArrow().performClick();
        shadowOf(Looper.getMainLooper()).idle();
        assertEquals(1, closed[0]);
    }

    @Test
    public void offOffersPairingFirst() {
        open();

        assertTrue(shows(R.string.blanc_settings_sync_sync_setup_title));
        assertNotNull(action(R.string.blanc_ios_settings_pair_with_blanc));
        assertNotNull(action(R.string.blanc_ios_settings_other_ways));
        assertEquals(null, field(R.string.blanc_ios_settings_pairing_code));
    }

    @Test
    public void aTypedCodeJoinsWithWhatWasTyped() {
        open();
        action(R.string.blanc_ios_settings_other_ways).performClick();
        field(R.string.blanc_ios_settings_pairing_code).setText("k7mr-4px2");
        action(R.string.blanc_settings_sync_switch_connect).performClick();
        assertTrue(mCalls.toString(), mCalls.contains("sync.joinWithCode [\"k7mr-4px2\"]"));
    }

    @Test
    public void connectsOnlyWithACompleteCodeAndPreservesRecoveryText() {
        open();
        action(R.string.blanc_ios_settings_other_ways).performClick();
        EditText code = field(R.string.blanc_ios_settings_pairing_code);
        View connect = action(R.string.blanc_settings_sync_switch_connect);
        assertFalse(connect.isEnabled());
        code.setText("K7MR4PX");
        assertFalse(connect.isEnabled());
        code.append("2");
        assertEquals("K7MR-4PX2", code.getText().toString());
        assertTrue(connect.isEnabled());
        code.getText().delete(4, 5);
        assertEquals("K7MR4PX2", code.getText().toString());
        code.setText("blanc-sync:1:xYz-AB");
        assertTrue(connect.isEnabled());
        connect.performClick();
        assertTrue(mCalls.contains("sync.joinWithCode [\"blanc-sync:1:xYz-AB\"]"));
    }

    @Test
    public void aRefusedCodeSaysWhyAndKeepsTheField() {
        reply("sync.joinWithCode", "{\"ok\":false,\"error\":\"pair-not-found\"}");
        open();
        action(R.string.blanc_ios_settings_other_ways).performClick();
        field(R.string.blanc_ios_settings_pairing_code).setText("K7MR4PX2");
        action(R.string.blanc_settings_sync_switch_connect).performClick();
        assertTrue(shows(R.string.blanc_sync_error_pair_not_found));
        assertEquals("K7MR-4PX2", field(R.string.blanc_ios_settings_pairing_code).getText().toString());
    }

    @Test
    public void aScannedCodeJoinsAndNoScanShowsTheField() {
        mScanned = "K7MR4PX2";
        open();
        action(R.string.blanc_ios_settings_pair_with_blanc).performClick();
        assertTrue(mCalls.contains("sync.joinWithCode [\"K7MR4PX2\"]"));
        mCalls.clear();
        mScanned = null;
        open();
        action(R.string.blanc_ios_settings_pair_with_blanc).performClick();
        assertNotNull(field(R.string.blanc_ios_settings_pairing_code));
        assertTrue(shows(R.string.blanc_ios_settings_type_code_shown));
        assertFalse(mCalls.toString().contains("joinWithCode"));
    }

    @Test
    public void onShowsTheAccountAndSwitchingUsesSwitchWithCode() {
        reply("sync.status", "{\"enabled\":true,\"handle\":\"tester\",\"lastSyncedAt\":1793909442722,\"deviceNamePublished\":\"Android\"}");
        open();
        assertNotNull(action(R.string.blanc_ios_settings_disconnect));
        assertTrue(showsText("Android"));
        action(R.string.blanc_ios_settings_switch_account).performClick();
        field(R.string.blanc_ios_settings_pairing_code).setText("K7MR4PX2");
        action(R.string.blanc_ios_settings_switch_account).performClick();
        assertTrue(mCalls.toString(), mCalls.contains("sync.switchWithCode [\"K7MR-4PX2\"]"));
    }

    @Test
    public void aLostKeyTurnsSyncOffAndAsksForACode() {
        reply("sync.status", "{\"enabled\":true,\"handle\":\"tester\",\"lastError\":\"local-key-unlock\"}");
        mReplies.put("sync.disable", "{\"ok\":true,\"value\":{\"ok\":true}}");
        SyncSheet.Runner disabling = new SyncSheet.Runner() {
            @Override
            public void call(String method, String args, Callback<String> done) {
                if (method.equals("sync.disable")) reply("sync.status", "{\"enabled\":false}");
                SyncSheetTest.this.call(method, args, done);
            }

            @Override
            public boolean keyLost() {
                return true;
            }
        };
        new SyncSheet(mActivity, disabling, done -> done.onResult(null)).show();
        assertTrue(mCalls.toString(), mCalls.contains("sync.disable [{\"wipeRemote\":false}]"));
        assertTrue(shows(R.string.blanc_sync_error_local_key_unlock));
        assertNotNull(field(R.string.blanc_ios_settings_pairing_code));
    }

    @Test
    public void aKeystoreHiccupLeavesSyncOn() {
        mKeyLost = false;
        reply("sync.status", "{\"enabled\":true,\"handle\":\"tester\",\"lastError\":\"key:decryption-failed\"}");
        open();
        assertFalse(mCalls.toString().contains("sync.disable"));
    }

    @Test
    public void anOrdinaryErrorLeavesSyncOn() {
        reply("sync.status", "{\"enabled\":true,\"handle\":\"tester\",\"lastError\":\"offline\"}");
        open();
        assertFalse(mCalls.toString().contains("sync.disable"));
        assertTrue(shows(R.string.blanc_sync_error_offline));
    }

    // A full account used to read as "Sync sent an unexpected response".
    @Test
    public void aFullAccountSaysSo() {
        reply("sync.status", "{\"enabled\":true,\"handle\":\"tester\",\"lastError\":\"account-quota\"}");
        open();
        assertTrue(shows(R.string.blanc_shared_spaces_account_full));
        assertFalse(shows(R.string.blanc_sync_error_server));
    }

    // The code works for ten minutes; the sheet used to show it for as long as it stayed open.
    @Test
    public void aCodeThatStillWorksIsShown() {
        connected();
        reply("sync.beginPairing", "{\"ok\":true,\"code\":\"K7MR4PX2\",\"expiresAt\":"
                + (System.currentTimeMillis() + 600_000) + "}");
        open();
        action(R.string.blanc_settings_sync_add_another_device).performClick();
        assertTrue(showsText("K7MR-4PX2"));
        assertFalse(shows(R.string.blanc_settings_sync_pairing_expired));
    }

    @Test
    public void aCodeThatHasStoppedWorkingIsTakenDownAndTheSheetSaysSo() {
        connected();
        reply("sync.beginPairing", "{\"ok\":true,\"code\":\"K7MR4PX2\",\"expiresAt\":"
                + (System.currentTimeMillis() - 1) + "}");
        open();
        action(R.string.blanc_settings_sync_add_another_device).performClick();
        assertFalse(showsText("K7MR-4PX2"));
        assertTrue(shows(R.string.blanc_settings_sync_pairing_expired));
        assertNotNull(action(R.string.blanc_settings_sync_add_another_device));
        // Nothing is left to cancel when the sheet closes.
        ShadowDialog.getLatestDialog().dismiss();
        shadowOf(Looper.getMainLooper()).idle();
        assertFalse(mCalls.toString(), mCalls.toString().contains("sync.cancelPairing"));
    }

    private void showCode() {
        connected();
        reply("sync.beginPairing", "{\"ok\":true,\"code\":\"K7MR4PX2\",\"expiresAt\":"
                + (System.currentTimeMillis() + 600_000) + "}");
        reply("sync.pairingState", "{\"active\":true,\"code\":\"K7MR4PX2\",\"joined\":null}");
        open();
        action(R.string.blanc_settings_sync_add_another_device).performClick();
    }

    private void lookAgain() {
        shadowOf(Looper.getMainLooper()).idleFor(Duration.ofMillis(SyncSheetModel.JOIN_CHECK_MILLIS));
    }

    @Test
    public void switchingAccountsTakesDownTheOutgoingPairingCardAndStopsPolling() {
        showCode();
        assertTrue(showsText("K7MR-4PX2"));
        action(R.string.blanc_ios_settings_switch_account).performClick();
        assertNotNull(field(R.string.blanc_ios_settings_pairing_code));
        assertFalse(showsText("K7MR-4PX2"));
        assertTrue(mCalls.toString(), mCalls.contains("sync.cancelPairing []"));
        mCalls.clear();
        lookAgain();
        assertTrue(mCalls.toString(), mCalls.isEmpty());
    }

    @Test
    @org.robolectric.annotation.GraphicsMode(org.robolectric.annotation.GraphicsMode.Mode.NATIVE)
    public void pairingCodeUsesSpacedTabularDigits() {
        showCode();
        View sheet = ShadowDialog.getLatestDialog().getWindow().getDecorView();
        TextView code = sheet.findViewWithTag("sync.pairingCode");
        assertNotNull(code);
        assertEquals("'clig' 0, 'calt' 0, 'tnum' 1, 'zero' 1", code.getFontFeatureSettings());
        assertEquals(0.04f, code.getLetterSpacing(), 0.001f);
    }

    @Test
    public void disconnectDoesNotLeaveThePairingCardOnTheDisabledSheet() {
        showCode();
        View sheet = ShadowDialog.getLatestDialog().getWindow().getDecorView();
        assertNotNull(sheet.findViewWithTag("sync.pairingCode"));
        action(R.string.blanc_ios_settings_disconnect).performClick();
        AlertDialog confirm = (AlertDialog) ShadowDialog.getLatestDialog();
        reply("sync.status", "{\"enabled\":false}");
        confirm.getButton(AlertDialog.BUTTON_POSITIVE).performClick();
        shadowOf(Looper.getMainLooper()).idle();
        assertTrue(mCalls.toString(), mCalls.contains("sync.disable []"));
        assertNull(sheet.findViewWithTag("sync.pairingCode"));
    }

    // A code works once. Used by another device, it stayed on the sheet until its ten minutes ran out.
    @Test
    public void aCodeAnotherDeviceUsedIsTakenDownAndTheSheetNamesTheDevice() {
        showCode();
        assertTrue(mCalls.toString(), mCalls.contains("sync.setPairingWatch [true]"));
        lookAgain();
        assertTrue(showsText("K7MR-4PX2"));
        reply("sync.pairingState", "{\"active\":false,\"joined\":{\"name\":\"Studio\",\"platform\":\"darwin\"}}");
        lookAgain();
        assertFalse(showsText("K7MR-4PX2"));
        assertTrue(showsText(mActivity.getString(R.string.blanc_settings_sync_sheet_joined, "Studio")));
        // The runner has let the code go, so nothing asks about it or cancels it any more.
        mCalls.clear();
        lookAgain();
        ShadowDialog.getLatestDialog().dismiss();
        shadowOf(Looper.getMainLooper()).idle();
        assertEquals("[]", mCalls.toString());
    }

    @Test
    public void aDeviceThatGaveNoNameIsCalledByItsKind() {
        showCode();
        reply("sync.pairingState", "{\"active\":false,\"joined\":{\"name\":\"unknown device\",\"platform\":\"ios\"}}");
        lookAgain();
        assertTrue(showsText(mActivity.getString(R.string.blanc_settings_sync_sheet_joined,
                mActivity.getString(R.string.blanc_settings_sync_sheet_your_iphone))));
    }

    // Android ends the runner in normal use, and a new one knows of no code. The server still does.
    @Test
    public void aRunnerThatNoLongerKnowsTheCodeLeavesItUp() {
        showCode();
        reply("sync.pairingState", "{\"active\":false,\"joined\":null}");
        lookAgain();
        mReplies.put("sync.pairingState", "{\"ok\":false,\"error\":\"ended\"}");
        lookAgain();
        assertTrue(showsText("K7MR-4PX2"));
        assertFalse(shows(R.string.blanc_sync_error_server));
    }

    @Test
    public void closingTheSheetStopsAskingAboutTheCode() {
        showCode();
        ShadowDialog.getLatestDialog().dismiss();
        shadowOf(Looper.getMainLooper()).idle();
        assertTrue(mCalls.toString(), mCalls.contains("sync.cancelPairing []"));
        mCalls.clear();
        lookAgain();
        assertEquals("[]", mCalls.toString());
    }

    // The account is read only while the code can be seen.
    @Test
    public void nothingAsksAboutTheCodeWhileBlancIsInTheBackground() {
        showCode();
        mController.pause().stop();
        mCalls.clear();
        lookAgain();
        lookAgain();
        assertEquals("[sync.setPairingWatch [false]]", mCalls.toString());
        mController.restart().start().resume();
        mCalls.clear();
        lookAgain();
        assertEquals("[sync.setPairingWatch [true], sync.pairingState []]", mCalls.toString());
    }

    // Nobody would see that code, or take it back, for its ten minutes.
    @Test
    public void aCodeThatArrivesAfterTheSheetClosedIsTakenBack() {
        mHold = "sync.beginPairing";
        showCode();
        assertFalse(action(R.string.blanc_ios_settings_switch_account).isEnabled());
        assertFalse(action(R.string.blanc_ios_settings_disconnect).isEnabled());
        ShadowDialog.getLatestDialog().dismiss();
        shadowOf(Looper.getMainLooper()).idle();
        mCalls.clear();
        mHeld.onResult(mReplies.get("sync.beginPairing"));
        lookAgain();
        assertEquals("[sync.cancelPairing []]", mCalls.toString());
    }

    private View backArrow() {
        String back = mActivity.getString(R.string.blanc_pill_back);
        for (View view : views()) {
            if (view.getContentDescription() != null && back.contentEquals(view.getContentDescription())) return view;
        }
        return null;
    }

    private void connected() {
        reply("sync.status", "{\"enabled\":true,\"handle\":\"tester\",\"lastSyncedAt\":1793909442722,\"deviceNamePublished\":\"Android\"}");
    }

    // A grouped list, as the iPhone's: rows in cards, no stack of buttons.
    @Test
    public void onDrawsRowsInCardsAndNoButtons() {
        connected();
        open();
        for (View view : views()) {
            if (view instanceof Button && !(view instanceof CompoundButton)) {
                throw new AssertionError("a button: " + ((Button) view).getText());
            }
        }
        assertNotNull(action(R.string.blanc_settings_sync_sync_now));
        assertNotNull(action(R.string.blanc_ios_settings_disconnect));
        assertEquals(null, field(R.string.blanc_ios_settings_device_name));
    }

    @Test
    public void theDeviceNameRowRenamesThroughADialog() {
        connected();
        open();
        Dialog sheet = ShadowDialog.getLatestDialog();
        action(R.string.blanc_ios_settings_device_name).performClick();
        AlertDialog rename = (AlertDialog) ShadowDialog.getLatestDialog();
        EditText name = null;
        List<View> inside = new ArrayList<>();
        collect(rename.getWindow().getDecorView(), inside);
        for (View view : inside) if (view instanceof EditText e) name = e;
        assertEquals("Android", name.getText().toString());
        name.setText("Pixel");
        rename.getButton(AlertDialog.BUTTON_POSITIVE).performClick();
        // AlertDialog runs a button's handler from a message on the main loop.
        shadowOf(Looper.getMainLooper()).idle();
        assertTrue(mCalls.toString(), mCalls.contains("sync.setThisDeviceName [\"Pixel\"]"));
        // The row shows what the runner reports, so a save that didn't take shows the old name.
        List<String> shown = new ArrayList<>();
        List<View> onSheet = new ArrayList<>();
        collect(sheet.getWindow().getDecorView(), onSheet);
        for (View view : onSheet) if (view instanceof TextView t) shown.add(t.getText().toString());
        assertTrue(shown.toString(), shown.contains("Android"));
        assertFalse(shown.toString(), shown.contains("Pixel"));
    }

    @Test
    public void theSwitchesCarryTheirLabels() {
        connected();
        open();
        List<CharSequence> labels = new ArrayList<>();
        for (View view : views()) {
            // Rows without a switch keep a hidden, unlabeled one; only the shown switches count.
            if (view instanceof CompoundButton c && c.getVisibility() == View.VISIBLE) {
                labels.add(c.getContentDescription());
            }
        }
        for (int label : new int[] {R.string.blanc_ios_settings_share_tabs, R.string.blanc_shared_spaces_switch_android}) {
            String text = mActivity.getString(label);
            assertTrue(text + " has no switch labeled for TalkBack: " + labels,
                    labels.stream().anyMatch(l -> TextUtils.equals(text, l)));
        }
    }

    @Test
    public void theBackArrowClosesTheScreen() {
        open();
        Dialog sheet = ShadowDialog.getLatestDialog();
        backArrow().performClick();
        assertFalse(sheet.isShowing());
    }
}
