// Copyright 2026 Bananify Creative. MIT; see LICENSE.

package org.chromium.blanc.settings;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import android.app.Activity;
import android.content.Context;
import android.view.ViewGroup;
import android.widget.LinearLayout;
import android.widget.Switch;
import android.widget.TextView;

import androidx.preference.ListPreference;
import androidx.preference.Preference;
import androidx.preference.PreferenceManager;
import androidx.preference.PreferenceScreen;
import androidx.preference.PreferenceViewHolder;
import androidx.preference.SwitchPreferenceCompat;

import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.Robolectric;
import org.robolectric.annotation.Config;

import org.chromium.base.test.BaseRobolectricTestRunner;
import org.chromium.blanc.island.R;
import org.chromium.components.browser_ui.settings.TextMessagePreference;

import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.List;

/** Blanc's step over Chromium's Settings root (docs/android/a5a-settings-spike.md). */
@RunWith(BaseRobolectricTestRunner.class)
@Config(manifest = Config.NONE)
public class BlancSettingsScreenTest {
    private static final List<String> CHROMIUM_ROWS = List.of("settings_promo_card",
            "account_and_google_services_section", "sign_in", "google_services", "basics_section", "search_engine",
            "address_bar", "privacy", "safety_hub", "default_browser", "autofill_and_passwords", "passwords",
            "advanced_section", "tabs", "homepage", "notifications", "appearance", "glic", "accessibility",
            "content_settings", "languages", "downloads", "developer", "about_chrome");

    private final List<String> mCalls = new ArrayList<>();
    private Activity mActivity;
    private PreferenceScreen mScreen;
    private boolean mConnected;
    private boolean mDebug;
    private String mTheme = "system";
    private String mEngine = "duckduckgo";
    private String mPosition = "bottom";
    private boolean mBlocker = true;
    private Boolean mDefault = false;
    private boolean mAutofillRequested = true;
    private boolean mAutofillAllowed = true;
    private boolean mUsage;
    private boolean mTextWrap;

    private final BlancSettingsScreen.Host mHost = new BlancSettingsScreen.Host() {
        @Override public Context context() { return mActivity; }
        @Override public boolean debugBuild() { return mDebug; }
        @Override public boolean syncConnected() { return mConnected; }
        @Override public String appName() { return "Blanc"; }
        @Override public String version() { return "156.0.0.1"; }
        @Override public String visualTheme() { return VisualThemes.DEFAULT; }
        @Override public void setVisualTheme(String value) { mCalls.add("scheme " + value); }
        @Override public String theme() { return mTheme; }
        @Override public void setTheme(String value) { mTheme = value; mCalls.add("theme " + value); }
        @Override public String searchEngine() { return mEngine; }
        @Override public void setSearchEngine(String id) { mEngine = id; mCalls.add("engine " + id); }
        @Override public String islandPosition() { return mPosition; }
        @Override public void setIslandPosition(String value) { mPosition = value; mCalls.add("position " + value); }
        @Override public boolean textWrap() { return mTextWrap; }
        @Override public void setTextWrap(boolean on) { mTextWrap = on; mCalls.add("text wrap " + on); }
        @Override public boolean blockerEnabled() { return mBlocker; }
        @Override public void setBlockerEnabled(boolean on) { mBlocker = on; mCalls.add("blocker " + on); }
        @Override public void openSync() { mCalls.add("sync"); }
        @Override public void openAllowedSites() { mCalls.add("allowed"); }
        @Override public void clearSiteData() { mCalls.add("clear"); }
        @Override public void openUrl(String url) { mCalls.add("url " + url); }
        @Override public void openLicenses() { mCalls.add("licenses"); }
        @Override public void openStartPage() { mCalls.add("start page"); }
        @Override public Boolean defaultBrowser() { return mDefault; }
        @Override public void openDefaultBrowser() { mCalls.add("default browser"); }
        @Override public boolean platformAutofillAllowed() { return mAutofillAllowed; }
        @Override public boolean platformAutofillRequested() { return mAutofillRequested; }
        @Override public void setPlatformAutofillRequested(boolean on) { mAutofillRequested = on; }
        @Override public void openPasswordManagerPicker() { mCalls.add("password manager"); }
        @Override public boolean usagePing() { return mUsage; }
        @Override public void setUsagePing(boolean on) { mUsage = on; mCalls.add("usage " + on); }
        @Override public String languageSummary() { return "System (English)"; }
        @Override public void openLanguage() { mCalls.add("language"); }
        @Override public void showWelcome() { mCalls.add("welcome"); }
    };

