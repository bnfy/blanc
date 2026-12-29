// Copyright 2026 Bananify Creative. MIT; see LICENSE.

package org.chromium.blanc.grid;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.Dialog;
import android.content.res.ColorStateList;
import android.content.res.Configuration;
import android.content.res.Resources;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.ColorDrawable;
import android.graphics.drawable.GradientDrawable;
import android.graphics.drawable.InsetDrawable;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.text.TextUtils;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.Menu;
import android.view.MotionEvent;
import android.view.SubMenu;
import android.view.VelocityTracker;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.view.accessibility.AccessibilityNodeInfo;
import android.widget.FrameLayout;
import android.widget.ImageButton;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.PopupMenu;
import android.widget.ScrollView;
import android.widget.TextView;

import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import androidx.core.widget.TextViewCompat;

import org.chromium.blanc.island.ActionMenu;
import org.chromium.blanc.island.IslandStyle;
import org.chromium.blanc.island.IslandTheme;
import org.chromium.blanc.island.IslandSwipe;
import org.chromium.blanc.island.R;
import org.chromium.blanc.island.TabAppearance;
import org.chromium.blanc.spaces.BlancSpaces;
import org.chromium.blanc.spaces.SpacesCard;
import org.chromium.blanc.spaces.SpacesController;
import org.chromium.blanc.tabs.BlancTabs;
import org.chromium.blanc.tabs.CardSwipe;
import org.chromium.blanc.tabs.GroupColors;
import org.chromium.blanc.tabs.TabSections;
import org.chromium.blanc.tabs.TabStore;
import org.chromium.build.annotations.NullMarked;
import org.chromium.build.annotations.Nullable;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;

/**
 * The tab overview: "Open tabs" and the count with Done; the tabs as
 * cards in columns sized to the window, groups under their headers (a folded group is one
 * "tucked away" row), private tabs as their own section; a card's tap switches to it, its × or a
 * swipe left closes it with Undo for five seconds, and regular and private tab actions at the bottom.
 */
@NullMarked
public final class TabGrid extends Dialog {
    /** Page images for the cards (Chromium's TabContentManager on the phone). */
    public interface Thumbnails {
        interface Done {
            void onResult(@Nullable Bitmap image);
        }

        void get(String tabId, int widthPx, Done done);
    }

    /** One drawn card, for tests and TalkBack. */
    public static final class Card {
        public final String id;
        public final String title;
        public final boolean active;
        public final View view;
        public final View close;

        Card(String id, String title, boolean active, View view, View close) {
            this.id = id;
            this.title = title;
            this.active = active;
            this.view = view;
            this.close = close;
        }
    }

    private static final String PAGES = "chrome://blanc/";
    private static final int MOVE_GROUP = 1;
    private static final int REMOVE_GROUP = 2;
    private static final int CLOSE_ACTION = R.id.blanc_grid_close_action;

    /** The owning window supplies the live pair. A grid never stores another tab's page. */
    public interface Splits {
        void start(String first, String second);
        boolean contains(String id);
        void focus(String id);
    }

    private final @Nullable Splits mSplit;
    private final Activity mActivity;
    private final BlancTabs mTabs;
    private final Thumbnails mThumbnails;
    private IslandStyle mStyle;
    private final float mDensity;
    private final FrameLayout mSpaceTile;
    private final TextView mTitle;
    private final TextView mCount;
    private final TextView mDone;
    private final LinearLayout mContent;
    private final TextView mNewTab;
    private final ImageButton mPrivateTab;
    private int mColumns;
    private final LinearLayout mBanner;
    private final TextView mBannerText;
    private final TextView mUndo;
    private final Handler mHandler = new Handler(Looper.getMainLooper());
    // BlancTabs ends the Undo itself; this only takes the banner away.
    private final Runnable mExpire = this::hideBanner;
    private final List<Card> mCards = new ArrayList<>();
    private final Map<String, View> mGroupHeaders = new HashMap<>();
    private final List<String> mGroupNames = new ArrayList<>();
    private final List<String> mTucked = new ArrayList<>();
    private final List<String> mHeadings = new ArrayList<>();

