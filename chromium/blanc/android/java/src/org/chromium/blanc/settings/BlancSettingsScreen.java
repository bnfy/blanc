// Copyright 2026 Bananify Creative. MIT; see LICENSE.

package org.chromium.blanc.settings;

import android.content.Context;
import android.content.res.Configuration;
import android.graphics.drawable.GradientDrawable;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.CompoundButton;
import android.widget.FrameLayout;
import android.widget.TextView;
import android.widget.Toast;

import androidx.preference.ListPreference;
import androidx.preference.Preference;
import androidx.preference.PreferenceCategory;
import androidx.preference.PreferenceScreen;
import androidx.preference.PreferenceViewHolder;
import androidx.preference.SwitchPreferenceCompat;

import org.chromium.blanc.island.R;
import org.chromium.build.annotations.NullMarked;
import org.chromium.build.annotations.Nullable;
import org.chromium.components.browser_ui.settings.TextMessagePreference;

import java.util.ArrayList;
import java.util.List;
import java.util.Set;

/**
 * Blanc's step over Chromium's Settings root, run at the end of every update of that root
 * (docs/android/a5a-settings-spike.md): Chromium rows Blanc doesn't list are hidden (never removed,
 * because Chromium's own update methods look them up by key) with no page, so a wide window doesn't
 * open on one; the two rows that manage their own visibility are removed; Blanc's sections and rows
 * are added or refreshed; everything gets Blanc's order. Safe to run any number of times.
 */
@NullMarked
public final class BlancSettingsScreen {
    /** What the screen needs from the app; tests supply a fake. */
    public interface Host {
        Context context();

        boolean debugBuild();

        boolean syncConnected();

        String appName();

        String version();

        String visualTheme();

        void setVisualTheme(String value);

        String theme();

        void setTheme(String value);

        String searchEngine();

        void setSearchEngine(String id);

        String islandPosition();

        void setIslandPosition(String value);

        boolean textWrap();

        void setTextWrap(boolean on);

        boolean blockerEnabled();

        void setBlockerEnabled(boolean on);

        void openSync();

        void openAllowedSites();

        void clearSiteData();

        void openUrl(String url);

        void openLicenses();

        /** The Start Page's Customize, where its widgets, clock and wallpaper are chosen (A5b). */
        void openStartPage();

        /** Whether Blanc is the default browser, or null if Android can't say (A5c). */
        @Nullable
        Boolean defaultBrowser();

        /** Android's browser-role request, or its Default apps screen (DefaultBrowser). */
        void openDefaultBrowser();

        boolean platformAutofillAllowed();

        boolean platformAutofillRequested();

        void setPlatformAutofillRequested(boolean on);

        void openPasswordManagerPicker();

        /** The saved Measure usage choice; unsaved reads off, since nothing is sent then. */
        boolean usagePing();

        void setUsagePing(boolean on);

        /** The Language row's summary: the chosen language, or "System (…)". */
        String languageSummary();

        void openLanguage();

        /** Settings → Show the welcome again. */
        void showWelcome();
    }

    /** Above every order Chromium assigns its own rows, so Blanc's sequence is the one that shows. */
    private static final int FIRST_ORDER = 1000;
    private static final String HEADER_SECTION = "blanc_header_section";
    private static final String BLANC_PREFIX = "blanc_";
    /** Rows that leave Blanc for a browser tab or Mail, marked so with a trailing icon. */
    static final Set<String> OPENS_ELSEWHERE = Set.of("blanc_website", "blanc_privacy_policy", "blanc_support");

    private BlancSettingsScreen() {}

