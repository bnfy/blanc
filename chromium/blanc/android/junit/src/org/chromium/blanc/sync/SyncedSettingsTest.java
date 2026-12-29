// Copyright 2026 Bananify Creative. MIT; see LICENSE.

package org.chromium.blanc.sync;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;

import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.annotation.Config;

import org.chromium.base.test.BaseRobolectricTestRunner;

import java.util.Map;
import java.util.Set;

@RunWith(BaseRobolectricTestRunner.class)
@Config(manifest = Config.NONE)
public class SyncedSettingsTest {
    private static final Map<String, String> DARK = Map.of("theme", "dark", "adblockEnabled", "true");
    private static final Map<String, String> LIGHT = Map.of("theme", "light", "adblockEnabled", "true");
    /** The runner's settings some device set; the rest are its defaults, which nobody chose. */
    private static final Set<String> CHOSEN = Set.of("theme", "adblockEnabled", "searchEngine");

    @Test
    public void schemeAndModeHaveIndependentClocks() {
        assertEquals("golden", SyncedSettings.resolvedScheme("champagne", "legacy"));
        assertEquals("champagne", SyncedSettings.resolvedScheme("champagne", "v2:new"));
        Map<String, String> fresh = Map.of("visualTheme", "golden");
        assertTrue(SyncedSettings.plan(fresh, Map.of(), Map.of(), Set.of()).publish.isEmpty());
        Map<String, String> choice = Map.of("visualTheme", "champagne");
        assertEquals(choice, SyncedSettings.plan(choice, Map.of(), fresh, Set.of()).publish);
        assertEquals(choice, SyncedSettings.plan(choice, fresh, fresh, Set.of("visualTheme")).publish);
        assertEquals(choice, SyncedSettings.plan(fresh, choice, fresh, Set.of("visualTheme")).apply);
        Map<String, String> unknown = Map.of("visualTheme", "future");
        SyncedSettings.Plan plan = SyncedSettings.plan(fresh, unknown, fresh, Set.of("visualTheme"));
        assertTrue(plan.apply.isEmpty());
        assertTrue(plan.publish.isEmpty());
    }

    @Test
    public void aRemoteChangeApplies() {
        SyncedSettings.Plan plan = SyncedSettings.plan(LIGHT, DARK, LIGHT, CHOSEN);
        assertEquals(Map.of("theme", "dark"), plan.apply);
        assertTrue(plan.publish.isEmpty());
    }

    @Test
    public void aLocalChangePublishes() {
        SyncedSettings.Plan plan = SyncedSettings.plan(DARK, LIGHT, LIGHT, CHOSEN);
        assertEquals(Map.of("theme", "dark"), plan.publish);
        assertTrue(plan.apply.isEmpty());
    }

    @Test
    public void bothChangedLetsTheRunnerDecide() {
        SyncedSettings.Plan plan = SyncedSettings.plan(DARK, Map.of("theme", "system", "adblockEnabled", "true"), LIGHT, CHOSEN);
        assertEquals(Map.of("theme", "system"), plan.apply);
        assertTrue(plan.publish.isEmpty());
    }

    @Test
    public void aValueThisPhoneCantShowIsLeftAlone() {
        SyncedSettings.Plan plan = SyncedSettings.plan(LIGHT, Map.of("theme", "sepia", "adblockEnabled", "true"), LIGHT, CHOSEN);
        assertTrue(plan.apply.isEmpty());
        assertTrue(plan.publish.isEmpty());
    }

    @Test
    public void aKeyThisPhoneDoesntHaveIsLeftAlone() {
        SyncedSettings.Plan plan = SyncedSettings.plan(LIGHT, Map.of("theme", "light", "adblockEnabled", "true", "newtabLayout", "shelf"), LIGHT, CHOSEN);
        assertTrue(plan.apply.isEmpty());
        assertTrue(plan.publish.isEmpty());
    }

    @Test
    public void nothingAgreedYetTakesTheRunners() {
        SyncedSettings.Plan plan = SyncedSettings.plan(LIGHT, DARK, Map.of(), CHOSEN);
        assertEquals(Map.of("theme", "dark"), plan.apply);
        assertTrue(plan.publish.isEmpty());
    }

    // Sync was just turned on: the runner holds its defaults, and the phone its owner's choices.
    @Test
    public void nothingAgreedYetKeepsThePhonesOverADefaultNobodyChose() {
        SyncedSettings.Plan plan = SyncedSettings.plan(withEngine(DARK, "kagi"),
                withEngine(Map.of("theme", "system", "adblockEnabled", "true"), "duckduckgo"), Map.of(), Set.of());
        assertEquals(Map.of("theme", "dark", "searchEngine", "kagi"), plan.publish);
        assertTrue(plan.apply.isEmpty());
    }

    @Test
    public void onceAgreedADefaultNobodyChoseIsARemoteChangeLikeAnyOther() {
        SyncedSettings.Plan plan = SyncedSettings.plan(LIGHT, DARK, LIGHT, Set.of());
        assertEquals(Map.of("theme", "dark"), plan.apply);
        assertTrue(plan.publish.isEmpty());
    }

    private static Map<String, String> withEngine(Map<String, String> base, String engine) {
        Map<String, String> out = new java.util.HashMap<>(base);
        out.put("searchEngine", engine);
        return out;
    }

    @Test
    public void aKnownEngineFromAnotherDeviceIsApplied() {
        SyncedSettings.Plan plan = SyncedSettings.plan(withEngine(LIGHT, "duckduckgo"), withEngine(LIGHT, "kagi"),
                withEngine(LIGHT, "duckduckgo"), CHOSEN);
        assertEquals(Map.of("searchEngine", "kagi"), plan.apply);
        assertTrue(plan.publish.isEmpty());
    }

    @Test
    public void aLocalEngineChangePublishes() {
        SyncedSettings.Plan plan = SyncedSettings.plan(withEngine(LIGHT, "brave"), withEngine(LIGHT, "duckduckgo"),
                withEngine(LIGHT, "duckduckgo"), CHOSEN);
        assertEquals(Map.of("searchEngine", "brave"), plan.publish);
        assertTrue(plan.apply.isEmpty());
    }

    @Test
    public void aCustomEngineIsNeitherAppliedNorRepublished() {
        for (String agreed : new String[] {"duckduckgo", "kagi", "custom"}) {
            SyncedSettings.Plan plan = SyncedSettings.plan(withEngine(LIGHT, "kagi"), withEngine(LIGHT, "custom"),
                    withEngine(LIGHT, agreed), CHOSEN);
            assertTrue(agreed, plan.apply.isEmpty());
            if (!agreed.equals("custom")) assertTrue(agreed, plan.publish.isEmpty());
        }
    }
}