    @Before
    public void setUp() {
        mActivity = Robolectric.buildActivity(Activity.class).setup().get();
        mScreen = new PreferenceManager(mActivity).createPreferenceScreen(mActivity);
        for (String key : CHROMIUM_ROWS) {
            Preference row = new Preference(mActivity);
            row.setKey(key);
            row.setTitle(key);
            row.setFragment("org.example." + key);
            mScreen.addPreference(row);
        }
    }

    /** The keys a person sees, in order. */
    private List<String> shown() {
        List<Preference> rows = new ArrayList<>();
        for (int i = 0; i < mScreen.getPreferenceCount(); i++) {
            if (mScreen.getPreference(i).isVisible()) rows.add(mScreen.getPreference(i));
        }
        Collections.sort(rows, Comparator.comparingInt(Preference::getOrder));
        List<String> keys = new ArrayList<>();
        for (Preference row : rows) keys.add(row.getKey());
        return keys;
    }

    private Preference row(String key) {
        Preference row = mScreen.findPreference(key);
        assertNotNull(key, row);
        return row;
    }

    @Test
    @org.robolectric.annotation.GraphicsMode(org.robolectric.annotation.GraphicsMode.Mode.NATIVE)
    public void bindingASettingAfterAHeadingResetsTheLetterforms() {
        BlancSettingsScreen.apply(mScreen, mHost);
        LinearLayout rowView = new LinearLayout(mActivity);
        TextView title = new TextView(mActivity);
        title.setId(android.R.id.title);
        rowView.addView(title);
        PreferenceViewHolder holder = PreferenceViewHolder.createInstanceForTests(rowView);
        row("blanc_appearance_section").onBindViewHolder(holder);
        assertEquals("'clig' 0, 'calt' 0, 'ss01' 1, 'ss05' 1", title.getFontFeatureSettings());
        row("blanc_start_page").onBindViewHolder(holder);
        assertEquals("'clig' 0, 'calt' 0", title.getFontFeatureSettings());
    }

    @Test
    public void rowsFollowTheLayoutOrder() {
        BlancSettingsScreen.apply(mScreen, mHost);
        assertEquals(List.of("blanc_header",
                "blanc_browsing_section", "blanc_search_engine", "blanc_default_browser",
                "blanc_platform_autofill", "blanc_choose_password_manager", "blanc_autofill_footer",
                "blanc_appearance_section", "blanc_theme", "blanc_visual_theme", "blanc_island_position", "blanc_start_page",
                "blanc_text_wrap", "blanc_text_wrap_footer",
                "blanc_privacy_section", "blanc_blocker", "blanc_blocker_footer", "blanc_allowed_sites",
                "blanc_clear_site_data", "blanc_measure_usage", "blanc_measure_usage_footer",
                "blanc_sync_section", "blanc_sync",
                "blanc_more_section", "content_settings", "notifications", "downloads", "blanc_language",
                "blanc_about_section", "blanc_version", "blanc_website", "blanc_privacy_policy", "blanc_support",
                "blanc_licenses", "blanc_show_welcome"), shown());
    }

    @Test
    public void rowsBlancDoesNotOfferAreHiddenWithNoPage() {
        BlancSettingsScreen.apply(mScreen, mHost);
        for (String key : List.of("google_services", "safety_hub", "address_bar", "tabs", "homepage", "glic",
                "about_chrome", "search_engine", "privacy", "appearance", "default_browser", "languages", "passwords",
                "autofill_and_passwords", "basics_section", "advanced_section", "developer", "accessibility")) {
            Preference row = row(key);
            assertFalse(key, row.isVisible());
            assertNull(key, row.getFragment());
        }
    }

    @Test
    public void signInAndThePromoCardAreRemoved() {
        BlancSettingsScreen.apply(mScreen, mHost);
        assertNull(mScreen.findPreference("sign_in"));
        assertNull(mScreen.findPreference("settings_promo_card"));
    }

    @Test
    public void aRowChromiumDoesNotKnowBlancAboutIsHiddenNotShown() {
        Preference future = new Preference(mActivity);
        future.setKey("some_future_google_row");
        future.setFragment("org.example.Future");
        mScreen.addPreference(future);
        BlancSettingsScreen.apply(mScreen, mHost);
        assertFalse(row("some_future_google_row").isVisible());
        assertFalse(shown().contains("some_future_google_row"));
    }