    public static void apply(PreferenceScreen screen, Host host) {
        SettingsLayout.State state = new SettingsLayout.State(host.debugBuild());
        Set<String> shown = SettingsLayout.shownKeys(state);
        List<Preference> children = new ArrayList<>();
        for (int i = 0; i < screen.getPreferenceCount(); i++) children.add(screen.getPreference(i));
        for (Preference child : children) {
            String key = child.getKey();
            if (key == null || shown.contains(key)) continue;
            if (SettingsLayout.isRemoved(key)) {
                screen.removePreference(child);
            } else {
                child.setVisible(false);
                child.setFragment(null);
            }
        }
        int order = FIRST_ORDER;
        for (SettingsLayout.Section section : SettingsLayout.sections(state)) {
            if (!section.key.equals(HEADER_SECTION)) {
                Preference heading = existing(screen, section.key);
                if (heading == null) {
                    heading = new SectionTitle(host.context());
                    heading.setKey(section.key);
                    heading.setPersistent(false);
                    heading.setIconSpaceReserved(false);
                    screen.addPreference(heading);
                }
                heading.setTitle(host.context().getString(sectionTitle(section.key)));
                heading.setOrder(order++);
                heading.setVisible(true);
            }
            for (String key : section.rows) {
                Preference row = existing(screen, key);
                if (row == null && key.startsWith(BLANC_PREFIX)) {
                    row = create(key, host.context());
                    screen.addPreference(row);
                }
                if (row == null) continue;
                if (key.startsWith(BLANC_PREFIX)) refresh(row, key, host);
                row.setOrder(order++);
                row.setVisible(true);
            }
        }
    }

    private static @Nullable Preference existing(PreferenceScreen screen, String key) {
        return screen.findPreference(key);
    }

    private static final class SectionTitle extends PreferenceCategory {
        SectionTitle(Context context) {
            super(context);
        }

        @Override
        public void onBindViewHolder(PreferenceViewHolder holder) {
            super.onBindViewHolder(holder);
            if (holder.findViewById(android.R.id.title) instanceof TextView title) {
                title.setTextSize(TypedValue.COMPLEX_UNIT_SP, 19);
                title.setTextAppearance(R.style.BlancTextSection);
            }
        }
    }

    /**
     * Lets a row be as tall as its switch or picture. Android gives those the height of the row's
     * text, which cut the top and bottom off both in a row with one line.
     */
    static void fitWidget(PreferenceViewHolder holder) {
        if (!(holder.findViewById(android.R.id.widget_frame) instanceof ViewGroup frame)) return;
        ViewGroup.LayoutParams size = frame.getLayoutParams();
        if (size.height != ViewGroup.LayoutParams.WRAP_CONTENT) {
            size.height = ViewGroup.LayoutParams.WRAP_CONTENT;
            frame.setLayoutParams(size);
        }
        // The row is the target, so the switch needs no touch height of its own.
        if (frame.getChildAt(0) instanceof CompoundButton control) {
            control.setMinHeight(0);
            control.setMinimumHeight(0);
        }
    }

    // Only preferences created by Blanc bind these appearances. Chromium owns
    // the other rows on the same screen, including their native dialogs.
    private static void styleRow(PreferenceViewHolder holder) {
        if (holder.findViewById(android.R.id.title) instanceof TextView title) {
            title.setTextAppearance(R.style.BlancTextLabel);
        }
        if (holder.findViewById(android.R.id.summary) instanceof TextView summary) {
            summary.setTextAppearance(R.style.BlancTextBody);
        }
    }

    private static final class PlainRow extends Preference {
        PlainRow(Context context) {
            super(context);
        }

        @Override
        public void onBindViewHolder(PreferenceViewHolder holder) {
            super.onBindViewHolder(holder);
            styleRow(holder);
        }
    }

    private static class ChoiceRow extends ListPreference {
        ChoiceRow(Context context) {
            super(context);
        }

        @Override
        public void onBindViewHolder(PreferenceViewHolder holder) {
            super.onBindViewHolder(holder);
            styleRow(holder);
        }
    }

    private static final class SwitchRow extends SwitchPreferenceCompat {
        SwitchRow(Context context) {
            super(context);
        }

        @Override
        public void onBindViewHolder(PreferenceViewHolder holder) {
            super.onBindViewHolder(holder);
            styleRow(holder);
            fitWidget(holder);
        }
    }

