// Copyright 2026 Bananify Creative. MIT; see LICENSE.

package org.chromium.blanc.island;

import android.content.res.Configuration;
import android.content.res.Resources;
import android.graphics.Typeface;
import android.text.SpannableString;
import android.text.Spanned;
import android.text.style.ForegroundColorSpan;
import android.text.style.RelativeSizeSpan;
import android.text.style.StyleSpan;
import android.view.HapticFeedbackConstants;
import android.view.Menu;
import android.view.View;
import android.widget.PopupMenu;

import org.chromium.base.ContextUtils;
import org.chromium.blanc.settings.StartPageCustomize;
import org.chromium.build.annotations.NullMarked;
import org.chromium.build.annotations.Nullable;

import java.util.EnumSet;
import java.util.Set;

/** Native Page Actions. Keep the localized names and order in sync with IslandMenu. */
@NullMarked
public final class IslandMenuPopup {
    /** What the entries do; the browser supplies them. */
    public interface Actions {
        void setSiteProtected(boolean on);

        void turnBlockingOn();

        void retryBlocking();

        void toggleFavorite();

        void share();

        void copyLink();

        void find();

        /** Chromium's zoom bar for the page. */
        void pageZoom();

        /** Request Desktop Website, or back to the mobile site. */
        void toggleDesktopSite();

        /** Opens the reader, or leaves it. */
        void toggleReader();

        void send();

        void newPrivateTab();

        /** Reload, or Stop while the page loads. */
        void reload();

        void openSettings();

        /** The Start Page's Customize (A5b), which the Island opens on hearing the ask. */
        default void customizeStartPage() {
            StartPageCustomize.request(ContextUtils.getAppSharedPreferences());
        }
    }

    /**
     * What only the Island can do for its menu: a new tab, and closing the private tab. The Island
     * tags its menu button with these (R.id.blanc_island_menu_actions), so each window's menu
     * acts on its own Island.
     */
    public interface IslandActions {
        void newTab();

        void closePrivateTab();
    }

    static final Set<IslandMenu.Kind> BUILT =
            EnumSet.of(IslandMenu.Kind.CLOSE_PRIVATE_TAB, IslandMenu.Kind.NEW_TAB, IslandMenu.Kind.CUSTOMIZE_START_PAGE, IslandMenu.Kind.BLOCKING, IslandMenu.Kind.BLOCKING_SETTINGS, IslandMenu.Kind.BLOCKING_UNAVAILABLE,
                    IslandMenu.Kind.FAVORITE, IslandMenu.Kind.SEND, IslandMenu.Kind.SHARE, IslandMenu.Kind.COPY_LINK,
                    IslandMenu.Kind.FIND, IslandMenu.Kind.READER, IslandMenu.Kind.PAGE_ZOOM, IslandMenu.Kind.DESKTOP_SITE,
                    IslandMenu.Kind.NEW_PRIVATE_TAB, IslandMenu.Kind.RELOAD, IslandMenu.Kind.SETTINGS);

    private static final int PROTECTION_GROUP = 1;
    private static final int LIBRARY_GROUP = 2;
    private static final int PAGE_GROUP = 3;
    private static final int READING_GROUP = 4;
    private static final int BROWSER_GROUP = 5;

    private IslandMenuPopup() {}

