// Copyright 2026 Bananify Creative. MIT; see LICENSE.

package org.chromium.blanc.sync;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import android.app.Activity;
import android.app.Dialog;
import android.os.Build;
import android.view.View;
import android.view.ViewGroup;
import android.widget.CheckBox;
import android.widget.RadioButton;
import android.widget.TextView;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;
import org.junit.After;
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
import org.chromium.blanc.spaces.BlancSpaces;
import org.chromium.blanc.spaces.SpaceSwitcher;
import org.chromium.blanc.spaces.SpacesController;

import java.lang.reflect.Proxy;
import java.util.ArrayList;
import java.util.List;

@RunWith(BaseRobolectricTestRunner.class)
@Config(manifest = Config.NONE)
public class SpaceSyncViewTest {
    private static final String CHOICES = "{count:24,limit:25,choices:["
            + "{id:'a',name:'Reading',tabCount:1},{id:'b',name:'Work',tabCount:4,rejoin:true},"
            + "{id:'c',name:'Archive',tabCount:501,reason:'tabs'},{id:'d',name:'Travel',shared:true}]}";
    private static final String REMOTE = "{id:'r',name:'Travel',device:'MacBook Pro',symbol:'plane',color:'#376694'}";
    private static final String TABS = "{groups:[{id:'g',name:'Flights',color:'#376694'}],"
            + "urls:['https://example.net/a','https://example.org/b'],meta:[{title:'Plane'},{title:'Hotel'}],"
            + "pinned:[true,false],groupIds:['g',null]}";

    private ActivityController<Activity> mController;
    private Activity mActivity;
    private String mApply;
    private String mProjection = TABS;
    private boolean mReject;
    private String mStatus = "{deviceName:'',deviceNamePublished:'Android'}";
    private Runnable mHeldStatus;
    private boolean mHoldStatus;

    @Before
    public void setUp() {
        mController = Robolectric.buildActivity(Activity.class).setup();
        mActivity = mController.get();
        SyncedSpaces.useBridge(new SyncedSpaces.Bridge() {
            @Override
            public boolean on() {
                return false;
            }

            @Override
            public void call(String method, String args, Callback<String> done) {
                if (method.equals("sync.status")) {
                    Runnable reply = () -> done.onResult("{ok:true,value:" + mStatus + "}");
                    if (mHoldStatus) mHeldStatus = reply;
                    else reply.run();
                    return;
                }
                String value = switch (method) {
                    case "spaces.preview" -> CHOICES;
                    case "spaces.previewSpace" -> mProjection;
                    case "spaces.apply" -> {
                        mApply = args;
                        yield mReject ? "{ok:false,error:'full'}" : "{ok:true}";
                    }
                    default -> throw new AssertionError(method);
                };
                done.onResult("{ok:true,value:" + value + "}");
            }
        });
    }

    @After
    public void tearDown() {
        SpacesController.setCurrent(null);
        SyncedSpaces.useBridge(null);
        Dialog dialog = ShadowDialog.getLatestDialog();
        if (dialog != null) dialog.dismiss();
        mController.pause().stop().destroy();
    }

    private void collect(View view, List<TextView> views) {
        if (view instanceof TextView text) views.add(text);
        if (view instanceof ViewGroup group) {
            for (int i = 0; i < group.getChildCount(); i++) collect(group.getChildAt(i), views);
        }
    }

    private List<TextView> labels() {
        List<TextView> views = new ArrayList<>();
        collect(ShadowDialog.getLatestDialog().getWindow().getDecorView(), views);
        return views;
    }

    private TextView label(String title) {
        for (TextView text : labels()) if (title.contentEquals(text.getText())) return text;
        throw new AssertionError(title);
    }

    private TextView action(int id) {
        return label(mActivity.getString(id));
    }

    private CheckBox check(String name) {
        for (TextView view : labels()) {
            if (view instanceof CheckBox box && box.getContentDescription().toString().startsWith(name + ",")) return box;
        }
        throw new AssertionError(name);
    }

    /** The real library and switcher, without opening web pages. */
    private static BlancSpaces library() {
        SpaceSwitcher.Tabs tabs = (SpaceSwitcher.Tabs) Proxy.newProxyInstance(
                SpaceSwitcher.Tabs.class.getClassLoader(), new Class<?>[] {SpaceSwitcher.Tabs.class},
                (proxy, method, args) -> {
                    if (method.getReturnType() == List.class) return List.of();
                    if (method.getReturnType() == String.class) return "";
                    return method.getReturnType() == boolean.class ? Boolean.TRUE : null;
                });
        BlancSpaces library = new BlancSpaces();
        SpacesController.setCurrent(new SpacesController(library, tabs));
        return library;
    }

    private View savePhoneRow() {
        View view = action(R.string.blanc_shared_spaces_save_this_phone);
        while (!view.hasOnClickListeners()) view = (View) view.getParent();
        return view;
    }