    private TabGrid(Activity activity, BlancTabs tabs, @Nullable Splits splits, Thumbnails thumbnails) {
        super(activity, android.R.style.Theme_DeviceDefault_NoActionBar);
        mActivity = activity;
        mTabs = tabs;
        mThumbnails = thumbnails;
        mSplit = splits;
        Resources res = activity.getResources();
        mDensity = res.getDisplayMetrics().density;
        boolean dark = (res.getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK)
                == Configuration.UI_MODE_NIGHT_YES;
        mStyle = IslandTheme.forTab(tabs.privateSelected(), dark);

        FrameLayout frame = new FrameLayout(activity);
        frame.setBackgroundColor(mStyle.canvas);
        LinearLayout root = new LinearLayout(activity);
        root.setOrientation(LinearLayout.VERTICAL);
        frame.addView(root, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        frame.setFitsSystemWindows(true);

        LinearLayout header = new LinearLayout(activity);
        header.setGravity(Gravity.CENTER_VERTICAL);
        header.setPadding(dp(20), dp(12), dp(20), dp(12));
        mSpaceTile = new FrameLayout(activity);
        mSpaceTile.setPaddingRelative(0, 0, dp(10), 0);
        header.addView(mSpaceTile);
        mTitle = text(activity.getString(R.string.blanc_ios_tabs_open_tabs), 24, mStyle.text);
        mTitle.setTypeface(Typeface.DEFAULT_BOLD);
        mTitle.setMaxLines(1);
        mTitle.setAccessibilityHeading(true);
        mCount = TabAppearance.count(activity, 0, mStyle.text);
        header.addView(mTitle, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1));
        LinearLayout.LayoutParams countLp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        countLp.setMarginStart(dp(8));
        countLp.setMarginEnd(dp(12));
        header.addView(mCount, countLp);
        mDone = text(activity.getString(R.string.blanc_ws_editor_done), 16, mStyle.text);
        mDone.setTypeface(Typeface.DEFAULT_BOLD);
        mDone.setGravity(Gravity.CENTER);
        mDone.setMinWidth(dp(48));
        mDone.setMinHeight(dp(48));
        mDone.setPadding(dp(16), 0, dp(16), 0);
        mDone.setOnClickListener(v -> dismiss());
        header.addView(mDone);
        root.addView(header);

        ScrollView scroll = new ScrollView(activity);
        mContent = new LinearLayout(activity);
        mContent.setOrientation(LinearLayout.VERTICAL);
        mContent.setPadding(dp(20), dp(8), dp(20), dp(20));
        mColumns = CardSwipe.columns(res.getConfiguration().screenWidthDp);
        scroll.addOnLayoutChangeListener((v, l, t, r, b, oldL, oldT, oldR, oldB) -> {
            int columns = CardSwipe.columns(Math.round(v.getWidth() / mDensity));
            if (columns != mColumns) {
                mColumns = columns;
                v.post(this::render);
            }
        });
        scroll.addView(mContent);
        root.addView(scroll, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1));