    @Test
    public void developerAppearsInADebugBuildOnly() {
        BlancSettingsScreen.apply(mScreen, mHost);
        assertFalse(shown().contains("developer"));
        mDebug = true;
        BlancSettingsScreen.apply(mScreen, mHost);
        assertTrue(shown().contains("developer"));
    }

    @Test
    public void applyingTwiceLeavesOneOfEachRow() {
        BlancSettingsScreen.apply(mScreen, mHost);
        List<String> first = shown();
        int count = mScreen.getPreferenceCount();
        BlancSettingsScreen.apply(mScreen, mHost);
        assertEquals(first, shown());
        assertEquals(count, mScreen.getPreferenceCount());
    }

    @Test
    public void aChromiumUpdateThatReAddsARemovedRowIsUndoneByTheNextApply() {
        BlancSettingsScreen.apply(mScreen, mHost);
        Preference signIn = new Preference(mActivity);
        signIn.setKey("sign_in");
        mScreen.addPreference(signIn);
        BlancSettingsScreen.apply(mScreen, mHost);
        assertNull(mScreen.findPreference("sign_in"));
    }

    @Test
    public void theSyncRowSaysConnectedOrNotConnectedAndOpensTheSheet() {
        BlancSettingsScreen.apply(mScreen, mHost);
        assertEquals("Not connected", row("blanc_sync").getSummary().toString());
        mConnected = true;
        BlancSettingsScreen.apply(mScreen, mHost);
        assertEquals("Connected", row("blanc_sync").getSummary().toString());
        row("blanc_sync").performClick();
        assertEquals(List.of("sync"), mCalls);
    }

    @Test
    public void searchEngineThemeAndPositionShowTheHostsValuesAndWriteBack() {
        BlancSettingsScreen.apply(mScreen, mHost);
        ListPreference engine = (ListPreference) row("blanc_search_engine");
        assertEquals("duckduckgo", engine.getValue());
        assertEquals(5, engine.getEntries().length);
        assertTrue(engine.callChangeListener("kagi"));
        ListPreference theme = (ListPreference) row("blanc_theme");
        assertEquals("system", theme.getValue());
        theme.callChangeListener("dark");
        ListPreference scheme = (ListPreference) row("blanc_visual_theme");
        assertEquals("golden", scheme.getValue());
        assertEquals("Blanc", scheme.getEntries()[0]);
        assertEquals(8, scheme.getEntries().length);
        scheme.callChangeListener("sage");
        ListPreference position = (ListPreference) row("blanc_island_position");
        assertEquals("bottom", position.getValue());
        position.callChangeListener("top");
        assertEquals(List.of("engine kagi", "theme dark", "scheme sage", "position top"), mCalls);
    }

    @Test
    public void previewsFitTheSettingsPaneAndRespectLargeText() {
        BlancSettingsScreen.apply(mScreen, mHost);
        assertEquals(R.layout.blanc_settings_schemes, row("blanc_visual_theme").getLayoutResource());
        assertEquals(R.layout.blanc_settings_position, row("blanc_island_position").getWidgetLayoutResource());
        assertEquals(4, SchemePreference.columns(1200, 2f, 1f));
        assertEquals(2, SchemePreference.columns(720, 2f, 1f));
        assertEquals(1, SchemePreference.columns(720, 2f, 1.6f));
    }

    /** Android's row layout gives the switch only the height of the text beside it. */
    @Test
    public void aRowIsAsTallAsItsSwitch() {
        LinearLayout row = new LinearLayout(mActivity);
        LinearLayout frame = new LinearLayout(mActivity);
        frame.setId(android.R.id.widget_frame);
        Switch control = new Switch(mActivity);
        control.setMinHeight(500);
        control.setMinimumHeight(500);
        frame.addView(control);
        row.addView(frame, new LinearLayout.LayoutParams(100, ViewGroup.LayoutParams.MATCH_PARENT));
        BlancSettingsScreen.fitWidget(PreferenceViewHolder.createInstanceForTests(row));
        assertEquals(ViewGroup.LayoutParams.WRAP_CONTENT, frame.getLayoutParams().height);
        assertEquals(0, control.getMinHeight());
        assertEquals(0, control.getMinimumHeight());
        BlancSettingsScreen.fitWidget(PreferenceViewHolder.createInstanceForTests(new LinearLayout(mActivity)));
    }

    @Test
    public void aSyncedEngineThePhoneDoesNotOfferShowsDuckDuckGoAndWritesNothing() {
        mEngine = "custom";
        BlancSettingsScreen.apply(mScreen, mHost);
        assertEquals("duckduckgo", ((ListPreference) row("blanc_search_engine")).getValue());
        assertEquals(List.of(), mCalls);
    }