    /** Shows the menu for `context` under `anchor` and returns it. */
    public static PopupMenu show(View anchor, IslandMenu.Context context, Actions actions) {
        int night = anchor.getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK;
        IslandStyle style = IslandTheme.forTab(context.privateTab, night == Configuration.UI_MODE_NIGHT_YES);
        PopupMenu popup = ActionMenu.create(anchor, style);
        Menu menu = popup.getMenu();
        @Nullable IslandActions island =
                anchor.getTag(R.id.blanc_island_menu_actions) instanceof IslandActions a ? a : null;
        int order = 0;
        for (IslandMenu.Item item : IslandMenu.items(context)) {
            if (!BUILT.contains(item.kind)) continue;
            boolean islandOnly = item.kind == IslandMenu.Kind.CLOSE_PRIVATE_TAB || item.kind == IslandMenu.Kind.NEW_TAB;
            if (islandOnly && island == null) continue;
            if (item.kind == IslandMenu.Kind.BLOCKING || item.kind == IslandMenu.Kind.BLOCKING_SETTINGS
                    || item.kind == IslandMenu.Kind.BLOCKING_UNAVAILABLE) {
                order = addBlocking(menu, order, item, context, actions, anchor, style);
                continue;
            }
            final Runnable run;
            final int title;
            final int group;
            final int icon;
            switch (item.kind) {
                case CLOSE_PRIVATE_TAB:
                    group = Menu.NONE;
                    icon = R.drawable.blanc_action_close;
                    title = R.string.blanc_ios_island_close_private_tab;
                    run = () -> {
                        if (island != null) island.closePrivateTab();
                    };
                    break;
                case NEW_TAB:
                    group = BROWSER_GROUP;
                    icon = R.drawable.blanc_island_plus;
                    title = R.string.blanc_tab_new;
                    run = () -> {
                        if (island != null) island.newTab();
                    };
                    break;
                case FAVORITE:
                    group = LIBRARY_GROUP;
                    icon = R.drawable.blanc_action_heart;
                    title = item.on ? R.string.blanc_tab_menu_remove_favorite : R.string.blanc_tab_menu_save_favorite;
                    run = actions::toggleFavorite;
                    break;
                case SHARE:
                    group = PAGE_GROUP;
                    icon = R.drawable.blanc_action_share;
                    title = R.string.blanc_share_picker_share;
                    run = actions::share;
                    break;
                case SEND:
                    group = LIBRARY_GROUP;
                    icon = R.drawable.blanc_palette_sent;
                    title = R.string.blanc_tab_menu_send_to_device;
                    run = actions::send;
                    break;
                case COPY_LINK:
                    group = PAGE_GROUP;
                    icon = R.drawable.blanc_action_link;
                    title = R.string.blanc_tab_menu_copy_link;
                    run = actions::copyLink;
                    break;
                case FIND:
                    group = READING_GROUP;
                    icon = R.drawable.blanc_palette_search;
                    title = R.string.blanc_menu_find_in_page;
                    run = actions::find;
                    break;
                case READER:
                    group = READING_GROUP;
                    icon = R.drawable.blanc_palette_reader;
                    title = item.on ? R.string.blanc_reader_exit : R.string.blanc_reader_enter;
                    run = actions::toggleReader;
                    break;
                case PAGE_ZOOM:
                    group = READING_GROUP;
                    icon = R.drawable.blanc_action_zoom;
                    title = R.string.blanc_ios_island_page_zoom;
                    run = actions::pageZoom;
                    break;
                case DESKTOP_SITE:
                    group = READING_GROUP;
                    icon = item.on ? R.drawable.blanc_spaces_phone : R.drawable.blanc_action_desktop;
                    title = item.on ? R.string.blanc_ios_island_mobile_site : R.string.blanc_ios_island_desktop_site;
                    run = actions::toggleDesktopSite;
                    break;
                case RELOAD:
                    group = PAGE_GROUP;
                    icon = context.loading ? R.drawable.blanc_island_stop : R.drawable.blanc_action_reload;
                    title = context.loading ? R.string.blanc_ios_island_stop : R.string.blanc_menu_reload;
                    run = actions::reload;
                    break;
                case CUSTOMIZE_START_PAGE:
                    group = PAGE_GROUP;
                    icon = R.drawable.blanc_spaces_pencil;
                    title = R.string.blanc_newtab_customize_button;
                    run = actions::customizeStartPage;
                    break;
                case SETTINGS:
                    group = BROWSER_GROUP;
                    icon = R.drawable.blanc_palette_settings;
                    title = R.string.blanc_menu_settings;
                    run = actions::openSettings;
                    break;
                case NEW_PRIVATE_TAB:
                    group = BROWSER_GROUP;
                    icon = R.drawable.blanc_grid_private;
                    title = R.string.blanc_menu_new_private_tab;
                    run = actions::newPrivateTab;
                    break;
                default:
                    throw new IllegalStateException("Unhandled page action: " + item.kind);
            }
            int tint = item.on ? style.accent : style.text;
            ActionMenu.icon(menu.add(group, order + 1, order, title), icon, tint)
                    .setOnMenuItemClickListener(
                            menuItem -> {
                                run.run();
                                return true;
                            });
            order++;
        }
        // A light tap as the menu opens, as on the iPhone (#1463); the system skips it where haptics
        // are off.
        anchor.performHapticFeedback(HapticFeedbackConstants.CONTEXT_CLICK);
        popup.show();
        return popup;
    }

    /** The iPhone's switch, then what the page's blocker is doing, as desktop's shield says it. */
    private static int addBlocking(Menu menu, int order, IslandMenu.Item item, IslandMenu.Context context,
            Actions actions, View anchor, IslandStyle style) {
        Resources res = anchor.getResources();
        if (item.kind == IslandMenu.Kind.BLOCKING_UNAVAILABLE) {
            menu.add(PROTECTION_GROUP, order + 1, order, R.string.blanc_newtab_startup_failed).setEnabled(false);
            order++;
            ActionMenu.icon(menu.add(PROTECTION_GROUP, order + 1, order, R.string.blanc_newtab_startup_retry),
                    R.drawable.blanc_action_reload, style.text).setOnMenuItemClickListener(m -> {
                actions.retryBlocking();
                return true;
            });
            return order + 1;
        }
        boolean on = item.kind == IslandMenu.Kind.BLOCKING && item.on;
        SpannableString label = new SpannableString(res.getString(R.string.blanc_shield_ad_blocking));
        label.setSpan(new StyleSpan(Typeface.BOLD), 0, label.length(), Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
        ActionMenu.icon(menu.add(PROTECTION_GROUP, order + 1, order, label),
                on ? R.drawable.blanc_action_shield : R.drawable.blanc_action_shield_off,
                on ? style.accent : style.text).setCheckable(true).setChecked(on)
                .setOnMenuItemClickListener(m -> {
                    if (item.kind == IslandMenu.Kind.BLOCKING) {
                        actions.setSiteProtected(!on);
                    } else {
                        actions.turnBlockingOn();
                    }
                    return true;
                });
        order++;
        String status;
        if (item.kind == IslandMenu.Kind.BLOCKING_SETTINGS) {
            status = res.getString(R.string.blanc_shield_count_global_off);
        } else if (!on) {
            status = res.getString(R.string.blanc_shield_count_site_off);
        } else if (context.blockedCount > 0) {
            status = res.getQuantityString(R.plurals.blanc_shield_count_blocked, context.blockedCount, context.blockedCount);
        } else {
            status = res.getString(R.string.blanc_shield_count_none);
        }
        SpannableString detail = new SpannableString(status);
        // This is readable status text even though the row doesn't handle taps.
        detail.setSpan(new ForegroundColorSpan(TabAppearance.tint(style.text, 0xBB)),
                0, detail.length(), Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
        detail.setSpan(new RelativeSizeSpan(0.875f), 0, detail.length(), Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
        menu.add(PROTECTION_GROUP, order + 1, order, detail).setEnabled(false);
        return order + 1;
    }
}
