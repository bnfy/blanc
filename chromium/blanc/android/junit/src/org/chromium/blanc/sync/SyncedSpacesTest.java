// Copyright 2026 Bananify Creative. MIT; see LICENSE.

package org.chromium.blanc.sync;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;
import org.junit.After;
import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.annotation.Config;
import org.robolectric.shadows.ShadowLooper;

import org.chromium.base.Callback;
import org.chromium.base.test.BaseRobolectricTestRunner;
import org.chromium.blanc.spaces.BlancSpaces;
import org.chromium.blanc.spaces.SpaceSwitcher;
import org.chromium.blanc.spaces.SpacesController;

import java.lang.reflect.Proxy;
import java.util.ArrayList;
import java.util.List;

@RunWith(BaseRobolectricTestRunner.class)
@Config(manifest = Config.NONE)
public class SyncedSpacesTest {
    private static final class Call {
        final String method;
        final String args;
        final Callback<String> done;

        Call(String method, String args, Callback<String> done) {
            this.method = method;
            this.args = args;
            this.done = done;
        }
    }

    private final List<Call> mCalls = new ArrayList<>();
    private final BlancSpaces mLibrary = new BlancSpaces();
    private SpacesController mSpaces;
    private String mWork;

    private static SpaceSwitcher.Tabs tabs() {
        return (SpaceSwitcher.Tabs) Proxy.newProxyInstance(SpaceSwitcher.Tabs.class.getClassLoader(),
                new Class<?>[] {SpaceSwitcher.Tabs.class}, (proxy, method, args) -> {
                    Class<?> type = method.getReturnType();
                    if (type == List.class) return List.of();
                    if (type == String.class) return "";
                    return type == boolean.class ? Boolean.TRUE : null;
                });
    }

    @Before
    public void setUp() {
        SyncedSpaces.useBridge(new SyncedSpaces.Bridge() {
            @Override
            public boolean on() {
                return true;
            }

            @Override
            public void call(String method, String args, Callback<String> done) {
                if (method.equals("spaces.status")) done.onResult("{\"ok\":true,\"value\":{}}");
                else if (method.equals("spaces.remote")) done.onResult("{\"ok\":true,\"value\":[]}");
                else mCalls.add(new Call(method, args, done));
            }
        });
        SyncedSpaces.start();
        mLibrary.create("Work", BlancSpaces.COLORS[0], BlancSpaces.SYMBOLS[0]);
        mWork = mLibrary.lastCreated.id;
        mSpaces = new SpacesController(mLibrary, tabs());
        SpacesController.setCurrent(mSpaces);
    }

    @After
    public void tearDown() {
        SpacesController.setHook(null);
        SpacesController.setCurrent(null);
        SyncedSpaces.useBridge(null);
    }

    private static void answer(Call call, String value) {
        call.done.onResult("{\"ok\":true,\"value\":" + value + "}");
    }

    private Call last() {
        return mCalls.get(mCalls.size() - 1);
    }

    private void settle() {
        while (!mCalls.isEmpty() && last().method.matches("spaces\\.(push|prepare)")) {
            Call call = last();
            mCalls.clear();
            answer(call, "{\"revision\":0}");
        }
    }

    @Test
    public void aSecondPushWaitsForTheFirst() {
        SyncedSpaces.push();
        SyncedSpaces.push();
        assertEquals(1, mCalls.size());
        answer(mCalls.get(0), "{\"revision\":0}");
        assertEquals(2, mCalls.size());
    }

    @Test
    public void aSwitchWaitsForTheRunnerAndTakesWhatItBoundFirst() throws JSONException {
        mLibrary.tabBindings.clear();
        mSpaces.show(mWork);
        assertEquals("spaces.prepare", last().method);
        assertNull(mLibrary.shownId);
        JSONObject bindings = new JSONObject().put("localIds", new JSONArray().put("7"))
                .put("tabIds", new JSONArray().put("a".repeat(32)));
        answer(last(), new JSONObject().put("bindings", bindings).toString());
        assertEquals(mWork, mLibrary.shownId);
    }

    @Test
    public void aBusyRunnerIsAskedAgain() {
        SyncedSpaces.push();
        answer(mCalls.get(0), "{\"busy\":true}");
        assertEquals(1, mCalls.size());
        ShadowLooper.runUiThreadTasksIncludingDelayedTasks();
        assertEquals(2, mCalls.size());
    }

