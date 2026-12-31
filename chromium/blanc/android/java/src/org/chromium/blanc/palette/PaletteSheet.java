// Copyright 2026 Bananify Creative. MIT; see LICENSE.

package org.chromium.blanc.palette;

import android.animation.ValueAnimator;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.Dialog;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.res.ColorStateList;
import android.content.res.Configuration;
import android.content.res.Resources;
import android.graphics.Color;
import android.graphics.Rect;
import android.graphics.drawable.ColorDrawable;
import android.graphics.drawable.GradientDrawable;
import android.graphics.drawable.InsetDrawable;
import android.os.Build;
import android.os.Bundle;
import android.text.Editable;
import android.text.InputType;
import android.text.TextUtils;
import android.text.TextWatcher;
import android.text.format.DateUtils;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.view.WindowInsets;
import android.view.WindowManager;
import android.view.accessibility.AccessibilityNodeInfo;
import android.view.animation.DecelerateInterpolator;
import android.view.inputmethod.EditorInfo;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.ImageButton;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.PopupMenu;
import android.widget.ScrollView;
import android.widget.TextView;

import androidx.core.view.OneShotPreDrawListener;

import org.json.JSONObject;

import org.chromium.base.ContextUtils;
import org.chromium.blanc.address.AddressInput;
import org.chromium.blanc.island.IslandPosition;
import org.chromium.blanc.island.IslandNotice;
import org.chromium.blanc.island.ActionMenu;
import org.chromium.blanc.island.IslandStyle;
import org.chromium.blanc.island.IslandTheme;
import org.chromium.blanc.island.R;
import org.chromium.blanc.island.TabAppearance;
import org.chromium.blanc.settings.SearchEngines;
import org.chromium.blanc.settings.SettingsDestination;
import org.chromium.blanc.settings.SettingsStore;
import org.chromium.blanc.spaces.BlancSpaces;
import org.chromium.blanc.spaces.SpacesCard;
import org.chromium.blanc.spaces.SpacesController;
import org.chromium.blanc.sync.BringSpaceSheet;
import org.chromium.blanc.sync.OtherDevices;
import org.chromium.blanc.sync.SyncedClosed;
import org.chromium.blanc.sync.SyncedSpaces;
import org.chromium.blanc.tabs.BlancTabs;
import org.chromium.blanc.tabs.QuickSwitcher;
import org.chromium.blanc.tabs.SlashCommands;
import org.chromium.blanc.tabs.RecentlyClosed;
import org.chromium.blanc.tabs.TabSections;
import org.chromium.blanc.tabs.TabStore;
import org.chromium.build.annotations.NullMarked;
import org.chromium.build.annotations.Nullable;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

/**
 * Blanc for iPhone's palette (PaletteSheet.swift) as a bottom sheet: the address row, then the
 * open tabs at rest, the slash commands after "/", or the Quick Switcher's results while typing,
 * and a footer with New Tab, Favorites and History. It replaces A1's address sheet.
 */
@NullMarked
public final class PaletteSheet extends Dialog {
    // Slash commands, typed as is in every language: never translated.
    private static final String SEND_PREFIX = "/send ";
    private static final String GROUP_PREFIX = "/group ";

    /** What the palette asks of the browser. */
    private final Set<String> mOpenDevices = new HashSet<>();
    private boolean mClosedOpen;
    private boolean mRevealClosed;

    public interface Callbacks extends IslandNotice.Listener {
        /** Opens an address or search in the current tab. */
        void load(String url);

        /** The height of the "No internet connection" strip above the page, in pixels; 0 without it. */
        default int stripHeight() {
            return 0;
        }

        /** Opens an address in a new tab. */
        void openTab(String url);

        /** /theme with its argument. */
        void setTheme(String argument);

        List<QuickSwitcher.Page> favorites();

        /** /find: the find bar. */
        void find();

        /** /reader and the footer's button: opens Reader Mode, or leaves it. */
        void reader();

        /** The page looks like an article. */
        boolean readerAvailable();

        boolean readerActive();

        /** /sync: the Sync sheet. */
        void sync();

        /** /settings, the footer's Settings button and blanc://settings: Settings, at `destination`. */
        void settings(SettingsDestination destination);

        void blockAds();

        void allowAds();
    }

    public enum Mode {
        TABS,
        SLASH,
        SWITCHER
    }

    public enum RowKind {
        HEADING,
        GROUP,
        TAB,
        TUCKED,
        COMMAND,
        RESULT,
        EMPTY,
        /** Search for "…" with the chosen engine (#1445). */
        SEARCH
    }

    /** One drawn row, for tests and TalkBack. */
    public static final class Row {
        public final RowKind kind;
        public final String title;
        public final String subtitle;
        public final boolean selected;
        public final View view;

        /** The row's trailing button: a tab's trash, or the address's Copy Link. */
        public final @Nullable View button;

        Row(RowKind kind, String title, String subtitle, boolean selected, View view, @Nullable View button) {
            this.kind = kind;
            this.title = title;
            this.subtitle = subtitle;
            this.selected = selected;
            this.view = view;
            this.button = button;
        }
    }

    private static final String PAGES = "chrome://blanc/";
    /** The open Island's tallest, as the iPhone's panel (#1682); it hugs fewer rows. */
    private static final int MAX_HEIGHT_DP = 520;
    /** How long the Island takes to grow into the sheet. */
    private static final long GROW_MS = 250;

    private final Activity mActivity;
    private final BlancTabs mTabs;
    private final Callbacks mCallbacks;
    private final IslandStyle mStyle;
    private final float mDensity;
    private final EditText mField;
    private final ImageButton mClear;
    private final ImageButton mCollapse;
    private final TextView mUrlPill;
    private final String mPlaceholder;
    private final LinearLayout mList;
    private final ImageButton mBack;
    private final View mNewTab;
    private final ImageButton mFavorites;
    private final ImageButton mHistory;
    private final ImageButton mReader;
    private final ImageButton mSettings;
    private final ImageButton mSpace;
    private final List<Row> mRows = new ArrayList<>();
    private final SwipeToCloseRow.Group mSwipes = new SwipeToCloseRow.Group();
    /** The Island is at the top: the sheet hangs from there, its search and actions on top. */
    private final boolean mAtTop;
    private final LinearLayout mRoot;
    /** The row along the Island's edge; left out of a sheet too short for it (SheetPlacement). */
    private final LinearLayout mActions;
    private final LinearLayout mAddressRow;
    private final PanelDrag.Tracker mDrag;