    @Test
    public void theBlockerSwitchShowsAndWritesTheGlobalState() {
        BlancSettingsScreen.apply(mScreen, mHost);
        SwitchPreferenceCompat blocker = (SwitchPreferenceCompat) row("blanc_blocker");
        assertTrue(blocker.isChecked());
        blocker.callChangeListener(false);
        assertEquals(List.of("blocker false"), mCalls);
    }

    @Test
    public void autofillShowsTheSavedRequestAndWritesChanges() {
        BlancSettingsScreen.apply(mScreen, mHost);
        SwitchPreferenceCompat autofill = (SwitchPreferenceCompat) row("blanc_platform_autofill");
        assertTrue(autofill.isChecked());
        assertTrue(autofill.isEnabled());
        assertTrue(autofill.callChangeListener(false));
        assertFalse(mAutofillRequested);
        BlancSettingsScreen.apply(mScreen, mHost);
        assertFalse(autofill.isChecked());
        assertTrue(autofill.callChangeListener(true));
        assertTrue(mAutofillRequested);
    }

    @Test
    public void policyDisablesBothAutofillRowsAndPreservesTheRequestWhenLifted() {
        BlancSettingsScreen.apply(mScreen, mHost);
        SwitchPreferenceCompat autofill = (SwitchPreferenceCompat) row("blanc_platform_autofill");
        Preference picker = row("blanc_choose_password_manager");
        CharSequence summary = autofill.getSummary();
        CharSequence pickerSummary = picker.getSummary();
        mAutofillAllowed = false;
        // Policy can change after the row is drawn and before the person taps it.
        assertFalse(autofill.callChangeListener(false));
        picker.performClick();
        assertTrue(mCalls.isEmpty());
        BlancSettingsScreen.apply(mScreen, mHost);
        assertFalse(autofill.isEnabled());
        assertFalse(picker.isEnabled());
        assertFalse(autofill.isChecked());
        assertEquals("Your organization manages this setting.", autofill.getSummary().toString());
        assertEquals(autofill.getSummary(), picker.getSummary());
        assertTrue(mAutofillRequested);
        mAutofillAllowed = true;
        BlancSettingsScreen.apply(mScreen, mHost);
        assertTrue(autofill.isEnabled());
        assertTrue(autofill.isChecked());
        assertEquals(summary, autofill.getSummary());
        assertTrue(picker.isEnabled());
        assertEquals(pickerSummary, picker.getSummary());
        picker.performClick();
        assertEquals(List.of("password manager"), mCalls);
    }

    @Test
    public void allowedSitesAndClearSiteDataAndTheAboutRowsRunTheirActions() {
        BlancSettingsScreen.apply(mScreen, mHost);
        Preference picker = row("blanc_choose_password_manager");
        assertEquals("Takes effect the next time Blanc starts.", picker.getSummary().toString());
        picker.performClick();
        row("blanc_allowed_sites").performClick();
        row("blanc_clear_site_data").performClick();
        row("blanc_website").performClick();
        row("blanc_privacy_policy").performClick();
        row("blanc_support").performClick();
        row("blanc_licenses").performClick();
        assertEquals(List.of("password manager", "allowed", "clear", "url https://blanc.day", "url https://blanc.day/privacy",
                "url mailto:support@blanc.day", "licenses"), mCalls);
    }

    @Test
    public void theStartPageRowOpensTheStartPagesCustomize() {
        BlancSettingsScreen.apply(mScreen, mHost);
        assertEquals("Start Page", row("blanc_start_page").getTitle().toString());
        row("blanc_start_page").performClick();
        assertEquals(List.of("start page"), mCalls);
    }

    @Test
    public void theHeaderAndVersionRowsCarryTheNameAndVersionAndDoNothingWhenTapped() {
        BlancSettingsScreen.apply(mScreen, mHost);
        assertEquals("Blanc", row("blanc_header").getTitle().toString());
        assertEquals("156.0.0.1", row("blanc_header").getSummary().toString());
        assertEquals("156.0.0.1", row("blanc_version").getSummary().toString());
        assertFalse(row("blanc_header").isSelectable());
        assertFalse(row("blanc_version").isSelectable());
    }

    @Test
    public void blancRowsNeverWriteToSharedPreferences() {
        BlancSettingsScreen.apply(mScreen, mHost);
        for (String key : List.of("blanc_search_engine", "blanc_theme", "blanc_visual_theme", "blanc_island_position", "blanc_blocker",
                     "blanc_measure_usage", "blanc_platform_autofill")) {
            assertFalse(key, row(key).isPersistent());
        }
    }