    @Test
    public void aRunnerThatNeverAnswersCantStopASwitch() {
        mSpaces.show(mWork);
        assertNull(mLibrary.shownId);
        ShadowLooper.runUiThreadTasksIncludingDelayedTasks();
        assertEquals(mWork, mLibrary.shownId);
    }

    @Test
    public void undoSaysSoUntilThePushIsTaken() throws JSONException {
        mSpaces.delete(mWork, 1);
        settle();
        mSpaces.restore(mWork);
        assertTrue(last().args.contains(mWork));
        assertEquals(mWork, new JSONArray(last().args).getJSONObject(0).getString("restoring"));
        answer(last(), "{\"stale\":true,\"revision\":1,\"rows\":"
                + new JSONArray(last().args).getJSONObject(0).getJSONArray("rows") + "}");
        assertEquals(mWork, new JSONArray(last().args).getJSONObject(0).getString("restoring"));
        answer(last(), "{\"revision\":1}");
        SyncedSpaces.push();
        assertTrue(new JSONArray(last().args).getJSONObject(0).isNull("restoring"));
        assertFalse(mLibrary.spaces.isEmpty());
    }

    private int sentRevision() throws JSONException {
        return new JSONArray(last().args).getJSONObject(0).getInt("revision");
    }

    private String sentRows() throws JSONException {
        return new JSONArray(last().args).getJSONObject(0).getJSONArray("rows").toString();
    }

    // Android ends the runner in normal use and starts it again counting its changes from nothing.
    // The phone kept its old, higher count, so the new runner took every push unchecked, over
    // changes of its own the phone hadn't heard, until its count caught up.
    @Test
    public void aRunnerStartedAgainIsCountedFromNothing() throws JSONException {
        SyncedSpaces.onEvent("spaces-library", "{\"revision\":7}");
        SyncedSpaces.push();
        assertEquals(7, sentRevision());
        // A new runner took that push: it counts fewer changes than the phone had heard.
        answer(last(), "{\"revision\":0}");
        mCalls.clear();
        SyncedSpaces.push();
        assertEquals(0, sentRevision());
        // It has changed something since, so it says so first, and the push goes again after that.
        answer(last(), "{\"stale\":true,\"revision\":1,\"rows\":" + sentRows() + "}");
        assertEquals(1, sentRevision());
        answer(last(), "{\"revision\":1}");
        mCalls.clear();
        SyncedSpaces.push();
        assertEquals(1, sentRevision());
    }

    @Test
    public void aRunnerStartedAgainThatChangedThingsInItsFirstPushIsStillCountedFromNothing()
            throws JSONException {
        SyncedSpaces.onEvent("spaces-library", "{\"revision\":7}");
        SyncedSpaces.push();
        // What it changed while it took the push arrives first here, under its own low numbers.
        SyncedSpaces.onEvent("spaces-library", "{\"revision\":1}");
        SyncedSpaces.onEvent("spaces-library", "{\"revision\":2}");
        answer(last(), "{\"revision\":2}");
        mCalls.clear();
        SyncedSpaces.push();
        assertEquals(0, sentRevision());
    }

    // The same runner never counts fewer changes than the phone has heard from it.
    @Test
    public void theSameRunnerKeepsItsCount() throws JSONException {
        SyncedSpaces.onEvent("spaces-library", "{\"revision\":7}");
        SyncedSpaces.push();
        answer(last(), "{\"revision\":7}");
        mCalls.clear();
        SyncedSpaces.push();
        assertEquals(7, sentRevision());
        // It changed something while it took this one; the phone counts that when it hears it.
        answer(last(), "{\"revision\":8}");
        mCalls.clear();
        SyncedSpaces.push();
        assertEquals(7, sentRevision());
        SyncedSpaces.onEvent("spaces-library", "{\"revision\":8}");
        answer(last(), "{\"revision\":8}");
        mCalls.clear();
        SyncedSpaces.push();
        assertEquals(8, sentRevision());
        // An answer that says nothing about the count changes nothing.
        answer(last(), "{}");
        mCalls.clear();
        SyncedSpaces.push();
        assertEquals(8, sentRevision());
    }
}