    @Test
    public void savingThisPhoneUsesItsModelUntilANameIsChosen() {
        BlancSpaces library = library();
        new SharedSpacesSheet(mActivity, () -> {}).show();
        savePhoneRow().performClick();
        assertEquals(Build.MODEL, library.spaces.get(0).name);
        SpacesController.current().show(null);
        mStatus = "{deviceName:'Mira\\'s Pixel',deviceNamePublished:'Android'}";
        new SharedSpacesSheet(mActivity, () -> {}).show();
        savePhoneRow().performClick();
        assertEquals("Mira's Pixel", library.spaces.get(1).name);
    }

    @Test
    public void theSaveRowWaitsForThePhonesName() {
        BlancSpaces library = library();
        mHoldStatus = true;
        new SharedSpacesSheet(mActivity, () -> {}).show();
        View row = savePhoneRow();
        row.performClick();
        assertFalse(row.isEnabled());
        assertTrue(library.spaces.isEmpty());
        mHeldStatus.run();
        assertEquals(1, library.spaces.size());
    }

    @Test
    public void copyTakesAnExtraSlotAndRejoinGivesItBack() throws JSONException {
        new SharedSpacesSheet(mActivity, () -> {}).show();
        assertTrue(check("Reading").isChecked());
        assertFalse(check("Archive").isEnabled());
        assertFalse(check("Travel").isEnabled());
        assertTrue(check("Travel").isChecked());
        assertNotNull(label(mActivity.getResources().getQuantityString(R.plurals.blanc_newtab_groups_count, 1, 1)));
        TextView confirm = action(R.string.blanc_shared_spaces_confirm);
        assertTrue(confirm.isEnabled());
        action(R.string.blanc_shared_spaces_copy).performClick();
        assertFalse(confirm.isEnabled());
        assertNotNull(label(mActivity.getString(R.string.blanc_shared_spaces_count, "26", "25")));
        action(R.string.blanc_shared_spaces_rejoin).performClick();
        assertTrue(confirm.isEnabled());
        check("Reading").performClick();
        confirm.performClick();
        JSONArray selected = new JSONArray(mApply).getJSONObject(0).getJSONArray("selections");
        assertEquals(1, selected.length());
        assertEquals("b", selected.getJSONObject(0).getString("id"));
        assertEquals("rejoin", selected.getJSONObject(0).getString("mode"));
    }

    @Test
    public void retryDoesNotRestoreOptedOutSpacesOrLoseCopyMode() {
        new SharedSpacesSheet(mActivity, () -> {}).show();
        check("Reading").performClick();
        action(R.string.blanc_shared_spaces_copy).performClick();
        mReject = true;
        action(R.string.blanc_shared_spaces_confirm).performClick();
        assertFalse(check("Reading").isChecked());
        assertTrue(((RadioButton) action(R.string.blanc_shared_spaces_copy)).isChecked());
        assertFalse(check("Archive").isEnabled());
    }

    @Test
    public void previewGroupsAndLooseTabsWithoutConnecting() throws JSONException {
        JSONObject remote = new JSONObject(REMOTE);
        mProjection = "null";
        new BringSpaceSheet(mActivity, remote).show();
        mProjection = TABS;
        action(R.string.blanc_newtab_startup_retry).performClick();
        List<TextView> all = labels();
        assertTrue(all.indexOf(label("Flights")) < all.indexOf(label("Plane")));
        assertTrue(all.indexOf(label("Plane")) < all.indexOf(label("Hotel")));
        assertEquals("Plane, " + mActivity.getString(R.string.blanc_rail_marker_pinned),
                label("Plane").getContentDescription());
        assertNotNull(label("example.org"));
        assertTrue(action(R.string.blanc_bring_space_action_android).isEnabled());
        Dialog dialog = ShadowDialog.getLatestDialog();
        dialog.findViewById(R.id.blanc_sync_back).performClick();
        assertFalse(dialog.isShowing());
        assertNull(mApply);
    }

    @Test
    public void bringingTabsKeepsGroupsAndPinsLocalAndReportsNameConflicts() throws JSONException {
        BlancSpaces library = library();
        new BringSpaceSheet(mActivity, new JSONObject(REMOTE)).show();
        action(R.string.blanc_bring_space_action_android).performClick();
        assertFalse(ShadowDialog.getLatestDialog().isShowing());
        BlancSpaces.Space copy = library.shown();
        assertNotNull(copy);
        assertNull(copy.sharedId);
        assertEquals("Travel", copy.name);
        assertEquals("Flights", copy.set.groups.get(0).name);
        assertEquals(copy.set.groups.get(0).id, copy.set.tabs.get(0).groupId);
        assertTrue(copy.set.tabs.get(0).pinned);
        assertNull(copy.set.tabs.get(1).groupId);
        new BringSpaceSheet(mActivity, new JSONObject(REMOTE)).show();
        action(R.string.blanc_bring_space_action_android).performClick();
        assertTrue(ShadowDialog.getLatestDialog().isShowing());
        assertNotNull(action(R.string.blanc_ws_error_duplicate_name));
        assertEquals(1, library.spaces.size());
        assertNull(mApply);
    }
}