    private PaletteSheet(Activity activity, BlancTabs tabs, Callbacks callbacks) {
        super(activity);
        mActivity = activity;
        mTabs = tabs;
        mCallbacks = callbacks;
        Resources res = activity.getResources();
        mDensity = res.getDisplayMetrics().density;
        boolean dark = (res.getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK)
                == Configuration.UI_MODE_NIGHT_YES;
        mStyle = IslandTheme.forTab(tabs.privateSelected(), dark);

        mAtTop = IslandPosition.fromSetting(
                        ContextUtils.getAppSharedPreferences().getString(SettingsStore.POSITION_KEY, null))
                == IslandPosition.TOP;
        // The open Island (#1682): as tall as its rows, at most MAX_HEIGHT_DP or the room it has, and
        // the list gives up height first, so the field and the actions stay on screen.
        mRoot = new LinearLayout(activity) {
            @Override
            protected void onMeasure(int widthMeasureSpec, int heightMeasureSpec) {
                int cap = dp(MAX_HEIGHT_DP) + getPaddingTop() + getPaddingBottom();
                int size = MeasureSpec.getSize(heightMeasureSpec);
                int limit = MeasureSpec.getMode(heightMeasureSpec) == MeasureSpec.UNSPECIFIED ? cap : Math.min(size, cap);
                // Size against the window, including in split screen.
                int width = Math.min(dp(620), MeasureSpec.getSize(widthMeasureSpec));
                boolean fits = SheetPlacement.fitsActions((limit - getPaddingTop() - getPaddingBottom()) / mDensity);
                mActions.setVisibility(fits ? View.VISIBLE : View.GONE);
                // The list has room where it meets the sheet's rounded edge, less beside the search
                // row. What little height a short sheet has goes to the results instead.
                int around = dp(fits ? 6 : 4);
                mAddressRow.setPadding(dp(12), around, dp(8), around);
                int edge = dp(fits ? 12 : 4);
                mList.setPadding(0, mAtTop ? dp(4) : edge, 0, mAtTop ? edge : dp(4));
                super.onMeasure(MeasureSpec.makeMeasureSpec(width, MeasureSpec.EXACTLY),
                        MeasureSpec.makeMeasureSpec(limit, MeasureSpec.AT_MOST));
            }

            // A drag back toward the Island closes the sheet (PanelDrag).
            @Override
            public boolean onInterceptTouchEvent(MotionEvent event) {
                return mDrag.intercept(event) || super.onInterceptTouchEvent(event);
            }

            @SuppressLint("ClickableViewAccessibility")
            @Override
            public boolean onTouchEvent(MotionEvent event) {
                return mDrag.touch(event) || super.onTouchEvent(event);
            }
        };
        LinearLayout root = mRoot;
        root.setOrientation(LinearLayout.VERTICAL);
        GradientDrawable background = new GradientDrawable();
        background.setColor(mStyle.canvas);
        background.setStroke(Math.max(1, dp(0.75f)), mStyle.border);
        // All four corners: the sheet floats clear of the screen's edges (SheetPlacement, #1472).
        background.setCornerRadius(SheetPlacement.CORNER * mDensity);
        root.setBackground(background);

        LinearLayout addressRow = new LinearLayout(activity);
        addressRow.setGravity(Gravity.CENTER_VERTICAL);
        mAddressRow = addressRow;
        mPlaceholder = activity.getString(R.string.blanc_ios_palette_placeholder);
        mUrlPill = buildUrlPill();
        mField = new EditText(activity);
        mField.setSingleLine(true);
        mField.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_URI);
        mField.setTextAppearance(R.style.BlancTextBody);
        // Never the keyboard's full-screen editor, which would hide the list in landscape.
        mField.setImeOptions(EditorInfo.IME_ACTION_GO | EditorInfo.IME_FLAG_NO_EXTRACT_UI
                | EditorInfo.IME_FLAG_NO_FULLSCREEN);
        mField.setHint(mPlaceholder);
        mField.setTextSize(TypedValue.COMPLEX_UNIT_SP, 17);
        mField.setTextColor(mStyle.text);
        mField.setHintTextColor(secondary());
        mField.setBackground(null);
        mField.setPaddingRelative(dp(12), 0, dp(8), 0);
        mField.setOnEditorActionListener((v, action, event) -> {
            if ((action & EditorInfo.IME_MASK_ACTION) != EditorInfo.IME_ACTION_GO) return false;
            go();
            return true;
        });
        // The address takes the room it needs; the field keeps enough beside it for its cursor.
        LinearLayout entry = new LinearLayout(activity) {
            @Override
            protected void onMeasure(int widthSpec, int heightSpec) {
                int max = Math.max(0, MeasureSpec.getSize(widthSpec) - dp(34));
                if (mUrlPill.getMaxWidth() != max) mUrlPill.setMaxWidth(max);
                super.onMeasure(widthSpec, heightSpec);
            }
        };
        entry.setGravity(Gravity.CENTER_VERTICAL);
        GradientDrawable field = TabAppearance.surface(mStyle.raised, dp(24));
        field.setStroke(Math.max(1, dp(0.75f)), mStyle.border);
        entry.setBackground(field);
        LinearLayout.LayoutParams pill = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, dp(44));
        pill.setMarginStart(dp(6));
        entry.addView(mUrlPill, pill);
        entry.addView(mField, new LinearLayout.LayoutParams(0, dp(48), 1));
        addressRow.addView(entry, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1));
        mClear = button(R.drawable.blanc_palette_close, R.string.blanc_ios_palette_clear, v -> mField.setText(""));
        entry.addView(mClear, new LinearLayout.LayoutParams(dp(48), dp(48)));
        mCollapse = button(mAtTop ? R.drawable.blanc_find_chevron_up : R.drawable.blanc_palette_chevron_down,
                R.string.blanc_ios_island_collapse, v -> dismiss());
        addressRow.addView(mCollapse, new LinearLayout.LayoutParams(dp(48), dp(48)));

        ScrollView scroll = new ScrollView(activity);
        mList = new LinearLayout(activity);
        mList.setOrientation(LinearLayout.VERTICAL);
        scroll.addView(mList);

        // The actions along the Island's edge (#1682): Back and New tab, then the Space's mark,
        // Favorites, History and Settings.
        LinearLayout actions = new LinearLayout(activity);
        mActions = actions;
        actions.setGravity(Gravity.CENTER_VERTICAL);
        actions.setPaddingRelative(dp(6), dp(6), dp(10), dp(6));
        // Size the action targets together when Space and Reader are both visible.
        LinearLayout shortcuts = new LinearLayout(activity);
        shortcuts.setBackground(TabAppearance.surface(TabAppearance.tint(mStyle.text, 0x0D), dp(26)));
        // The Island's own Back, so both go back the same way. Looked up once: release lint
        // reads a second lookup of the same id as a copy-and-paste slip (CutPasteId).
        View islandBack = mActivity.findViewById(R.id.blanc_island_back);
        mBack = button(R.drawable.blanc_island_chevron_left, R.string.blanc_pill_back, v -> {
            if (islandBack != null && islandBack.isEnabled()) islandBack.performClick();
            dismiss();
        });
        boolean canGoBack = islandBack != null && islandBack.isEnabled();
        mBack.setEnabled(canGoBack);
        mBack.setAlpha(canGoBack ? 1f : 0.35f);
        actions.addView(mBack, new LinearLayout.LayoutParams(dp(44), dp(48)));
        ImageButton newTab = button(R.drawable.blanc_island_plus, R.string.blanc_tab_new, v -> {
            mTabs.newTab();
            dismiss();
        });
        mNewTab = newTab;
        newTab.setImageTintList(ColorStateList.valueOf(mStyle.raised));
        newTab.setBackground(new InsetDrawable(TabAppearance.ripple(mStyle.raised, mStyle.text, dp(22)), dp(4)));
        newTab.setPadding(0, 0, 0, 0);
        actions.addView(newTab, new LinearLayout.LayoutParams(dp(44), dp(48)));
        actions.addView(new View(activity), new LinearLayout.LayoutParams(0, 1, 1));
        // The current Space's mark. The closed Island has no room for it, so it lives here.
        mSpace = button(R.drawable.blanc_spaces_glyph, R.string.blanc_spaces_menu_label, v -> {});
        actions.addView(mSpace, new LinearLayout.LayoutParams(dp(44), dp(48)));
        // Reader Mode, on an article and while reading.
        boolean reading = callbacks.readerActive();
        mReader = button(R.drawable.blanc_palette_reader,
                reading ? R.string.blanc_reader_exit : R.string.blanc_reader_enter, v -> {
            dismiss();
            mCallbacks.reader();
        });
        mReader.setVisibility(reading || callbacks.readerAvailable() ? View.VISIBLE : View.GONE);
        actions.addView(mReader, new LinearLayout.LayoutParams(dp(44), dp(48)));
        mFavorites = button(R.drawable.blanc_palette_bookmark, R.string.blanc_pages_nav_bookmarks,
                v -> openTab(PAGES + "bookmarks.html"));
        shortcuts.addView(mFavorites, new LinearLayout.LayoutParams(dp(44), dp(48)));
        mHistory = button(R.drawable.blanc_palette_history, R.string.blanc_pages_nav_history,
                v -> openTab(PAGES + "history.html"));
        shortcuts.addView(mHistory, new LinearLayout.LayoutParams(dp(44), dp(48)));
        mSettings = button(R.drawable.blanc_palette_settings, R.string.blanc_pages_nav_settings, v -> {
            dismiss();
            mCallbacks.settings(SettingsDestination.ROOT);
        });
        shortcuts.addView(mSettings, new LinearLayout.LayoutParams(dp(44), dp(48)));

        actions.addView(shortcuts);
        actions.addOnLayoutChangeListener((v, l, t, r, b, oldL, oldT, oldR, oldB) -> {
            int count = 5 + (mSpace.getVisibility() == View.VISIBLE ? 1 : 0)
                    + (mReader.getVisibility() == View.VISIBLE ? 1 : 0);
            int size = Math.min(dp(48), (v.getWidth() - v.getPaddingLeft() - v.getPaddingRight()) / count);
            if (size > 0 && mBack.getLayoutParams().width != size) {
                for (View button : List.of(mBack, mNewTab, mSpace, mReader, mFavorites, mHistory, mSettings)) {
                    button.getLayoutParams().width = size;
                    button.requestLayout();
                }
            }
        });

        // The search field sits where the Island was, at the sheet's edge on the Island's side, with
        // the actions along that edge and the list on the far side (#1682).
        LinearLayout.LayoutParams listLp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT, 1);
        if (mAtTop) {
            root.addView(actions);
            root.addView(addressRow);
            root.addView(hairline(dp(12)));
            root.addView(scroll, listLp);
        } else {
            root.addView(scroll, listLp);
            root.addView(hairline(dp(12)));
            root.addView(addressRow);
            root.addView(actions);
        }
        mDrag = new PanelDrag.Tracker(mDensity, mAtTop, () -> dismiss(), scroll, addressRow, actions);

        mField.addTextChangedListener(new TextWatcher() {
            @Override
            public void beforeTextChanged(CharSequence s, int start, int count, int after) {}

            @Override
            public void onTextChanged(CharSequence s, int start, int before, int count) {}

            @Override
            public void afterTextChanged(Editable s) {
                render();
            }
        });

        // The window fills the screen; the sheet floats at the Island's edge (SheetPlacement). A tap
        // outside it closes it.
        FrameLayout frame = new FrameLayout(activity);
        frame.addView(root, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.CENTER_HORIZONTAL | (mAtTop ? Gravity.TOP : Gravity.BOTTOM)));
        frame.setOnClickListener(v -> dismiss());
        // Edge to edge, the window isn't resized for the keyboard or the navigation bar, so the
        // sheet places itself clear of them.
        frame.setOnApplyWindowInsetsListener((v, insets) -> {
            place(root, background, insets);
            v.setPadding(0, insets.getSystemWindowInsetTop(), 0, 0);
            return insets;
        });
        root.setClickable(true);
        requestWindowFeature(Window.FEATURE_NO_TITLE);
        setContentView(frame);
        Window window = getWindow();
        if (window != null) {
            window.setBackgroundDrawable(new ColorDrawable(Color.TRANSPARENT));
            // The page shows around the floating sheet, under the navigation bar too: without this
            // flag Android paints a dialog's bar strips black itself.
            window.addFlags(WindowManager.LayoutParams.FLAG_DRAWS_SYSTEM_BAR_BACKGROUNDS);
            window.setNavigationBarColor(Color.TRANSPARENT);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) window.setNavigationBarContrastEnforced(false);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                window.setDecorFitsSystemWindows(false);
                // A dialog's window stops above the system bars unless told otherwise; this one
                // reaches the screen's edges, and the sheet places itself (SheetPlacement).
                WindowManager.LayoutParams attributes = window.getAttributes();
                attributes.setFitInsetsTypes(0);
                window.setAttributes(attributes);
            }
            window.setGravity(mAtTop ? Gravity.TOP : Gravity.BOTTOM);
            window.setLayout(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT);
            window.setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE
                    | WindowManager.LayoutParams.SOFT_INPUT_STATE_ALWAYS_VISIBLE);
        }
        render();
        bindSpaceMark();
    }

    /** Floats the sheet clear of the keyboard, the navigation bar and the screen's edges. */
    private void place(View root, GradientDrawable background, WindowInsets insets) {
        int navigation;
        int tappable = 0;
        int keyboard = 0;
        float screenCorner = 0;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            navigation = insets.getInsets(WindowInsets.Type.navigationBars()).bottom;
            tappable = insets.getInsets(WindowInsets.Type.tappableElement()).bottom;
            keyboard = insets.getInsets(WindowInsets.Type.ime()).bottom;
        } else {
            navigation = insets.getSystemWindowInsetBottom();
            tappable = navigation;
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            android.view.RoundedCorner corner = insets.getRoundedCorner(android.view.RoundedCorner.POSITION_BOTTOM_LEFT);
            if (corner != null) screenCorner = corner.getRadius() / mDensity;
        }
        SheetPlacement p = mAtTop
                ? SheetPlacement.atTop()
                : SheetPlacement.of(navigation / mDensity, tappable / mDensity, keyboard / mDensity, screenCorner);
        FrameLayout.LayoutParams lp = (FrameLayout.LayoutParams) root.getLayoutParams();
        if (mAtTop) {
            // Hung from the top, it stays clear of the keyboard by giving up the list's height.
            int bottom = Math.max(keyboard, navigation) + dp(SheetPlacement.INSET);
            lp.setMargins(dp(p.side), dp(p.top) + mCallbacks.stripHeight(), dp(p.side), bottom);
        } else {
            lp.setMargins(dp(p.side), 0, dp(p.side), dp(p.bottom));
        }
        root.setLayoutParams(lp);
        root.setPadding(0, 0, 0, dp(p.padding));
        background.setCornerRadius(p.corner * mDensity);
    }

    public static PaletteSheet show(Activity activity, BlancTabs tabs, Callbacks callbacks) {
        PaletteSheet sheet = new PaletteSheet(activity, tabs, callbacks);
        sheet.show();
        sheet.mField.requestFocus();
        sheet.growFromIsland();
        return sheet;
    }

    /**
     * The Island grows into the sheet (#1682): the sheet starts on the Island's own rectangle and
     * eases out to its place. With animations off it simply appears.
     */
    private void growFromIsland() {
        View pill = mActivity.findViewById(R.id.blanc_island_pill);
        if (pill == null || !ValueAnimator.areAnimatorsEnabled()) return;
        mRoot.setAlpha(0f);
        mRoot.post(() -> {
            int[] from = new int[2];
            int[] to = new int[2];
            pill.getLocationOnScreen(from);
            mRoot.getLocationOnScreen(to);
            if (mRoot.getWidth() == 0 || mRoot.getHeight() == 0 || pill.getWidth() == 0) {
                mRoot.setAlpha(1f);
                return;
            }
            mRoot.setPivotX(0);
            mRoot.setPivotY(0);
            mRoot.setTranslationX(from[0] - to[0]);
            mRoot.setTranslationY(from[1] - to[1]);
            mRoot.setScaleX((float) pill.getWidth() / mRoot.getWidth());
            mRoot.setScaleY((float) pill.getHeight() / mRoot.getHeight());
            mRoot.setAlpha(0.6f);
            mRoot.animate().translationX(0).translationY(0).scaleX(1).scaleY(1).alpha(1)
                    .setDuration(GROW_MS).setInterpolator(new DecelerateInterpolator()).start();
        });
    }

    public EditText field() {
        return mField;
    }

    public View clearButton() {
        return mClear;
    }

    public View collapseButton() {
        return mCollapse;
    }

    public View root() {
        return mRoot;
    }

    public View newTabButton() {
        return mNewTab;
    }

    public View backButton() {
        return mBack;
    }

    public TextView urlPill() {
        return mUrlPill;
    }

    /** Whether the sheet hangs from the top, where the Island is. */
    public boolean atTop() {
        return mAtTop;
    }

    public View favoritesButton() {
        return mFavorites;
    }

    public View readerButton() {
        return mReader;
    }

    public View historyButton() {
        return mHistory;
    }

    public View settingsButton() {
        return mSettings;
    }

    public View spaceButton() {
        return mSpace;
    }

    /** Keep recovery reachable after deleting the last Space, except in private tabs. Tapping it opens the Spaces menu. */
    private void bindSpaceMark() {
        SpacesController spaces = SpacesController.current();
        if (spaces == null || mTabs.privateSelected()
                || (spaces.library().spaces.isEmpty() && spaces.library().deleted.isEmpty())) {
            mSpace.setVisibility(View.GONE);
            return;
        }
        mSpace.setVisibility(View.VISIBLE);
        SpacesCard.bindMark(mActivity, mSpace, spaces.mark(), mStyle.text);
        mSpace.setOnClickListener(v -> {
            dismiss();
            SpacesCard.open(mActivity);
        });
    }

    public List<Row> rows() {
        return new ArrayList<>(mRows);
    }

    public Mode mode() {
        String input = mField.getText().toString();
        if (input.isEmpty()) return Mode.TABS;
        if (input.startsWith("/")) return Mode.SLASH;
        return Mode.SWITCHER;
    }

    // Drawing.

    private void render() {
        mList.removeAllViews();
        mRows.clear();
        boolean empty = mField.getText().length() == 0;
        mClear.setVisibility(empty ? View.GONE : View.VISIBLE);
        // The address shows while nothing's typed; the placeholder steps aside for it.
        String address = empty ? currentAddress() : null;
        mUrlPill.setVisibility(address != null ? View.VISIBLE : View.GONE);
        if (address != null) {
            mUrlPill.setText(address);
            mUrlPill.setContentDescription(address);
        }
        mField.setHint(address != null ? null : mPlaceholder);
        switch (mode()) {
            case TABS -> renderTabs();
            case SLASH -> renderCommands();
            case SWITCHER -> renderResults();
        }
    }

    private void renderTabs() {
        List<TabStore.Entry> normal = mTabs.entries(false);
        Map<String, TabStore.Entry> byId = new HashMap<>();
        for (TabStore.Entry tab : normal) byId.put(tab.id, tab);
        Map<String, TabStore.Group> groups = new HashMap<>();
        for (TabStore.Group group : mTabs.groups()) groups.put(group.id, group);
        heading(mActivity.getString(R.string.blanc_ios_tabs_open_tabs), normal.size());
        for (TabSections.Section section : mTabs.displaySections()) {
            TabStore.Group group = section.groupId == null ? null : groups.get(section.groupId);
            List<TabStore.Entry> tabs = new ArrayList<>();
            for (String id : section.tabIds) {
                TabStore.Entry tab = byId.get(id);
                if (tab != null) tabs.add(tab);
            }
            if (group != null) {
                groupRow(group, section.tabIds.size(), !group.collapsed && tabs.isEmpty());
                if (group.collapsed) {
                    tuckedRow(group, section.tabIds.size());
                    continue;
                }
            }
            for (int i = 0; i < tabs.size(); i++) tabRow(tabs.get(i), group, i == tabs.size() - 1);
        }
        // Chromium keeps private tabs apart, so they're their own section (A2 spike, decision 4).
        List<TabStore.Entry> privateTabs = mTabs.entries(true);
        if (!privateTabs.isEmpty()) {
            heading(mActivity.getString(R.string.blanc_pill_private_chip), privateTabs.size());
            for (TabStore.Entry tab : privateTabs) tabRow(tab, null, false);
        }
        renderClosed();
        renderSent();
        renderDevices();
    }

    /** Folded each time the palette opens, as the iPhone's and desktop's bands are. */
    private void renderClosed() {
        boolean reveal = mRevealClosed;
        mRevealClosed = false;
        List<RecentlyClosed.Row> rows = SyncedClosed.band();
        if (rows.isEmpty()) return;
        LinearLayout head = new LinearLayout(mActivity);
        head.setGravity(Gravity.CENTER_VERTICAL);
        head.setBackground(TabAppearance.surface(TabAppearance.tint(mStyle.text, 0x0F), dp(16)));
        LinearLayout toggle = new LinearLayout(mActivity);
        toggle.setGravity(Gravity.CENTER_VERTICAL);
        toggle.setPaddingRelative(dp(12), dp(5), dp(12), dp(5));
        toggle.setMinimumHeight(dp(48));
        toggle.setBackground(TabAppearance.ripple(mStyle.text, Color.TRANSPARENT, dp(16)));
        toggle.addView(icon(R.drawable.blanc_palette_history, mStyle.text),
                new LinearLayout.LayoutParams(dp(18), dp(18)));
        String heading = mActivity.getString(R.string.blanc_closed_header);
        TextView title = text(heading, 14, mStyle.text, R.style.BlancTextSection);
        title.setSingleLine(false);
        title.setPaddingRelative(dp(9), 0, dp(6), 0);
        toggle.addView(title, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1));
        toggle.addView(TabAppearance.count(mActivity, rows.size(), mStyle.text));
        int arrow = mClosedOpen ? R.drawable.blanc_palette_chevron_down : R.drawable.blanc_palette_chevron_right;
        LinearLayout.LayoutParams arrowParams = new LinearLayout.LayoutParams(dp(16), dp(16));
        arrowParams.setMarginStart(dp(8));
        toggle.addView(icon(arrow, secondary()), arrowParams);
        toggle.setContentDescription(heading + ", " + rows.size() + ", "
                + mActivity.getString(mClosedOpen ? R.string.blanc_closed_fold : R.string.blanc_closed_unfold));
        toggle.setOnClickListener(v -> {
            mClosedOpen = !mClosedOpen;
            mRevealClosed = mClosedOpen;
            render();
        });
        head.addView(toggle, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1));
        if (mClosedOpen) {
            TextView clear = text(mActivity.getString(R.string.blanc_closed_clear), 12, mStyle.text, R.style.BlancTextAction);
            clear.setMinHeight(dp(48));
            clear.setMinWidth(dp(48));
            clear.setGravity(Gravity.CENTER);
            clear.setBackground(new InsetDrawable(TabAppearance.ripple(mStyle.text, mStyle.raised, dp(18)),
                    0, dp(8), 0, dp(8)));
            clear.setPadding(dp(12), dp(9), dp(12), dp(9));
            clear.setContentDescription(mActivity.getString(R.string.blanc_closed_clear_all));
            clear.setOnClickListener(v -> {
                SyncedClosed.clear();
                render();
            });
            head.setPaddingRelative(0, 0, dp(7), 0);
            head.addView(clear);
        }
        mList.addView(head);
        inset(head, 12, 4);
        if (!mClosedOpen) return;
        int visibleRows = Math.min(rows.size(), 3);
        for (RecentlyClosed.Row item : rows) {
            String label = item.title.isEmpty() ? item.url : item.title;
            String subtitle = item.fromId != null
                    ? mActivity.getString(R.string.blanc_shared_spaces_closed_on,
                            item.fromName == null ? item.fromId : item.fromName)
                    : host(item.url);
            LinearLayout line = new LinearLayout(mActivity);
            line.setGravity(Gravity.CENTER_VERTICAL);
            int icon = item.fromId == null ? R.drawable.blanc_palette_globe : R.drawable.blanc_palette_cloud;
            View main = row(icon, label, subtitle, false, v -> {
                SyncedClosed.forget(item);
                mTabs.reopen(item.url);
                dismiss();
            });
            mList.removeView(main);
            line.addView(main, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1));
            ImageButton forget = button(R.drawable.blanc_palette_close, R.string.blanc_closed_forget, v -> {
                SyncedClosed.forget(item);
                render();
            });
            line.addView(forget, new LinearLayout.LayoutParams(dp(48), dp(48)));
            LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT,
                    ViewGroup.LayoutParams.WRAP_CONTENT);
            lp.setMargins(dp(12), 0, dp(12), 0);
            mList.addView(line, lp);
            // Only scroll on expansion, never on a sync refresh or after forgetting a row.
            // The keyboard can leave only the heading visible above the address field.
            if (reveal && --visibleRows == 0) {
                OneShotPreDrawListener.add(line, () -> mList.requestRectangleOnScreen(
                        new Rect(0, head.getTop(), mList.getWidth(), line.getBottom())));
            }
        }
    }

    private void renderSent() {
        List<OtherDevices.Sent> sent = OtherDevices.sent();
        if (sent.isEmpty()) return;
        heading(mActivity.getString(R.string.blanc_sends_section), sent.size());
        for (OtherDevices.Sent item : sent) {
            CharSequence ago = DateUtils.getRelativeTimeSpanString(item.sentAt);
            String subtitle = mActivity.getString(R.string.blanc_sends_from, item.from, ago);
            String title = item.title.isEmpty() ? item.url : item.title;
            View main = row(R.drawable.blanc_palette_sent, title, subtitle, false, v -> {
                mCallbacks.openTab(item.url);
                OtherDevices.hide(item.id);
                dismiss();
            });
            swipeable(main, mActivity.getString(R.string.blanc_sends_dismiss), null, false, () -> {
                OtherDevices.hide(item.id);
                render();
            });
        }
    }

    private void renderDevices() {
        List<OtherDevices.Device> devices = OtherDevices.devices();
        if (devices.isEmpty()) return;
        heading(mActivity.getString(R.string.blanc_footer_devices), devices.size());
        for (OtherDevices.Device device : devices) {
            // Two devices can have the same display name. Expand just the one that was tapped.
            boolean open = mOpenDevices.contains(device.id);
            LinearLayout head = row(R.drawable.blanc_palette_cloud, device.name, "", false, v -> {
                if (!mOpenDevices.remove(device.id)) mOpenDevices.add(device.id);
                render();
            });
            head.addView(TabAppearance.count(mActivity, device.tabs.size(), mStyle.text));
            head.addView(icon(open ? R.drawable.blanc_palette_chevron_down : R.drawable.blanc_palette_chevron_right,
                    secondary()), new LinearLayout.LayoutParams(dp(32), dp(24)));
            head.setContentDescription(String.format(Locale.getDefault(), "%s (%d)", device.name, device.tabs.size()));
            head.setAccessibilityDelegate(new View.AccessibilityDelegate() {
                @Override
                public void onInitializeAccessibilityNodeInfo(View host, AccessibilityNodeInfo info) {
                    super.onInitializeAccessibilityNodeInfo(host, info);
                    info.addAction(open ? AccessibilityNodeInfo.AccessibilityAction.ACTION_COLLAPSE
                            : AccessibilityNodeInfo.AccessibilityAction.ACTION_EXPAND);
                }

                @Override
                public boolean performAccessibilityAction(View host, int action, @Nullable Bundle args) {
                    if (action == (open ? AccessibilityNodeInfo.ACTION_COLLAPSE : AccessibilityNodeInfo.ACTION_EXPAND)) {
                        return host.performClick();
                    }
                    return super.performAccessibilityAction(host, action, args);
                }
            });
            if (!open) continue;
            // As tight as the open tabs above (#1467), one step in under the device.
            for (OtherDevices.Page tab : device.tabs) {
                View page = row(R.drawable.blanc_palette_globe, tab.title.isEmpty() ? tab.url : tab.title, tab.url, false, v -> {
                    mCallbacks.openTab(tab.url);
                    dismiss();
                });
                inset(page, 12 + 24, 2);
            }
        }
    }

    private void renderCommands() {
        List<SlashCommands.Kind> kinds = SlashCommands.matching(mField.getText().toString());
        if (kinds.isEmpty()) {
            empty(R.string.blanc_ios_palette_no_command);
            return;
        }
        for (SlashCommands.Kind kind : kinds) {
            String command = SlashCommands.command(kind);
            String hint = mActivity.getString(hint(kind));
            // Go runs the first match. Keep the label as wide as the command itself.
            boolean primary = kind == kinds.get(0);
            LinearLayout view = new LinearLayout(mActivity);
            boolean stack = mActivity.getResources().getConfiguration().fontScale >= 1.3f;
            view.setOrientation(stack ? LinearLayout.VERTICAL : LinearLayout.HORIZONTAL);
            view.setGravity(Gravity.CENTER_VERTICAL);
            view.setPadding(dp(10), dp(7), dp(10), dp(7));
            view.setMinimumHeight(dp(48));
            view.setBackground(TabAppearance.ripple(mStyle.text,
                    primary ? mStyle.raised : Color.TRANSPARENT, dp(14)));
            TextView label = text(command, 14, primary ? mStyle.raised : mStyle.text, R.style.BlancTextAction);
            label.setTextDirection(View.TEXT_DIRECTION_LTR);
            label.setPadding(dp(10), dp(5), dp(10), dp(5));
            label.setBackground(TabAppearance.surface(
                    primary ? mStyle.text : TabAppearance.tint(mStyle.text, 0x13), dp(10)));
            view.addView(label, ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
            TextView detail = text(hint, 14, mStyle.text);
            detail.setSingleLine(false);
            detail.setPaddingRelative(stack ? 0 : dp(12), stack ? dp(6) : 0, 0, 0);
            view.addView(detail);
            view.setContentDescription(command + ", " + hint);
            view.setOnClickListener(v -> run(kind, argumentOf(mField.getText().toString())));
            mList.addView(view);
            inset(view, 12, 1);
            mRows.add(new Row(RowKind.COMMAND, command, hint, false, view, null));
        }
    }

    /**
     * The typed-text list. Its first row is always what Go does (#1445): a strong match, or
     * Search for "…" with the chosen engine, then the rest of the matches.
     */
    private void renderResults() {
        String query = AddressInput.trim(mField.getText().toString());
        List<QuickSwitcher.Result> results = search(query);
        boolean goesToMatch = QuickSwitcher.goTarget(query, results) != null;
        boolean isSearch = !query.isEmpty() && AddressInput.interpret(query).kind == AddressInput.Kind.SEARCH;
        if (goesToMatch) resultRows(results, true);
        if (isSearch) searchRow(query, !goesToMatch);
        if (!goesToMatch) resultRows(results, false);
        if (mRows.isEmpty()) empty(R.string.blanc_ios_palette_no_matches);
    }

    private void resultRows(List<QuickSwitcher.Result> results, boolean highlightFirst) {
        for (QuickSwitcher.Result result : results) {
            int icon = switch (result.source) {
                case TAB -> R.drawable.blanc_palette_globe;
                case PRIVATE_TAB -> R.drawable.blanc_grid_private;
                case FAVORITE -> R.drawable.blanc_palette_bookmark;
                case HISTORY -> R.drawable.blanc_palette_history;
                case REMOTE -> R.drawable.blanc_palette_cloud;
                case GROUP -> R.drawable.blanc_palette_chevron_right;
                case SPACE, REMOTE_SPACE -> R.drawable.blanc_spaces_glyph;
            };
            String subtitle = switch (result.source) {
                case GROUP, SPACE -> mActivity.getResources().getQuantityString(
                        R.plurals.blanc_newtab_groups_count, result.count, result.count);
                case REMOTE_SPACE -> mActivity.getString(R.string.blanc_spaces_on_device, result.subtitle);
                case REMOTE -> result.subtitle;
                case PRIVATE_TAB -> mActivity.getString(R.string.blanc_tab_private_label) + " · " + result.subtitle;
                case TAB -> mActivity.getString(R.string.blanc_ios_tabs_open_tabs) + " · " + result.subtitle;
                case FAVORITE -> mActivity.getString(R.string.blanc_pages_nav_bookmarks) + " · " + result.subtitle;
                case HISTORY -> mActivity.getString(R.string.blanc_pages_nav_history) + " · " + result.subtitle;
            };
            if (result.source == QuickSwitcher.Source.SPACE) {
                subtitle = mActivity.getString(R.string.blanc_spaces_menu_label) + " · " + subtitle;
            }
            switcherRow(RowKind.RESULT, icon, result.title, subtitle, highlightFirst, v -> {
                open(result);
                dismiss();
            });
            highlightFirst = false;
        }
    }

    private void searchRow(String query, boolean highlighted) {
        SettingsStore settings = new SettingsStore(ContextUtils.getAppSharedPreferences());
        String title = mActivity.getString(R.string.blanc_context_menu_search_for, query);
        String engine = SearchEngines.label(settings.searchEngine());
        switcherRow(RowKind.SEARCH, R.drawable.blanc_palette_search, title, engine, highlighted, v -> {
            mCallbacks.load(AddressInput.searchUrl(query, settings.searchTemplate()));
            dismiss();
        });
    }

    /** The Return cue belongs only to the action Go will perform, never to a typed URL's suggestions. */
    private void switcherRow(RowKind kind, int icon, String title, String subtitle, boolean highlighted,
            View.OnClickListener click) {
        LinearLayout view = row(icon, title, subtitle, highlighted, click);
        view.setMinimumHeight(dp(50));
        inset(view, 12, 2);
        if (highlighted) {
            TextView enter = text("\u21b5", 19, mStyle.text);
            enter.setIncludeFontPadding(false);
            enter.setGravity(Gravity.CENTER);
            enter.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);
            enter.setBackground(TabAppearance.surface(TabAppearance.tint(mStyle.text, 0x11), dp(7)));
            LinearLayout.LayoutParams key = new LinearLayout.LayoutParams(dp(26), dp(22));
            key.setMarginStart(dp(8));
            view.addView(enter, key);
        }
        mRows.add(new Row(kind, title, subtitle, highlighted, view, null));
    }

    /** /space: bare, the menu; a name, that set, This Phone too; a new name, the editor. */
    private void space(String name) {
        SpacesController spaces = SpacesController.current();
        if (spaces == null) return;
        if (name.isEmpty()) {
            SpacesCard.open(mActivity);
        } else if (name.equalsIgnoreCase(mActivity.getString(R.string.blanc_spaces_this_phone))) {
            spaces.show(null);
        } else {
            BlancSpaces.Space space = spaces.library().named(name);
            if (space != null) spaces.show(space.id);
            else SpacesCard.create(mActivity, name, null);
        }
    }

    /** /send: the current page to the device with that name, in any case. */
    private void sendActive(String name) {
        OtherDevices.Target target = OtherDevices.target(name);
        String active = mTabs.activeId();
        TabStore.Entry current = null;
        for (TabStore.Entry tab : mTabs.entries(false)) if (tab.id.equals(active)) current = tab;
        if (OtherDevices.targets().isEmpty()) {
            mCallbacks.notice(mActivity.getString(R.string.blanc_sends_none), IslandNotice.Kind.SEND_ISSUE);
            return;
        }
        if (target == null) {
            mCallbacks.notice(mActivity.getString(R.string.blanc_sends_no_match, name), IslandNotice.Kind.SEND_ISSUE);
            return;
        }
        if (current == null || mTabs.privateSelected()) return;
        OtherDevices.send(current.url, current.title, target,
                status -> reportSend(mActivity, status, target.name, mCallbacks));
    }

    static void reportSend(Activity activity, String status, String device, IslandNotice.Listener listener) {
        listener.notice(sendResult(activity, status, device),
                "sent".equals(status) ? IslandNotice.Kind.SENT : IslandNotice.Kind.SEND_ISSUE);
    }

    /** "Sent", never "delivered". */
    public static String sendResult(Activity activity, String status, String device) {
        if ("sent".equals(status)) return activity.getString(R.string.blanc_sends_sent, device);
        return activity.getString("unavailable".equals(status) ? R.string.blanc_sends_unavailable : R.string.blanc_sends_failed);
    }

    private List<QuickSwitcher.Result> search(String query) {
        List<QuickSwitcher.Tab> candidates = new ArrayList<>();
        for (boolean privateTabs : new boolean[] {false, true}) {
            for (TabStore.Entry tab : mTabs.entries(privateTabs)) {
                candidates.add(new QuickSwitcher.Tab(tab.id, tab.title, tab.url, tab.groupId, privateTabs));
            }
        }
        List<QuickSwitcher.Group> groups = new ArrayList<>();
        for (TabStore.Group group : mTabs.groups()) groups.add(new QuickSwitcher.Group(group.id, group.name));
        // History joins the switcher with Android's history search (after A2).
        List<QuickSwitcher.Page> pages = new ArrayList<>(mCallbacks.favorites());
        for (OtherDevices.Device device : OtherDevices.devices()) {
            for (OtherDevices.Page tab : device.tabs) {
                pages.add(new QuickSwitcher.Page(tab.url, tab.title, tab.url, device.name));
            }
        }
        List<QuickSwitcher.RemoteSpace> remote = new ArrayList<>();
        for (JSONObject row : SyncedSpaces.remoteSpaces()) {
            remote.add(new QuickSwitcher.RemoteSpace(row.optString("id"), row.optString("name"), row.optString("device")));
        }
        return QuickSwitcher.search(query, candidates, pages, List.of(), groups, switcherSets(), remote);
    }

    /** Every Space but the shown one, and This Phone while a Space is shown. */
    private List<QuickSwitcher.TabSet> switcherSets() {
        List<QuickSwitcher.TabSet> sets = new ArrayList<>();
        SpacesController spaces = SpacesController.current();
        if (spaces == null) return sets;
        String shown = spaces.library().shownId;
        if (shown != null) {
            sets.add(new QuickSwitcher.TabSet(
                    "", mActivity.getString(R.string.blanc_spaces_this_phone), spaces.tabCount(null)));
        }
        for (BlancSpaces.Space space : spaces.library().spaces) {
            if (!space.id.equals(shown)) sets.add(new QuickSwitcher.TabSet(space.id, space.name, spaces.tabCount(space.id)));
        }
        return sets;
    }

    private void heading(String title, int count) {
        LinearLayout view = new LinearLayout(mActivity);
        view.setGravity(Gravity.CENTER_VERTICAL);
        view.setPadding(dp(22), dp(10), dp(22), dp(8));
        TextView label = text(title, 15, mStyle.text, R.style.BlancTextAction);
        view.addView(label, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1));
        view.addView(TabAppearance.count(mActivity, count, mStyle.text));
        view.setAccessibilityHeading(true);
        view.setContentDescription(String.format(Locale.getDefault(), "%s  %d", title, count));
        mList.addView(view);
        mRows.add(new Row(RowKind.HEADING, title, String.valueOf(count), false, view, null));
    }

    /**
     * A group's header opens its block: the header and its tabs share one tint, as desktop's ⌘L
     * panel draws a group, so loose tabs after it never read as its members. The dot sits in the
     * tabs' icon column and the chevron in their trash's.
     */
    private void groupRow(TabStore.Group group, int count, boolean closesBlock) {
        LinearLayout view = new LinearLayout(mActivity);
        view.setGravity(Gravity.CENTER_VERTICAL);
        view.setMinimumHeight(dp(48));
        view.setPaddingRelative(dp(10), dp(2), 0, closesBlock ? dp(2) : 0);
        view.setBackground(wash(group, true, closesBlock));
        View dot = new View(mActivity);
        GradientDrawable disc = new GradientDrawable();
        disc.setShape(GradientDrawable.OVAL);
        disc.setColor(group.color == null ? secondary() : Color.parseColor(group.color));
        dot.setBackground(disc);
        LinearLayout.LayoutParams dotLp = new LinearLayout.LayoutParams(dp(8), dp(8));
        dotLp.setMarginStart(dp(12));
        dotLp.setMarginEnd(dp(18));
        view.addView(dot, dotLp);
        TextView name = text(group.name, 14, mStyle.text, R.style.BlancTextSection);
        view.addView(name, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1));
        view.addView(TabAppearance.count(mActivity, count, mStyle.text));
        view.setForeground(TabAppearance.ripple(mStyle.text, Color.TRANSPARENT, dp(16)));
        view.addView(icon(group.collapsed ? R.drawable.blanc_palette_chevron_right : R.drawable.blanc_palette_chevron_down,
                secondary()), new LinearLayout.LayoutParams(dp(44), dp(20)));
        String action = mActivity.getString(group.collapsed ? R.string.blanc_group_unfold : R.string.blanc_group_fold);
        // TalkBack hears the name, the count and what a tap does, as the iPhone's label and hint.
        view.setContentDescription(group.name + ", "
                + mActivity.getResources().getQuantityString(R.plurals.blanc_newtab_groups_count, count, count) + ", " + action);
        // Instant, as the iPhone's (#1469): the header and its rows change in one frame.
        view.setOnClickListener(v -> {
            mTabs.setGroupCollapsed(group.id, !group.collapsed);
            render();
        });
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT);
        lp.setMargins(dp(12), dp(4), dp(12), closesBlock ? dp(2) : 0);
        mList.addView(view, lp);
        mRows.add(new Row(RowKind.GROUP, group.name, String.valueOf(count), false, view, null));
    }

    /** A folded group's one row, as desktop's panel: "N tabs tucked away"; a tap unfolds it. */
    private void tuckedRow(TabStore.Group group, int count) {
        String label = mActivity.getResources().getQuantityString(R.plurals.blanc_tab_groups_tucked, count, count);
        TextView view = text(label, 13, secondary());
        view.setPaddingRelative(dp(26), dp(8), dp(10), dp(10));
        view.setGravity(Gravity.CENTER_VERTICAL);
        view.setMinHeight(dp(48));
        view.setOnClickListener(v -> {
            mTabs.setGroupCollapsed(group.id, false);
            render();
        });
        // Inside the group's block, closing it: it stands for the group's tabs.
        view.setBackground(wash(group, false, true));
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT);
        lp.setMargins(dp(12), 0, dp(12), dp(4));
        mList.addView(view, lp);
        mRows.add(new Row(RowKind.TUCKED, label, "", false, view, null));
    }

    /**
     * A tab's row; in a group, `last` closes the group's block under it. A swipe to the left shows
     * a trash button and a full swipe closes the tab (#1463, #1466): no × to miss and open it
     * instead. The current tab is its row's highlight, without a dot (#1466).
     */
    private void tabRow(TabStore.Entry tab, TabStore.@Nullable Group group, boolean last) {
        boolean blanc = tab.url.startsWith(PAGES);
        String title = tab.title.isEmpty() ? mActivity.getString(R.string.blanc_tab_untitled) : tab.title;
        String subtitle = blanc ? "Blanc" : host(tab.url);
        boolean selected = tab.id.equals(mTabs.activeId()) && tab.privateTab == mTabs.privateSelected();
        int icon = tab.privateTab ? R.drawable.blanc_grid_private
                : blanc ? R.drawable.blanc_island_mark : R.drawable.blanc_palette_globe;
        View main = row(icon, title, subtitle, selected, v -> {
            mTabs.select(tab.id);
            dismiss();
        });
        if (tab.privateTab) {
            main.setContentDescription(mActivity.getString(R.string.blanc_tab_private_label)
                    + ", " + main.getContentDescription());
        }
        SwipeToCloseRow swipe = swipeable(main, mActivity.getString(R.string.blanc_ios_tabs_close, title), group, last, () -> {
            mTabs.close(tab.id);
            render();
        });
        mRows.add(new Row(RowKind.TAB, title, subtitle, selected, main, swipe.trash()));
    }

    /**
     * Moves a drawn row into a {@link SwipeToCloseRow} that closes it with `onClose`. In a group,
     * the group's tint stays under the sliding row, and `last` rounds the block's bottom.
     */
    private SwipeToCloseRow swipeable(View main, String label, TabStore.@Nullable Group group, boolean last,
            Runnable onClose) {
        int index = mList.indexOfChild(main);
        mList.removeView(main);
        SwipeToCloseRow swipe = new SwipeToCloseRow(mActivity, main, label, onClose, mSwipes);
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT);
        if (group == null) {
            lp.setMargins(dp(12), dp(2), dp(12), dp(2));
        } else {
            // Inside a block, 4 on every side: rows inset 16 against the block's 12.
            lp.setMargins(dp(12), 0, dp(12), last ? dp(4) : 0);
            swipe.setPadding(dp(4), dp(2), dp(4), last ? dp(4) : dp(2));
            swipe.setBackground(wash(group, false, last));
        }
        mList.addView(swipe, index, lp);
        return swipe;
    }

    /** A row drawn straight into the list, `start` dp from the sheet's edges and `vertical` dp apart. */
    private void inset(View view, int start, int vertical) {
        LinearLayout.LayoutParams lp = (LinearLayout.LayoutParams) view.getLayoutParams();
        lp.setMargins(0, dp(vertical), 0, dp(vertical));
        lp.setMarginStart(dp(start));
        lp.setMarginEnd(dp(12));
        view.setLayoutParams(lp);
    }

    /** The current page's whole address, for the search row's pill; only for web pages. */
    private @Nullable String currentAddress() {
        String active = mTabs.activeId();
        for (TabStore.Entry tab : mTabs.entries(mTabs.privateSelected())) {
            if (tab.id.equals(active) && (tab.url.startsWith("https://") || tab.url.startsWith("http://"))) return tab.url;
        }
        return null;
    }

    /** Copies the page's whole address, which the Island shows only the site of, and closes. */
    private void copyLink() {
        String address = currentAddress();
        if (address == null) return;
        ClipboardManager clipboard = mActivity.getSystemService(ClipboardManager.class);
        if (clipboard != null) {
            clipboard.setPrimaryClip(ClipData.newPlainText(address, address));
            IslandNotice.copied(mActivity, mCallbacks);
        }
        dismiss();
    }

    /**
     * The page's whole address as a pill at the start of the search row while nothing's typed
     * (owner, 2026-11-21). A long one shows its start and fades out at the end rather than an
     * ellipsis. A tap puts it in the field to edit; holding it offers Copy Link; typing a new search
     * sets it aside. It replaced the copy button, which had replaced a row above the tabs (#1682).
     * 44 tall to tap, its capsule 30.
     */
    private TextView buildUrlPill() {
        TextView view = new TextView(mActivity);
        view.setTextAppearance(R.style.BlancTextBody);
        view.setTextSize(TypedValue.COMPLEX_UNIT_SP, 14);
        view.setTextColor(secondary());
        view.setSingleLine(true);
        view.setEllipsize(null);
        view.setHorizontalFadingEdgeEnabled(true);
        view.setFadingEdgeLength(dp(28));
        // An address reads left to right in every language, and fades at its right end.
        view.setLayoutDirection(View.LAYOUT_DIRECTION_LTR);
        view.setTextDirection(View.TEXT_DIRECTION_LTR);
        view.setGravity(Gravity.CENTER_VERTICAL | Gravity.START);
        GradientDrawable capsule = new GradientDrawable();
        capsule.setCornerRadius(dp(15));
        capsule.setColor((mStyle.text & 0x00FFFFFF) | 0x0F000000);
        view.setBackground(new InsetDrawable(capsule, 0, dp(7), 0, dp(7)));
        // After the background: setBackground takes the InsetDrawable's insets as the padding, which
        // left the address touching both ends of its capsule.
        view.setPadding(dp(10), 0, dp(10), 0);
        view.setOnClickListener(v -> editAddress());
        view.setOnLongClickListener(v -> {
            PopupMenu menu = ActionMenu.create(v, mStyle);
            ActionMenu.icon(menu.getMenu().add(R.string.blanc_tab_menu_copy_link),
                    R.drawable.blanc_action_link, mStyle.text).setOnMenuItemClickListener(item -> {
                copyLink();
                return true;
            });
            menu.show();
            return true;
        });
        view.setAccessibilityDelegate(new View.AccessibilityDelegate() {
            @Override
            public void onInitializeAccessibilityNodeInfo(View host, AccessibilityNodeInfo info) {
                super.onInitializeAccessibilityNodeInfo(host, info);
                info.addAction(new AccessibilityNodeInfo.AccessibilityAction(AccessibilityNodeInfo.ACTION_CLICK,
                        mActivity.getString(R.string.blanc_ios_palette_edit_address)));
                info.addAction(new AccessibilityNodeInfo.AccessibilityAction(
                        R.id.blanc_palette_copy_link_action, mActivity.getString(R.string.blanc_tab_menu_copy_link)));
            }

            @Override
            public boolean performAccessibilityAction(View host, int action, @Nullable Bundle args) {
                if (action != R.id.blanc_palette_copy_link_action) return super.performAccessibilityAction(host, action, args);
                copyLink();
                return true;
            }
        });
        return view;
    }

    /** Puts the page's whole address in the field to edit. */
    private void editAddress() {
        String address = currentAddress();
        if (address == null) return;
        mField.setText(address);
        mField.setSelection(address.length());
        mField.requestFocus();
    }

    private void empty(int message) {
        TextView view = text(mActivity.getString(message), 15, secondary());
        view.setPadding(dp(22), dp(14), dp(22), dp(14));
        mList.addView(view);
        mRows.add(new Row(RowKind.EMPTY, view.getText().toString(), "", false, view, null));
    }

    /** An icon, a title and a subtitle, at least 48 tall; added to the list. */
    private LinearLayout row(int icon, String title, String subtitle, boolean selected, View.OnClickListener click) {
        LinearLayout view = new LinearLayout(mActivity);
        view.setGravity(Gravity.CENTER_VERTICAL);
        view.setMinimumHeight(dp(48));
        view.setPadding(dp(10), 0, dp(10), 0);
        boolean received = icon == R.drawable.blanc_palette_sent;
        boolean device = icon == R.drawable.blanc_palette_cloud && subtitle.isEmpty();
        boolean inverse = received || (selected && mode() == Mode.SWITCHER);
        ImageView symbol = icon(icon, inverse ? mStyle.raised : (selected || device ? mStyle.text : secondary()));
        symbol.setBackground(TabAppearance.surface(
                inverse ? mStyle.text : TabAppearance.tint(mStyle.text, device ? 0x15 : 0x0E), dp(10)));
        symbol.setPadding(dp(5), dp(5), dp(5), dp(5));
        view.addView(symbol, new LinearLayout.LayoutParams(dp(32), dp(32)));
        LinearLayout words = new LinearLayout(mActivity);
        words.setOrientation(LinearLayout.VERTICAL);
        words.setPaddingRelative(dp(10), dp(6), 0, dp(6));
        TextView label = text(title, 15, mStyle.text,
                selected || received || device ? R.style.BlancTextAction : R.style.BlancTextLabel);
        words.addView(label);
        if (!subtitle.isEmpty() && !subtitle.equals(title)) {
            TextView detail = text(subtitle, 12, secondary());
            if (received) {
                detail.setSingleLine(false);
                detail.setMaxLines(2);
            }
            words.addView(detail);
        }
        view.addView(words, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1));
        if (received) {
            view.setMinimumHeight(dp(54));
            view.setBackground(TabAppearance.surface(TabAppearance.tint(mStyle.text, 0x0F), dp(17)));
            view.addView(icon(R.drawable.blanc_settings_open_elsewhere, secondary()),
                    new LinearLayout.LayoutParams(dp(22), dp(18)));
        } else if (selected) {
            GradientDrawable selection = TabAppearance.surface(mStyle.raised, dp(14));
            selection.setStroke(Math.max(1, dp(0.75f)), mStyle.border);
            view.setBackground(selection);
            view.setElevation(dp(1));
        }
        view.setForeground(TabAppearance.ripple(mStyle.text, Color.TRANSPARENT, dp(14)));
        view.setSelected(selected);
        view.setOnClickListener(click);
        view.setContentDescription(subtitle.isEmpty() ? title : title + ", " + subtitle);
        // 12 from the sheet's edges, so every row's icon sits in one column (#1472).
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT);
        lp.setMargins(dp(12), 0, dp(12), 0);
        mList.addView(view, lp);
        return view;
    }

    private TextView text(String value, int sp, int color) {
        return text(value, sp, color, R.style.BlancTextBody);
    }

    private TextView text(String value, int sp, int color, int appearance) {
        TextView view = new TextView(mActivity);
        view.setTextAppearance(appearance);
        view.setText(value);
        view.setTextSize(TypedValue.COMPLEX_UNIT_SP, sp);
        view.setTextColor(color);
        view.setSingleLine(true);
        view.setEllipsize(TextUtils.TruncateAt.END);
        return view;
    }

    private ImageView icon(int drawable, int tint) {
        ImageView view = new ImageView(mActivity);
        view.setImageResource(drawable);
        if (drawable != R.drawable.blanc_island_mark) view.setImageTintList(ColorStateList.valueOf(tint));
        view.setScaleType(ImageView.ScaleType.CENTER_INSIDE);
        return view;
    }

    private ImageButton button(int drawable, int label, View.OnClickListener click) {
        ImageButton view = new ImageButton(mActivity);
        view.setImageResource(drawable);
        view.setImageTintList(ColorStateList.valueOf(mStyle.text));
        view.setBackground(TabAppearance.ripple(mStyle.text, Color.TRANSPARENT, dp(24)));
        if (label != 0) view.setContentDescription(mActivity.getString(label));
        view.setOnClickListener(click);
        return view;
    }

    private View hairline(int inset) {
        View view = new View(mActivity);
        view.setBackgroundColor(mStyle.border);
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT,
                Math.max(1, Math.round(0.5f * mDensity)));
        lp.setMargins(inset, 0, inset, 0);
        view.setLayoutParams(lp);
        return view;
    }

    /** A group's block: its color's wash, or the ink's, as the iPhone tints it. */
    private GradientDrawable wash(TabStore.Group group, boolean top, boolean bottom) {
        GradientDrawable wash = new GradientDrawable();
        int alpha = mStyle.dark ? 0x29 : 0x1A;
        int base = group.color == null ? mStyle.text : Color.parseColor(group.color);
        if (group.color == null) alpha = mStyle.dark ? 0x12 : 0x09;
        wash.setColor((base & 0x00FFFFFF) | (alpha << 24));
        // One block: rounded where it begins and ends, square where its rows meet.
        float t = top ? dp(18) : 0;
        float b = bottom ? dp(18) : 0;
        wash.setCornerRadii(new float[] {t, t, t, t, b, b, b, b});
        return wash;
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

    // Acting.

    private void go() {
        String input = AddressInput.trim(mField.getText().toString());
        if (input.isEmpty()) return;
        if (input.startsWith("/")) {
            SlashCommands.Parsed parsed = SlashCommands.parse(input);
            if (parsed != null) run(parsed.kind, parsed.argument);
            return;
        }
        QuickSwitcher.Result target = QuickSwitcher.goTarget(input, search(input));
        if (target != null) {
            open(target);
        } else {
            AddressInput.Result r = AddressInput.interpret(input);
            SettingsDestination settings = SettingsDestination.resolve(r.value);
            if (r.kind == AddressInput.Kind.SEARCH) {
                mCallbacks.load(AddressInput.searchUrl(
                        r.value, new SettingsStore(ContextUtils.getAppSharedPreferences()).searchTemplate()));
            } else if (settings != null) {
                // blanc://settings is Settings itself, native as on the iPhone, not a served page.
                mCallbacks.settings(settings);
            } else if (!AddressInput.isBlancPage(r.value)) {
                mCallbacks.load(r.value);
            } else {
                // Blanc's own addresses open the pages Android serves (D34); the rest open nothing.
                String page = AddressInput.servedPage(r.value);
                if (page != null) mCallbacks.load(page);
            }
        }
        dismiss();
    }

    private void open(QuickSwitcher.Result result) {
        if (result.id.startsWith("group:")) {
            String groupId = result.id.substring("group:".length());
            mTabs.setGroupCollapsed(groupId, false);
            for (TabSections.Section section : mTabs.sections()) {
                if (groupId.equals(section.groupId) && !section.tabIds.isEmpty()) mTabs.select(section.tabIds.get(0));
            }
        } else if (result.id.startsWith("local:")) {
            mTabs.select(result.id.substring("local:".length()));
        } else if (result.id.startsWith("remoteSpace:")) {
            String id = result.id.substring("remoteSpace:".length());
            for (JSONObject row : SyncedSpaces.remoteSpaces()) {
                if (id.equals(row.optString("id"))) new BringSpaceSheet(mActivity, row).show();
            }
        } else if (result.id.startsWith("set:")) {
            SpacesController spaces = SpacesController.current();
            String id = result.id.substring("set:".length());
            if (spaces != null) spaces.show(id.isEmpty() ? null : id);
        } else if (result.url != null) {
            mCallbacks.openTab(result.url);
        }
    }

    private void openTab(String url) {
        mCallbacks.openTab(url);
        dismiss();
    }

    private static String argumentOf(String input) {
        String trimmed = AddressInput.trim(input);
        int space = trimmed.indexOf(' ');
        return space < 0 ? "" : AddressInput.trim(trimmed.substring(space));
    }

    /** Runs a command; a bare /group waits for a name, as on the iPhone. */
    private void run(SlashCommands.Kind kind, String argument) {
        String active = mTabs.activeId();
        switch (kind) {
            case SYNC -> mCallbacks.sync();
            case SETTINGS -> {
                dismiss();
                mCallbacks.settings(SettingsDestination.ROOT);
            }
            case SPACE -> {
                space(argument);
                dismiss();
                return;
            }
            case SEND -> {
                if (argument.isEmpty()) {
                    mField.setText(SEND_PREFIX);
                    mField.setSelection(mField.length());
                    return;
                }
                sendActive(argument);
            }
            case FAVORITES -> mCallbacks.openTab(PAGES + "bookmarks.html");
            case HISTORY -> mCallbacks.openTab(PAGES + "history.html");
            case NEW -> mTabs.newTab();
            case PRIVATE -> mTabs.newPrivateTab();
            case CLOSE -> {
                if (active != null) mTabs.close(active);
            }
            case REOPEN -> mTabs.reopenLast();
            case GROUP -> {
                if (argument.isEmpty() || active == null) {
                    mField.setText(GROUP_PREFIX);
                    mField.setSelection(mField.length());
                    return;
                }
                try {
                    mTabs.createGroup(argument, active);
                } catch (BlancTabs.GroupNameException e) {
                    return;
                }
            }
            case UNGROUP -> {
                if (active != null) mTabs.moveToGroup(active, null);
            }
            case CLOSE_GROUP -> {
                String group = groupOf(active);
                if (group != null) mTabs.closeGroup(group);
            }
            case THEME -> mCallbacks.setTheme(argument.toLowerCase(Locale.ROOT));
            case READER -> mCallbacks.reader();
            case FIND -> mCallbacks.find();
            case BLOCK_ADS -> mCallbacks.blockAds();
            case ALLOW_ADS -> mCallbacks.allowAds();
            default -> {
                return;
            }
        }
        dismiss();
    }

    private @Nullable String groupOf(@Nullable String tabId) {
        if (tabId == null) return null;
        for (TabStore.Entry tab : mTabs.entries(false)) if (tab.id.equals(tabId)) return tab.groupId;
        return null;
    }

    private static int hint(SlashCommands.Kind kind) {
        return switch (kind) {
            case FAVORITES -> R.string.blanc_slash_favorites_hint;
            case SYNC -> R.string.blanc_slash_sync_hint;
            case SETTINGS -> R.string.blanc_slash_settings_hint;
            case SEND -> R.string.blanc_slash_send_hint;
            case SPACE -> R.string.blanc_slash_space_hint;
            case HISTORY -> R.string.blanc_slash_history_hint;
            case NEW -> R.string.blanc_slash_new_hint;
            case PRIVATE -> R.string.blanc_slash_private_hint;
            case CLOSE -> R.string.blanc_slash_close_hint;
            case REOPEN -> R.string.blanc_slash_reopen_hint;
            case GROUP -> R.string.blanc_slash_group_hint;
            case UNGROUP -> R.string.blanc_slash_ungroup_hint;
            case CLOSE_GROUP -> R.string.blanc_slash_close_group_hint;
            case READER -> R.string.blanc_slash_reader_hint;
            case FIND -> R.string.blanc_slash_find_hint;
            case BLOCK_ADS -> R.string.blanc_slash_block_ads_hint;
            case ALLOW_ADS -> R.string.blanc_slash_allow_ads_hint;
            case THEME -> R.string.blanc_slash_theme_hint;
            default -> R.string.blanc_ios_palette_no_command;
        };
    }
}