    /** The preview follows the saved preference. The native single-choice dialog owns edits. */
    private static final class PositionPreference extends ChoiceRow {
        private String mScheme = VisualThemes.DEFAULT;

        PositionPreference(Context context) {
            super(context);
            setWidgetLayoutResource(R.layout.blanc_settings_position);
        }

        @Override
        public void onBindViewHolder(PreferenceViewHolder holder) {
            super.onBindViewHolder(holder);
            fitWidget(holder);
            View phone = holder.findViewById(R.id.blanc_settings_phone);
            View island = holder.findViewById(R.id.blanc_settings_island);
            if (phone == null || island == null) return;
            float dp = phone.getResources().getDisplayMetrics().density;
            int night = phone.getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK;
            VisualThemes.Palette palette = VisualThemes.colors(mScheme, night == Configuration.UI_MODE_NIGHT_YES, false);
            GradientDrawable screen = new GradientDrawable();
            screen.setCornerRadius(12 * dp);
            screen.setColor(palette.canvas);
            screen.setStroke(Math.round(dp), palette.separator);
            phone.setBackground(screen);
            GradientDrawable bar = new GradientDrawable();
            bar.setCornerRadius(8 * dp);
            bar.setColor(palette.surface);
            bar.setStroke(Math.round(dp), palette.separator);
            island.setBackground(bar);
            FrameLayout.LayoutParams params = (FrameLayout.LayoutParams) island.getLayoutParams();
            params.gravity = "top".equals(getValue()) ? Gravity.TOP : Gravity.BOTTOM;
            island.setLayoutParams(params);
        }
    }

    private static int sectionTitle(String key) {
        switch (key) {
            case "blanc_browsing_section":
                return R.string.blanc_settings_general_cards_browsing;
            case "blanc_appearance_section":
                return R.string.blanc_settings_general_cards_appearance;
            case "blanc_privacy_section":
                return R.string.blanc_ios_settings_privacy;
            case "blanc_sync_section":
                return R.string.blanc_settings_nav_sync;
            case "blanc_more_section":
                return R.string.blanc_android_settings_more;
            default:
                return R.string.blanc_ios_settings_about;
        }
    }

    private static Preference create(String key, Context context) {
        Preference row;
        switch (key) {
            case "blanc_visual_theme":
                row = new SchemePreference(context);
                break;
            case "blanc_island_position":
                row = new PositionPreference(context);
                break;
            case "blanc_search_engine":
            case "blanc_theme":
                row = new ChoiceRow(context);
                break;
            case "blanc_blocker":
            case "blanc_platform_autofill":
            case "blanc_measure_usage":
            case "blanc_text_wrap":
                row = new SwitchRow(context);
                break;
            case "blanc_autofill_footer":
            case "blanc_blocker_footer":
            case "blanc_measure_usage_footer":
            case "blanc_text_wrap_footer":
                // Chromium's explanatory text: no card, and it ends the card above it.
                row = new TextMessagePreference(context, null);
                row.setLayoutResource(R.layout.blanc_settings_footer);
                break;
            default:
                row = key.equals("blanc_header") ? new Preference(context) : new PlainRow(context);
                break;
        }
        row.setKey(key);
        row.setPersistent(false);
        row.setIconSpaceReserved(false);
        if (key.equals("blanc_header")) row.setLayoutResource(R.layout.blanc_settings_header);
        if (OPENS_ELSEWHERE.contains(key)) row.setWidgetLayoutResource(R.layout.blanc_settings_open_elsewhere);
        return row;
    }