        mNewTab = text(activity.getString(R.string.blanc_tab_new), 16, mStyle.text);
        mNewTab.setTypeface(Typeface.DEFAULT_BOLD);
        mNewTab.setGravity(Gravity.CENTER);
        mNewTab.setPadding(dp(22), 0, dp(22), 0);
        mNewTab.setMinHeight(dp(52));
        mNewTab.setCompoundDrawablesRelativeWithIntrinsicBounds(R.drawable.blanc_island_plus, 0, 0, 0);
        mNewTab.setCompoundDrawablePadding(dp(8));
        mNewTab.setOnClickListener(v -> {
            mTabs.newTab();
            dismiss();
        });
        mPrivateTab = new ImageButton(activity);
        mPrivateTab.setImageResource(R.drawable.blanc_grid_private);
        mPrivateTab.setContentDescription(activity.getString(R.string.blanc_menu_new_private_tab));
        mPrivateTab.setTooltipText(mPrivateTab.getContentDescription());
        mPrivateTab.setOnClickListener(v -> {
            mTabs.newPrivateTab();
            dismiss();
        });
        LinearLayout actions = new LinearLayout(activity);
        actions.setPadding(dp(16), dp(10), dp(16), dp(14));
        actions.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams primary = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT, 1);
        primary.setMarginEnd(dp(12));
        actions.addView(mNewTab, primary);
        actions.addView(mPrivateTab, new LinearLayout.LayoutParams(dp(52), dp(52)));
        LinearLayout.LayoutParams actionRow = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        actionRow.gravity = Gravity.CENTER_HORIZONTAL;
        root.addView(actions, actionRow);

        mBanner = new LinearLayout(activity);
        mBanner.setGravity(Gravity.CENTER_VERTICAL);
        mBannerText = new TextView(activity);
        mBanner.addView(mBannerText, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT, 1));
        mUndo = new TextView(activity);
        mUndo.setText(R.string.blanc_menu_undo);
        TabAppearance.styleUndo(mBanner, mBannerText, mUndo, mStyle, R.drawable.blanc_palette_history);
        mUndo.setOnClickListener(v -> {
            mHandler.removeCallbacks(mExpire);
            mTabs.undoClose();
            render();
        });
        mBanner.addView(mUndo);
        FrameLayout.LayoutParams bannerLp = new FrameLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT,
                ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.BOTTOM | Gravity.CENTER_HORIZONTAL);
        bannerLp.bottomMargin = dp(76);
        mBanner.setVisibility(View.GONE);
        frame.addView(mBanner, bannerLp);

        requestWindowFeature(Window.FEATURE_NO_TITLE);
        setContentView(frame);
        IslandTheme.observe(frame, () -> {
            mStyle = IslandTheme.forTab(mTabs.privateSelected(), dark);
            Window current = getWindow();
            if (current != null) current.setBackgroundDrawable(new ColorDrawable(mStyle.canvas));
            frame.setBackgroundColor(mStyle.canvas);
            mTitle.setTextColor(mStyle.text);
            applyControlColors();
            TabAppearance.styleUndo(mBanner, mBannerText, mUndo, mStyle, R.drawable.blanc_palette_history);
            render();
        });
        Window window = getWindow();
        if (window != null) {
            window.setBackgroundDrawable(new ColorDrawable(mStyle.canvas));
            window.setLayout(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT);
        }
        applyControlColors();
        // A tab moved to a Space, here or from the card, leaves the grid at once.
        Runnable spacesChanged = this::render;
        SpacesController spaces = SpacesController.current();
        if (spaces != null) spaces.addListener(spacesChanged);
        setOnDismissListener(d -> {
            mHandler.removeCallbacks(mExpire);
            if (spaces != null) spaces.removeListener(spacesChanged);
        });
        render();
    }

    public static TabGrid show(Activity activity, BlancTabs tabs, Thumbnails thumbnails) {
        return show(activity, tabs, null, thumbnails);
    }

    public static TabGrid show(Activity activity, BlancTabs tabs, @Nullable Splits splits, Thumbnails thumbnails) {
        TabGrid grid = new TabGrid(activity, tabs, splits, thumbnails);
        grid.show();
        return grid;
    }

    // For tests and the browser.

    public TextView title() {
        return mTitle;
    }

    public TextView count() {
        return mCount;
    }

    public View doneButton() {
        return mDone;
    }

    public View newTabButton() {
        return mNewTab;
    }

    public View privateTabButton() {
        return mPrivateTab;
    }

    public View undoButton() {
        return mUndo;
    }

    public List<Card> cards() {
        return new ArrayList<>(mCards);
    }

    public List<String> groupNames() {
        return new ArrayList<>(mGroupNames);
    }

    public List<String> tuckedRows() {
        return new ArrayList<>(mTucked);
    }

    public List<String> sectionHeadings() {
        return new ArrayList<>(mHeadings);
    }

    public View groupHeader(String name) {
        View view = mGroupHeaders.get(name);
        if (view == null) throw new IllegalArgumentException(name);
        return view;
    }

    /** The banner's text while Undo lasts; null when it's hidden. */
    public @Nullable String bannerText() {
        return mBanner.getVisibility() == View.VISIBLE ? mBannerText.getText().toString() : null;
    }

    /** Renames a group; returns the refusal to show, or "" when the name was applied. */
    public String renameGroup(String groupId, String name) {
        try {
            mTabs.renameGroup(groupId, name);
        } catch (BlancTabs.GroupNameException e) {
            if (e.reason == BlancTabs.GroupNameException.Reason.BLANK) return mActivity.getString(R.string.blanc_group_menu_name_label);
            return mActivity.getString(R.string.blanc_group_menu_duplicate,
                    org.chromium.blanc.tabs.GroupNames.normalize(name));
        }
        render();
        return "";
    }

    /** A preset by id ("sky"), or no color. */
    public void setGroupColor(String groupId, @Nullable String preset) {
        mTabs.setGroupColor(groupId, preset == null ? null : GroupColors.PRESETS.get(preset));
        render();
    }

    public void ungroup(String groupId) {
        mTabs.ungroup(groupId);
        render();
    }

    public void closeGroup(String groupId) {
        mTabs.closeGroup(groupId);
        render();
        showBanner();
    }

    // Drawing.

    private void applyControlColors() {
        Window window = getWindow();
        if (window != null) {
            WindowInsetsControllerCompat bars = WindowCompat.getInsetsController(window, window.getDecorView());
            bars.setAppearanceLightStatusBars(!mStyle.dark);
            bars.setAppearanceLightNavigationBars(!mStyle.dark);
        }
        mCount.setTextColor(mStyle.text);
        mCount.setBackground(TabAppearance.surface(TabAppearance.tint(mStyle.text, 0x15), dp(22)));
        mDone.setTextColor(mStyle.text);
        mDone.setBackground(TabAppearance.ripple(mStyle.text, TabAppearance.tint(mStyle.text, 0x0E), dp(24)));
        mNewTab.setTextColor(mStyle.canvas);
        TextViewCompat.setCompoundDrawableTintList(mNewTab, ColorStateList.valueOf(mStyle.canvas));
        mNewTab.setBackground(TabAppearance.ripple(mStyle.canvas, mStyle.text, dp(26)));
        mPrivateTab.setImageTintList(ColorStateList.valueOf(mStyle.text));
        mPrivateTab.setBackground(TabAppearance.ripple(mStyle.text, TabAppearance.tint(mStyle.text, 0x14), dp(26)));
    }

    /** The shown Space's tile and name, as the iPhone's grid. */
    private void renderTitle() {
        SpacesController spaces = SpacesController.current();
        BlancSpaces.@Nullable Space space = spaces == null || mTabs.privateSelected() ? null : spaces.mark();
        mSpaceTile.removeAllViews();
        mSpaceTile.setVisibility(space == null ? View.GONE : View.VISIBLE);
        if (space != null) mSpaceTile.addView(SpacesCard.tile(mActivity, space.color, space.symbol, dp(28)));
        mTitle.setText(space == null ? mActivity.getString(R.string.blanc_ios_tabs_open_tabs) : space.name);
    }

    private void render() {
        renderTitle();
        mContent.removeAllViews();
        mCards.clear();
        mGroupHeaders.clear();
        mGroupNames.clear();
        mTucked.clear();
        mHeadings.clear();
        List<TabStore.Entry> normal = mTabs.entries(false);
        List<TabStore.Entry> privateTabs = mTabs.entries(true);
        mCount.setText(String.valueOf(normal.size() + privateTabs.size()));
        Map<String, TabStore.Entry> byId = new HashMap<>();
        for (TabStore.Entry tab : normal) byId.put(tab.id, tab);
        Map<String, TabStore.Group> groups = new HashMap<>();
        for (TabStore.Group group : mTabs.groups()) groups.put(group.id, group);
        for (TabSections.Section section : mTabs.displaySections()) {
            List<TabStore.Entry> tabs = new ArrayList<>();
            for (String id : section.tabIds) {
                TabStore.Entry tab = byId.get(id);
                if (tab != null) tabs.add(tab);
            }
            TabStore.Group group = section.groupId == null ? null : groups.get(section.groupId);
            if (group != null) {
                groupHeader(group, tabs.size());
                if (group.collapsed) {
                    tucked(group, tabs.size());
                    continue;
                }
            }
            cards(tabs);
        }
        // Chromium keeps private tabs apart, so they're their own section (A2 spike, decision 4).
        if (!privateTabs.isEmpty()) {
            String heading = mActivity.getString(R.string.blanc_pill_private_chip);
            mHeadings.add(heading);
            TextView view = text(heading, 15, mStyle.text);
            view.setTypeface(Typeface.DEFAULT_BOLD);
            view.setPadding(0, dp(12), 0, dp(12));
            mContent.addView(view);
            cards(privateTabs);
        }
        if (mTabs.undoTitle() == null) mBanner.setVisibility(View.GONE);
    }

    private void groupHeader(TabStore.Group group, int count) {
        mGroupNames.add(group.name);
        LinearLayout header = new LinearLayout(mActivity);
        header.setGravity(Gravity.CENTER_VERTICAL);
        header.setMinimumHeight(dp(48));
        int color = group.color == null ? mStyle.text : Color.parseColor(group.color);
        header.setPaddingRelative(dp(14), 0, 0, 0);
        header.setBackground(TabAppearance.ripple(mStyle.text,
                TabAppearance.tint(color, mStyle.dark ? 0x2B : 0x18), dp(18)));
        View dot = new View(mActivity);
        dot.setBackground(rounded(group.color == null ? secondary() : color, 5, 0, 0));
        LinearLayout.LayoutParams dotLp = new LinearLayout.LayoutParams(dp(10), dp(10));
        dotLp.setMarginEnd(dp(10));
        header.addView(dot, dotLp);
        TextView name = text(group.name, 15, mStyle.text);
        name.setTypeface(Typeface.DEFAULT_BOLD);
        header.addView(name, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1));
        header.addView(TabAppearance.count(mActivity, count, mStyle.text));
        ImageView fold = icon(group.collapsed ? R.drawable.blanc_palette_chevron_right : R.drawable.blanc_palette_chevron_down);
        header.addView(fold, new LinearLayout.LayoutParams(dp(32), dp(44)));
        ImageButton more = new ImageButton(mActivity);
        more.setImageResource(R.drawable.blanc_grid_more);
        more.setImageTintList(ColorStateList.valueOf(mStyle.text));
        more.setBackground(TabAppearance.ripple(mStyle.text, Color.TRANSPARENT, dp(24)));
        more.setContentDescription(mActivity.getString(R.string.blanc_group_menu_options));
        more.setOnClickListener(v -> groupMenu(more, group));
        header.addView(more, new LinearLayout.LayoutParams(dp(48), dp(48)));
        header.setContentDescription(group.name + ", "
                + mActivity.getResources().getQuantityString(R.plurals.blanc_newtab_groups_count, count, count) + ", "
                + mActivity.getString(group.collapsed ? R.string.blanc_group_unfold : R.string.blanc_group_fold));
        header.setOnClickListener(v -> {
            mTabs.setGroupCollapsed(group.id, !group.collapsed);
            render();
        });
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT);
        lp.topMargin = dp(12);
        mContent.addView(header, lp);
        mGroupHeaders.put(group.name, header);
    }

    private void tucked(TabStore.Group group, int count) {
        String label = mActivity.getResources().getQuantityString(R.plurals.blanc_tab_groups_tucked, count, count);
        mTucked.add(label);
        TextView row = text(label, 14, secondary());
        row.setMinHeight(dp(48));
        row.setGravity(Gravity.CENTER_VERTICAL);
        row.setPadding(dp(14), 0, dp(14), 0);
        row.setBackground(TabAppearance.ripple(mStyle.text, Color.TRANSPARENT, dp(14)));
        row.setOnClickListener(v -> {
            mTabs.setGroupCollapsed(group.id, false);
            render();
        });
        mContent.addView(row);
    }

    private void groupMenu(View anchor, TabStore.Group group) {
        PopupMenu popup = ActionMenu.create(anchor, mStyle);
        Menu menu = popup.getMenu();
        ActionMenu.icon(menu.add(R.string.blanc_group_menu_rename),
                R.drawable.blanc_spaces_pencil, mStyle.text).setOnMenuItemClickListener(item -> {
            GroupNameDialog.show(mActivity, mStyle, group.name,
                    group.color == null ? secondary() : Color.parseColor(group.color),
                    name -> renameGroup(group.id, name));
            return true;
        });
        SubMenu colors = menu.addSubMenu(R.string.blanc_group_menu_color_label);
        ActionMenu.icon(colors.getItem(), R.drawable.blanc_action_color, mStyle.text);
        colors.add(R.string.blanc_group_menu_color_none).setCheckable(true).setChecked(group.color == null)
                .setOnMenuItemClickListener(item -> {
                    setGroupColor(group.id, null);
                    return true;
                });
        for (String preset : GroupColors.PRESETS.keySet()) {
            colors.add(presetName(preset)).setCheckable(true)
                    .setChecked(Objects.equals(GroupColors.PRESETS.get(preset), group.color))
                    .setOnMenuItemClickListener(item -> {
                        setGroupColor(group.id, preset);
                        return true;
                    });
        }
        colors.setGroupCheckable(Menu.NONE, true, true);
        ActionMenu.icon(menu.add(R.string.blanc_group_menu_new_tab),
                R.drawable.blanc_island_plus, mStyle.text).setOnMenuItemClickListener(item -> {
            mTabs.newTabInGroup(group.id);
            dismiss();
            return true;
        });
        ActionMenu.icon(menu.add(REMOVE_GROUP, Menu.NONE, Menu.NONE, R.string.blanc_group_menu_ungroup),
                R.drawable.blanc_action_group, mStyle.text).setOnMenuItemClickListener(item -> {
            ungroup(group.id);
            return true;
        });
        ActionMenu.icon(menu.add(REMOVE_GROUP, Menu.NONE, Menu.NONE, R.string.blanc_group_menu_close),
                R.drawable.blanc_action_close, mStyle.text).setOnMenuItemClickListener(item -> {
            closeGroup(group.id);
            return true;
        });
        popup.show();
    }

    private int presetName(String preset) {
        return switch (preset) {
            case "sage" -> R.string.blanc_spaces_color_sage;
            case "sky" -> R.string.blanc_spaces_color_sky;
            case "iris" -> R.string.blanc_spaces_color_iris;
            case "rose" -> R.string.blanc_spaces_color_rose;
            case "clay" -> R.string.blanc_spaces_color_clay;
            case "sand" -> R.string.blanc_spaces_color_sand;
            case "slate" -> R.string.blanc_spaces_color_slate;
            default -> R.string.blanc_spaces_color_graphite;
        };
    }

    private void cards(List<TabStore.Entry> tabs) {
        int columns = mColumns;
        for (int start = 0; start < tabs.size(); start += columns) {
            LinearLayout row = new LinearLayout(mActivity);
            LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT,
                    ViewGroup.LayoutParams.WRAP_CONTENT);
            lp.topMargin = dp(12);
            mContent.addView(row, lp);
            for (int i = start; i < start + columns; i++) {
                LinearLayout.LayoutParams cell = new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1);
                if (i > start) cell.setMarginStart(dp(16));
                // An empty cell keeps the last row's cards their width.
                row.addView(i < tabs.size() ? card(tabs.get(i)) : new View(mActivity), cell);
            }
        }
    }

    private View card(TabStore.Entry tab) {
        boolean blanc = tab.url.startsWith(PAGES);
        String title = tab.title.isEmpty() ? mActivity.getString(R.string.blanc_tab_untitled) : tab.title;
        boolean active = tab.id.equals(mTabs.activeId()) && tab.privateTab == mTabs.privateSelected();
        LinearLayout column = new LinearLayout(mActivity);
        column.setOrientation(LinearLayout.VERTICAL);

        FrameLayout picture = new SquareFrame(mActivity);
        picture.setBackground(TabAppearance.surface(mStyle.raised, dp(18)));
        picture.setClipToOutline(true);
        // Thumbnails paint over the background. Keep the current tab's ring above them.
        picture.setForeground(rounded(Color.TRANSPARENT, 18,
                active ? mStyle.text : mStyle.border, active ? 2 : 1));
        picture.setElevation(dp(active ? 3 : 1));
        View placeholder;
        if (tab.privateTab || blanc) {
            ImageView symbol = icon(tab.privateTab ? R.drawable.blanc_grid_private : R.drawable.blanc_island_mark);
            symbol.setScaleType(ImageView.ScaleType.FIT_CENTER);
            symbol.setPadding(dp(5), dp(5), dp(5), dp(5));
            placeholder = symbol;
        } else {
            // Never fetch a site's icon just to show a sleeping tab.
            TextView initial = text(title.substring(0, title.offsetByCodePoints(0, 1)), 26, mStyle.text);
            initial.setTypeface(Typeface.DEFAULT_BOLD);
            initial.setGravity(Gravity.CENTER);
            initial.setBackground(TabAppearance.surface(TabAppearance.tint(mStyle.text, 0x0C), dp(16)));
            placeholder = initial;
        }
        picture.addView(placeholder, new FrameLayout.LayoutParams(dp(52), dp(52), Gravity.CENTER));
        ImageView image = new ImageView(mActivity);
        image.setScaleType(ImageView.ScaleType.CENTER_CROP);
        picture.addView(image, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        mThumbnails.get(tab.id, mActivity.getResources().getDisplayMetrics().widthPixels / mColumns, bitmap -> {
            if (bitmap != null) {
                placeholder.setVisibility(View.GONE);
                image.setImageBitmap(bitmap);
            }
        });

        ImageButton close = new ImageButton(mActivity);
        close.setImageResource(R.drawable.blanc_palette_close);
        close.setImageTintList(ColorStateList.valueOf(mStyle.text));
        // The visible control is 30dp, with a full 48dp touch target.
        close.setBackground(new InsetDrawable(rounded(mStyle.raised, 15, mStyle.border, 1), dp(9)));
        close.setForeground(new InsetDrawable(TabAppearance.ripple(mStyle.text, Color.TRANSPARENT, dp(15)), dp(9)));
        close.setPadding(0, 0, 0, 0);
        close.setContentDescription(mActivity.getString(R.string.blanc_ios_tabs_close, title));
        close.setOnClickListener(v -> closeCard(tab.id));
        FrameLayout.LayoutParams closeLp = new FrameLayout.LayoutParams(dp(48), dp(48), Gravity.TOP | Gravity.END);
        picture.addView(close, closeLp);
        if (SpacesController.unsynced().contains(tab.id)) {
            View mark = new View(mActivity);
            mark.setBackground(rounded(secondary(), 4, 0, 0));
            mark.setContentDescription(mActivity.getString(R.string.blanc_shared_spaces_unsynced_tab));
            FrameLayout.LayoutParams markLp = new FrameLayout.LayoutParams(dp(8), dp(8), Gravity.TOP | Gravity.START);
            markLp.setMarginStart(dp(12));
            markLp.topMargin = dp(12);
            picture.addView(mark, markLp);
        }
        column.addView(picture, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));

        TextView name = text(title, 14, mStyle.text);
        name.setTypeface(Typeface.DEFAULT_BOLD);
        name.setPadding(0, dp(8), 0, 0);
        if (tab.privateTab) {
            name.setCompoundDrawablesRelativeWithIntrinsicBounds(R.drawable.blanc_grid_private, 0, 0, 0);
            TextViewCompat.setCompoundDrawableTintList(name, ColorStateList.valueOf(mStyle.text));
            name.setCompoundDrawablePadding(dp(5));
        }
        column.addView(name);
        String domain = host(tab.url);
        if (!blanc && !domain.equals(title)) column.addView(text(domain, 12, secondary()));

        String description = mActivity.getString(R.string.blanc_ios_tabs_switch_to, title);
        if (mSplit != null && mSplit.contains(tab.id)) {
            ImageView paired = icon(R.drawable.blanc_action_split);
            paired.setBackground(TabAppearance.surface(mStyle.raised, dp(16)));
            paired.setPadding(dp(9), dp(6), dp(9), dp(6));
            paired.setElevation(dp(2));
            paired.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);
            FrameLayout.LayoutParams badge = new FrameLayout.LayoutParams(
                    dp(38), dp(32), Gravity.BOTTOM | Gravity.START);
            badge.setMarginStart(dp(8));
            badge.bottomMargin = dp(8);
            picture.addView(paired, badge);
            description = mActivity.getString(R.string.blanc_split_corner_label, description);
        }
        picture.setContentDescription(description);
        picture.setSelected(active);
        picture.setOnClickListener(v -> {
            if (mSplit != null && mSplit.contains(tab.id)) mSplit.focus(tab.id);
            else mTabs.select(tab.id);
            dismiss();
        });
        picture.setOnLongClickListener(v -> {
            cardMenu(picture, tab);
            return true;
        });
        String closeLabel = mActivity.getString(R.string.blanc_settings_gesture_action_close_tab);
        picture.setAccessibilityDelegate(new View.AccessibilityDelegate() {
            @Override
            public void onInitializeAccessibilityNodeInfo(View host, AccessibilityNodeInfo info) {
                super.onInitializeAccessibilityNodeInfo(host, info);
                info.addAction(new AccessibilityNodeInfo.AccessibilityAction(CLOSE_ACTION, closeLabel));
            }

            @Override
            public boolean performAccessibilityAction(View host, int action, @Nullable Bundle args) {
                if (action != CLOSE_ACTION) return super.performAccessibilityAction(host, action, args);
                closeCard(tab.id);
                return true;
            }
        });
        swipeToClose(picture, column, tab.id);
        mCards.add(new Card(tab.id, title, active, picture, close));
        return column;
    }

    private void addSplit(Menu menu, TabStore.Entry tab) {
        Splits start = mSplit;
        if (start == null || !webPage(tab)) return;
        SubMenu partners = null;
        for (TabStore.Entry other : mTabs.entries(tab.privateTab)) {
            if (other.id.equals(tab.id) || other.privateTab != tab.privateTab || !webPage(other)) continue;
            String domain = Uri.parse(other.url).getHost();
            if (domain == null || domain.isEmpty()) continue;
            if (partners == null) {
                partners = menu.addSubMenu(R.string.blanc_tab_menu_split_with);
                ActionMenu.icon(partners.getItem(), R.drawable.blanc_action_split, mStyle.text);
            }
            String label = other.title.isEmpty() || domain.equals(other.title)
                    ? domain : other.title + " · " + domain;
            partners.add(label).setOnMenuItemClickListener(item -> {
                dismiss();
                start.start(tab.id, other.id);
                return true;
            });
        }
    }

    private static boolean webPage(TabStore.Entry entry) {
        return entry.url.startsWith("https://") || entry.url.startsWith("http://");
    }

    private void cardMenu(View anchor, TabStore.Entry tab) {
        PopupMenu popup = ActionMenu.create(anchor, mStyle);
        Menu menu = popup.getMenu();
        ActionMenu.icon(menu.add(tab.pinned ? R.string.blanc_tab_menu_unpin : R.string.blanc_tab_menu_pin),
                R.drawable.blanc_sync_pin, tab.pinned ? mStyle.accent : mStyle.text)
                .setOnMenuItemClickListener(item -> {
            mTabs.setPinned(tab.id, !tab.pinned);
            render();
            return true;
        });
        ActionMenu.icon(menu.add(tab.muted ? R.string.blanc_tab_menu_unmute : R.string.blanc_tab_menu_mute),
                tab.muted ? R.drawable.blanc_action_unmute : R.drawable.blanc_action_mute,
                tab.muted ? mStyle.accent : mStyle.text)
                .setOnMenuItemClickListener(item -> {
            mTabs.setMuted(tab.id, !tab.muted);
            render();
            return true;
        });
        addSplit(menu, tab);
        ActionMenu.icon(menu.add(R.string.blanc_tab_menu_duplicate), R.drawable.blanc_action_duplicate, mStyle.text)
                .setOnMenuItemClickListener(item -> {
            mTabs.duplicate(tab.id);
            render();
            return true;
        });
        if (!tab.privateTab) {
            addMoveToSpace(menu, tab);
            SubMenu groups = menu.addSubMenu(MOVE_GROUP, Menu.NONE, Menu.NONE, R.string.blanc_tab_menu_move_to_group);
            ActionMenu.icon(groups.getItem(), R.drawable.blanc_action_group, mStyle.text);
            groups.add(R.string.blanc_tab_menu_new_group).setOnMenuItemClickListener(item -> {
                GroupNameDialog.show(mActivity, mStyle, "", secondary(), name -> {
                    try {
                        mTabs.createGroup(name, tab.id);
                    } catch (BlancTabs.GroupNameException e) {
                        return mActivity.getString(R.string.blanc_group_menu_name_label);
                    }
                    render();
                    return "";
                });
                return true;
            });
            for (TabStore.Group group : mTabs.groups()) {
                if (group.id.equals(tab.groupId)) continue;
                groups.add(group.name).setOnMenuItemClickListener(item -> {
                    mTabs.moveToGroup(tab.id, group.id);
                    render();
                    return true;
                });
            }
            if (tab.groupId != null) {
                groups.add(R.string.blanc_tab_menu_remove_from_group).setOnMenuItemClickListener(item -> {
                    mTabs.moveToGroup(tab.id, null);
                    render();
                    return true;
                });
            }
        }
        popup.show();
    }

    /** A card swiped left closes, as the iPhone's SwipeToClose; a drag right springs back. */
    private void swipeToClose(View picture, View column, String tabId) {
        picture.setOnTouchListener(new CardSwipeListener(column, tabId));
    }

    private final class CardSwipeListener implements View.OnTouchListener {
        private final View mColumn;
        private final String mTabId;
        private final boolean mReduceMotion = Settings.Global.getFloat(mActivity.getContentResolver(),
                Settings.Global.ANIMATOR_DURATION_SCALE, 1f) == 0f;
        private float mDownX;
        private float mDownY;
        private boolean mSwiping;
        private @Nullable VelocityTracker mVelocity;

        CardSwipeListener(View column, String tabId) {
            mColumn = column;
            mTabId = tabId;
        }

        // Returns false for anything but a sideways swipe, so the card's own click still runs.
        @SuppressLint("ClickableViewAccessibility")
        @Override
        public boolean onTouch(View v, MotionEvent event) {
            VelocityTracker velocity = mVelocity == null ? VelocityTracker.obtain() : mVelocity;
            mVelocity = velocity;
            velocity.addMovement(event);
            float dx = (event.getRawX() - mDownX) / mDensity;
            float dy = (event.getRawY() - mDownY) / mDensity;
            int action = event.getActionMasked();
            if (action == MotionEvent.ACTION_DOWN) {
                mDownX = event.getRawX();
                mDownY = event.getRawY();
                mSwiping = false;
                return false;
            }
            if (action == MotionEvent.ACTION_MOVE) {
                if (!mSwiping) {
                    if (Math.abs(dx) < 20 || !IslandSwipe.isSideways(dx, dy)) return false;
                    mSwiping = true;
                    v.setPressed(false);
                    if (v.getParent() != null) v.getParent().requestDisallowInterceptTouchEvent(true);
                }
                if (!mReduceMotion) mColumn.setTranslationX(CardSwipe.displayed(dx) * mDensity);
                mColumn.setAlpha((float) CardSwipe.alpha(dx));
                return true;
            }
            if (action != MotionEvent.ACTION_UP && action != MotionEvent.ACTION_CANCEL) return mSwiping;
            mVelocity = null;
            velocity.computeCurrentVelocity(1000);
            float predicted = dx + velocity.getXVelocity() / mDensity * 0.5f;
            velocity.recycle();
            if (!mSwiping) return false;
            mSwiping = false;
            if (action == MotionEvent.ACTION_UP && CardSwipe.closes(dx, predicted)) {
                mColumn.animate().translationX(mReduceMotion ? 0 : -400 * mDensity).alpha(0)
                        .setDuration(200).withEndAction(() -> closeCard(mTabId)).start();
            } else {
                mColumn.animate().translationX(0).alpha(1).setDuration(250).start();
            }
            return true;
        }
    }

    private void closeCard(String tabId) {
        mTabs.close(tabId);
        render();
        showBanner();
    }

    private void hideBanner() {
        mBanner.setVisibility(View.GONE);
    }

    private void showBanner() {
        if (mTabs.undoTitle() == null) {
            mBanner.setVisibility(View.GONE);
            return;
        }
        mBannerText.setText(mTabs.undoIsGroup() ? R.string.blanc_tab_groups_closed_toast : R.string.blanc_tabs_closed_toast);
        mBanner.setVisibility(View.VISIBLE);
        mHandler.removeCallbacks(mExpire);
        mHandler.postDelayed(mExpire, BlancTabs.UNDO_MILLIS);
    }

    // Helpers.

    /** A frame as tall as it is wide: the card's picture. */
    private static final class SquareFrame extends FrameLayout {
        SquareFrame(Activity activity) {
            super(activity);
        }

        @Override
        protected void onMeasure(int widthMeasureSpec, int heightMeasureSpec) {
            super.onMeasure(widthMeasureSpec, widthMeasureSpec);
        }
    }

    private TextView text(String value, int sp, int color) {
        TextView view = new TextView(mActivity);
        view.setText(value);
        view.setTextSize(TypedValue.COMPLEX_UNIT_SP, sp);
        view.setTextColor(color);
        view.setSingleLine(true);
        view.setEllipsize(TextUtils.TruncateAt.END);
        return view;
    }

    private ImageView icon(int drawable) {
        ImageView view = new ImageView(mActivity);
        view.setImageResource(drawable);
        if (drawable != R.drawable.blanc_island_mark) view.setImageTintList(ColorStateList.valueOf(secondary()));
        view.setScaleType(ImageView.ScaleType.CENTER_INSIDE);
        return view;
    }

    private GradientDrawable rounded(int fill, float radiusDp, int stroke, float strokeDp) {
        GradientDrawable shape = TabAppearance.surface(fill, radiusDp * mDensity);
        if (strokeDp > 0) shape.setStroke(Math.max(1, Math.round(strokeDp * mDensity)), stroke);
        return shape;
    }

    private int secondary() {
        return (mStyle.text & 0x00FFFFFF) | 0x99000000;
    }

    private int dp(float value) {
        return Math.round(value * mDensity);
    }

    private static String host(String url) {
        int start = url.indexOf("://");
        if (start < 0) return url;
        int end = url.indexOf('/', start + 3);
        return end < 0 ? url.substring(start + 3) : url.substring(start + 3, end);
    }

    // Move to Space, shown with more than one ordinary tab, as on the iPhone.
    private void addMoveToSpace(Menu menu, TabStore.Entry tab) {
        SpacesController spaces = SpacesController.current();
        if (spaces == null || tab.privateTab || mTabs.entries(false).size() < 2) return;
        SubMenu move = menu.addSubMenu(MOVE_GROUP, Menu.NONE, Menu.NONE, R.string.blanc_tab_menu_move_to_space);
        ActionMenu.icon(move.getItem(), R.drawable.blanc_spaces_glyph, mStyle.text);
        if (spaces.library().shownId != null) {
            move.add(R.string.blanc_spaces_this_phone).setOnMenuItemClickListener(item -> {
                spaces.moveTab(tab.id, null);
                return true;
            });
        }
        for (BlancSpaces.Space space : spaces.library().spaces) {
            if (space.id.equals(spaces.library().shownId)) continue;
            move.add(space.name).setOnMenuItemClickListener(item -> {
                spaces.moveTab(tab.id, space.id);
                return true;
            });
        }
        move.add(R.string.blanc_tab_menu_new_space).setOnMenuItemClickListener(item -> {
            SpacesCard.create(mActivity, "", tab.id);
            return true;
        });
    }
}