    @Test
    public void theDefaultBrowserRowSaysWhetherBlancIsTheDefaultAndAsksAndroid() {
        BlancSettingsScreen.apply(mScreen, mHost);
        assertEquals("Default browser", row("blanc_default_browser").getTitle().toString());
        assertEquals("Not Blanc", row("blanc_default_browser").getSummary().toString());
        mDefault = true;
        BlancSettingsScreen.apply(mScreen, mHost);
        assertEquals("Blanc", row("blanc_default_browser").getSummary().toString());
        mDefault = null;
        BlancSettingsScreen.apply(mScreen, mHost);
        assertNull(row("blanc_default_browser").getSummary());
        row("blanc_default_browser").performClick();
        assertEquals(List.of("default browser"), mCalls);
    }

    @Test
    public void textWrapIsOffUntilTurnedOnAndSaysWhatItDoes() {
        BlancSettingsScreen.apply(mScreen, mHost);
        SwitchPreferenceCompat wrap = (SwitchPreferenceCompat) row("blanc_text_wrap");
        assertEquals("Text wrap", wrap.getTitle().toString());
        assertFalse(wrap.isChecked());
        assertTrue(row("blanc_text_wrap_footer").getSummary().toString().contains("zoom in"));
        assertTrue(wrap.callChangeListener(true));
        assertEquals(List.of("text wrap true"), mCalls);
        BlancSettingsScreen.apply(mScreen, mHost);
        assertTrue(((SwitchPreferenceCompat) row("blanc_text_wrap")).isChecked());
    }

    @Test
    public void measureUsageShowsTheSavedChoiceAndWritesIt() {
        BlancSettingsScreen.apply(mScreen, mHost);
        SwitchPreferenceCompat usage = (SwitchPreferenceCompat) row("blanc_measure_usage");
        assertEquals("Measure usage", usage.getTitle().toString());
        assertNull(usage.getSummary());
        assertTrue(row("blanc_measure_usage_footer").getSummary().toString().contains("Android version"));
        assertFalse(usage.isChecked());
        usage.callChangeListener(true);
        assertEquals(List.of("usage true"), mCalls);
    }

    @Test
    public void longExplanationsAreFootersUnderTheirGroupNotSwitchSummaries() {
        BlancSettingsScreen.apply(mScreen, mHost);
        assertNull(row("blanc_blocker").getSummary());
        assertNull(row("blanc_platform_autofill").getSummary());
        assertNull(row("blanc_measure_usage").getSummary());
        for (String key : List.of("blanc_autofill_footer", "blanc_blocker_footer", "blanc_measure_usage_footer")) {
            Preference footer = row(key);
            assertTrue(key, footer instanceof TextMessagePreference);
            assertFalse(key, footer.isSelectable());
            assertNull(key, footer.getTitle());
            assertEquals(key, R.layout.blanc_settings_footer, footer.getLayoutResource());
        }
        assertEquals(mActivity.getString(R.string.blanc_ios_settings_blocker_help),
                row("blanc_blocker_footer").getSummary().toString());
        assertEquals(mActivity.getString(R.string.blanc_android_settings_autofill_summary),
                row("blanc_autofill_footer").getSummary().toString());
    }

    @Test
    public void rowsThatLeaveBlancCarryTheOpensElsewhereIconAndOthersDoNot() {
        BlancSettingsScreen.apply(mScreen, mHost);
        for (String key : List.of("blanc_website", "blanc_privacy_policy", "blanc_support")) {
            assertEquals(key, R.layout.blanc_settings_open_elsewhere, row(key).getWidgetLayoutResource());
        }
        for (String key : List.of("blanc_licenses", "blanc_show_welcome", "blanc_sync", "blanc_start_page")) {
            assertEquals(key, 0, row(key).getWidgetLayoutResource());
        }
    }

    @Test
    public void languageAndShowTheWelcomeAgainRunTheirActions() {
        BlancSettingsScreen.apply(mScreen, mHost);
        assertEquals("Language", row("blanc_language").getTitle().toString());
        assertEquals("System (English)", row("blanc_language").getSummary().toString());
        assertEquals("Show the welcome again", row("blanc_show_welcome").getTitle().toString());
        row("blanc_language").performClick();
        row("blanc_show_welcome").performClick();
        assertEquals(List.of("language", "welcome"), mCalls);
    }
}