    private static void refresh(Preference row, String key, Host host) {
        Context context = host.context();
        switch (key) {
            case "blanc_header":
                row.setSelectable(false);
                row.setTitle(host.appName());
                row.setSummary(host.version());
                break;
            case "blanc_search_engine":
                ListPreference engine = (ListPreference) row;
                List<SearchEngines.Engine> engines = SearchEngines.all();
                CharSequence[] labels = new CharSequence[engines.size()];
                CharSequence[] ids = new CharSequence[engines.size()];
                for (int i = 0; i < engines.size(); i++) {
                    labels[i] = engines.get(i).label;
                    ids[i] = engines.get(i).id;
                }
                list(engine, R.string.blanc_settings_general_search_engine_label, labels, ids,
                        SearchEngines.shown(host.searchEngine()), host::setSearchEngine);
                break;
            case "blanc_visual_theme":
                list((ListPreference) row, R.string.blanc_android_settings_visual_theme,
                        VisualThemes.NAMES.toArray(new CharSequence[0]),
                        VisualThemes.IDS.toArray(new CharSequence[0]), host.visualTheme(), host::setVisualTheme);
                break;
            case "blanc_theme":
                list((ListPreference) row, R.string.blanc_settings_general_theme_label,
                        new CharSequence[] {context.getString(R.string.blanc_settings_general_theme_system),
                                context.getString(R.string.blanc_settings_general_theme_light),
                                context.getString(R.string.blanc_settings_general_theme_dark)},
                        new CharSequence[] {"system", "light", "dark"}, host.theme(), host::setTheme);
                break;
            case "blanc_island_position":
                ((PositionPreference) row).mScheme = host.visualTheme();
                list((ListPreference) row, R.string.blanc_android_settings_island_position,
                        new CharSequence[] {context.getString(R.string.blanc_android_settings_island_position_top),
                                context.getString(R.string.blanc_android_settings_island_position_bottom)},
                        new CharSequence[] {"top", "bottom"}, host.islandPosition(), host::setIslandPosition);
                break;
            case "blanc_blocker":
                SwitchPreferenceCompat blocker = (SwitchPreferenceCompat) row;
                blocker.setTitle(R.string.blanc_ios_settings_blocker);
                blocker.setIcon(R.drawable.blanc_blocker_shield);
                blocker.setChecked(host.blockerEnabled());
                blocker.setOnPreferenceChangeListener((p, value) -> {
                    host.setBlockerEnabled((Boolean) value);
                    return true;
                });
                break;
            case "blanc_blocker_footer":
                row.setSummary(R.string.blanc_ios_settings_blocker_help);
                break;
            case "blanc_autofill_footer":
                row.setSummary(R.string.blanc_android_settings_autofill_summary);
                break;
            case "blanc_measure_usage_footer":
                row.setSummary(R.string.blanc_android_welcome_measure_usage_help);
                break;
            case "blanc_default_browser":
                action(row, R.string.blanc_ios_default_browser_row, 0, host::openDefaultBrowser);
                Boolean isDefault = host.defaultBrowser();
                row.setSummary(isDefault == null ? null
                                : isDefault ? host.appName()
                                            : context.getString(R.string.blanc_ios_default_browser_not_blanc));
                break;
            case "blanc_platform_autofill":
                SwitchPreferenceCompat autofill = (SwitchPreferenceCompat) row;
                boolean allowed = host.platformAutofillAllowed();
                autofill.setTitle(R.string.blanc_android_settings_autofill_title);
                // What it does is the group's explanation (blanc_autofill_footer); the row says only
                // when policy holds it.
                autofill.setSummary(allowed ? null : context.getString(R.string.blanc_android_settings_autofill_managed));
                autofill.setEnabled(allowed);
                autofill.setChecked(allowed && host.platformAutofillRequested());
                autofill.setOnPreferenceChangeListener((p, value) -> {
                    if (!host.platformAutofillAllowed()) return false;
                    host.setPlatformAutofillRequested((Boolean) value);
                    Toast.makeText(context, R.string.blanc_android_settings_autofill_restart,
                            Toast.LENGTH_SHORT).show();
                    return true;
                });
                break;
            case "blanc_choose_password_manager":
                boolean pickerAllowed = host.platformAutofillAllowed();
                row.setEnabled(pickerAllowed);
                action(row, R.string.blanc_android_settings_autofill_choose,
                        pickerAllowed ? R.string.blanc_android_settings_autofill_choose_summary
                                      : R.string.blanc_android_settings_autofill_managed,
                        () -> {
                            if (host.platformAutofillAllowed()) host.openPasswordManagerPicker();
                        });
                break;
            case "blanc_measure_usage":
                SwitchPreferenceCompat usage = (SwitchPreferenceCompat) row;
                usage.setTitle(R.string.blanc_ios_welcome_measure_usage);
                usage.setChecked(host.usagePing());
                usage.setOnPreferenceChangeListener((p, value) -> {
                    host.setUsagePing((Boolean) value);
                    return true;
                });
                break;
            case "blanc_text_wrap":
                SwitchPreferenceCompat wrap = (SwitchPreferenceCompat) row;
                wrap.setTitle(R.string.blanc_android_settings_text_wrap);
                wrap.setChecked(host.textWrap());
                wrap.setOnPreferenceChangeListener((p, value) -> {
                    host.setTextWrap((Boolean) value);
                    return true;
                });
                break;
            case "blanc_text_wrap_footer":
                row.setSummary(R.string.blanc_android_settings_text_wrap_help);
                break;
            case "blanc_language":
                action(row, R.string.blanc_settings_language_label, 0, host::openLanguage);
                row.setSummary(host.languageSummary());
                break;
            case "blanc_show_welcome":
                action(row, R.string.blanc_ios_welcome_show_again, 0, host::showWelcome);
                break;
            case "blanc_start_page":
                action(row, R.string.blanc_settings_general_cards_start_page, 0, host::openStartPage);
                break;
            case "blanc_allowed_sites":
                action(row, R.string.blanc_ios_settings_exceptions, 0, host::openAllowedSites);
                break;
            case "blanc_clear_site_data":
                action(row, R.string.blanc_settings_privacy_clear_browsing_data,
                        R.string.blanc_settings_privacy_removes_cookies_cache_and, host::clearSiteData);
                break;
            case "blanc_sync":
                action(row, R.string.blanc_settings_nav_sync, 0, host::openSync);
                row.setSummary(host.syncConnected() ? R.string.blanc_ios_settings_connected
                                                    : R.string.blanc_ios_settings_not_connected);
                break;
            case "blanc_version":
                row.setTitle(R.string.blanc_ios_settings_version);
                row.setSummary(host.version());
                row.setSelectable(false);
                break;
            case "blanc_website":
                action(row, R.string.blanc_ios_settings_website, 0, () -> host.openUrl("https://blanc.day"));
                break;
            case "blanc_privacy_policy":
                action(row, R.string.blanc_ios_settings_privacy_policy, 0,
                        () -> host.openUrl("https://blanc.day/privacy"));
                break;
            case "blanc_support":
                action(row, R.string.blanc_ios_settings_support, 0, () -> host.openUrl("mailto:support@blanc.day"));
                break;
            default:
                action(row, R.string.blanc_android_settings_open_source_licenses, 0, host::openLicenses);
                break;
        }
    }

    private interface Chosen {
        void on(String value);
    }

    private static void list(ListPreference row, int title, CharSequence[] labels, CharSequence[] values, String current,
            Chosen chosen) {
        row.setTitle(title);
        row.setDialogTitle(title);
        row.setEntries(labels);
        row.setEntryValues(values);
        row.setValue(current);
        row.setSummaryProvider(ListPreference.SimpleSummaryProvider.getInstance());
        row.setOnPreferenceChangeListener((p, value) -> {
            chosen.on((String) value);
            return true;
        });
    }

    private static void action(Preference row, int title, int summary, Runnable run) {
        row.setTitle(title);
        if (summary != 0) row.setSummary(summary);
        row.setOnPreferenceClickListener(p -> {
            run.run();
            return true;
        });
    }
}
