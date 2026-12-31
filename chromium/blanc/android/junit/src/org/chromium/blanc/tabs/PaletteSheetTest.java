// Copyright 2026 Bananify Creative. MIT; see LICENSE.

package org.chromium.blanc.tabs;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import android.app.Activity;
import android.app.Dialog;
import android.content.ClipboardManager;
import android.graphics.drawable.GradientDrawable;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowInsets;
import android.view.accessibility.AccessibilityNodeInfo;
import android.view.inputmethod.EditorInfo;
import android.widget.GridLayout;
import android.widget.ScrollView;
import android.widget.TextView;

import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.Robolectric;
import org.robolectric.shadows.ShadowDialog;
import org.robolectric.shadows.ShadowLooper;

import org.chromium.base.ContextUtils;
import org.chromium.blanc.settings.SettingsDestination;
import org.chromium.blanc.settings.SettingsStore;
import org.chromium.base.test.BaseRobolectricTestRunner;
import org.chromium.blanc.island.IslandNotice;
import org.chromium.blanc.palette.PaletteSheet;
import org.chromium.blanc.palette.SwipeToCloseRow;
import org.chromium.blanc.spaces.BlancSpaces;
import org.chromium.blanc.spaces.SpaceSwitcher;
import org.chromium.blanc.spaces.SpacesCard;
import org.chromium.blanc.spaces.SpacesController;

import java.lang.reflect.Proxy;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.TimeUnit;

/** The palette as Blanc for iPhone draws it (PaletteSheet.swift), over a plain tab store. */
@RunWith(BaseRobolectricTestRunner.class)
public class PaletteSheetTest {
    private Activity mActivity;
    private FakeTabStore mStore;
    private BlancTabs mTabs;
    private final List<String> mLoaded = new ArrayList<>();
    private final List<SettingsDestination> mSettings = new ArrayList<>();
    private final List<String> mOpened = new ArrayList<>();
    private final List<String> mThemes = new ArrayList<>();
    private List<QuickSwitcher.Page> mFavorites = new ArrayList<>();
    private String mA;
    private String mB;
    private String mC;

    private int mStripHeight;
    private boolean mReaderAvailable;
    private boolean mReaderActive;
    private final PaletteSheet.Callbacks mCallbacks =
            new PaletteSheet.Callbacks() {
                @Override
                public int stripHeight() {
                    return mStripHeight;
                }

                @Override
                public void load(String url) {
                    mLoaded.add(url);
                }

                @Override
                public void openTab(String url) {
                    mOpened.add(url);
                }

                @Override
                public void setTheme(String argument) {
                    mThemes.add(argument);
                }

                @Override
                public List<QuickSwitcher.Page> favorites() {
                    return mFavorites;
                }

                @Override
                public void find() {
                    mThemes.add("find");
                }

                @Override
                public void reader() {
                    mThemes.add("reader");
                }

                @Override
                public boolean readerAvailable() {
                    return mReaderAvailable;
                }

                @Override
                public boolean readerActive() {
                    return mReaderActive;
                }

                @Override
                public void sync() {}

                @Override
                public void settings(SettingsDestination destination) {
                    mSettings.add(destination);
                }

                @Override
                public void notice(String text, IslandNotice.Kind kind) {}

                @Override
                public void blockAds() {
                    mThemes.add("block-ads");
                }

                @Override
                public void allowAds() {
                    mThemes.add("allow-ads");
                }
            };

    @Before
    public void setUp() {
        mActivity = Robolectric.buildActivity(Activity.class).setup().get();
        mStore = new FakeTabStore();
        mTabs = new BlancTabs(mStore, () -> 0);
        mA = mStore.create("https://a.example/", false, null, -1);
        mB = mStore.create("https://b.example/", false, null, -1);
        mC = mStore.create("https://example.com/", false, null, -1);
        String g = mTabs.createGroup("Research", mA);
        mTabs.moveToGroup(mB, g);
        mStore.select(mC);
    }

    private PaletteSheet show() {
        PaletteSheet sheet = PaletteSheet.show(mActivity, mTabs, mCallbacks);
        ShadowLooper.idleMainLooper();
        return sheet;
    }

    private static List<String> titles(PaletteSheet sheet, PaletteSheet.RowKind kind) {
        List<String> out = new ArrayList<>();
        for (PaletteSheet.Row row : sheet.rows()) if (row.kind == kind) out.add(row.title);
        return out;
    }

    /** A row by its title. */
    private static PaletteSheet.Row row(PaletteSheet sheet, String title) {
        for (PaletteSheet.Row row : sheet.rows()) {
            if (row.title.equals(title)) return row;
        }
        throw new AssertionError("no row " + title);
    }

    /** Lets a row's slide finish. */
    private static void settle() {
        ShadowLooper.idleMainLooper(1, TimeUnit.SECONDS);
    }

    private static void type(PaletteSheet sheet, String text) {
        sheet.field().setText(text);
        ShadowLooper.idleMainLooper();
    }

    private static void go(PaletteSheet sheet) {
        sheet.field().onEditorAction(EditorInfo.IME_ACTION_GO);
        ShadowLooper.idleMainLooper();
    }

    @Test
    public void theReadersButtonIsThereForAnArticleOnly() {
        assertEquals(View.GONE, show().readerButton().getVisibility());
        mReaderAvailable = true;
        PaletteSheet sheet = show();
        assertEquals(View.VISIBLE, sheet.readerButton().getVisibility());
        assertEquals("Enter Reader Mode", sheet.readerButton().getContentDescription());
        sheet.readerButton().performClick();
        assertEquals(List.of("reader"), mThemes);
        assertFalse(sheet.isShowing());
        mReaderAvailable = false;
        mReaderActive = true;
        sheet = show();
        assertEquals(View.VISIBLE, sheet.readerButton().getVisibility());
        assertEquals("Exit Reader Mode", sheet.readerButton().getContentDescription());
    }

    @Test
    public void slashReaderTogglesTheReader() {
        PaletteSheet sheet = show();
        type(sheet, "/reader");
        go(sheet);
        assertEquals(List.of("reader"), mThemes);
        assertFalse(sheet.isShowing());
    }

    @Test
    public void atRestItListsTheTabsByGroupWithTheActiveTabSelected() {
        PaletteSheet sheet = show();
        assertEquals(PaletteSheet.Mode.TABS, sheet.mode());
        assertEquals(List.of("Open tabs"), titles(sheet, PaletteSheet.RowKind.HEADING));
        assertEquals(List.of("Research"), titles(sheet, PaletteSheet.RowKind.GROUP));
        assertEquals("2", row(sheet, "Research").subtitle);
        assertEquals(List.of("https://a.example/", "https://b.example/", "https://example.com/"),
                titles(sheet, PaletteSheet.RowKind.TAB));
        assertTrue(row(sheet, "https://example.com/").selected);
        assertFalse(row(sheet, "https://a.example/").selected);
    }

    @Test
    public void aGroupsHeaderFoldsIt() {
        PaletteSheet sheet = show();
        row(sheet, "Research").view.performClick();
        ShadowLooper.idleMainLooper();
        assertEquals(List.of("https://example.com/"), titles(sheet, PaletteSheet.RowKind.TAB));
        assertTrue(mStore.groups().get(0).collapsed);
        // As desktop's panel and the shared scenario (F3-3) show it.
        assertEquals(List.of("2 tabs tucked away"), titles(sheet, PaletteSheet.RowKind.TUCKED));
    }

    @Test
    public void privateTabsAreTheirOwnSectionAfterTheNormalTabs() {
        mStore.create("https://p.example/", true, null, -1);
        mStore.select(mC);
        PaletteSheet sheet = show();
        assertEquals(List.of("Open tabs", "Private"), titles(sheet, PaletteSheet.RowKind.HEADING));
        List<String> tabs = titles(sheet, PaletteSheet.RowKind.TAB);
        assertEquals("https://p.example/", tabs.get(tabs.size() - 1));
    }

    @Test
    public void tappingATabSwitchesToItAndItsCloseButtonClosesIt() {
        PaletteSheet sheet = show();
        row(sheet, "https://a.example/").view.performClick();
        assertEquals(mA, mStore.activeId(false));
        assertFalse(sheet.isShowing());
        PaletteSheet again = show();
        PaletteSheet.Row b = row(again, "https://b.example/");
        assertEquals("Close https://b.example/", b.button.getContentDescription().toString());
        b.button.performClick();
        ShadowLooper.idleMainLooper();
        assertFalse(titles(again, PaletteSheet.RowKind.TAB).contains("https://b.example/"));
    }

    @Test
    public void slashListsA2sCommandsWithTheirHints() {
        PaletteSheet sheet = show();
        type(sheet, "/");
        assertEquals(PaletteSheet.Mode.SLASH, sheet.mode());
        assertEquals(List.of("/favorites", "/history", "/settings", "/sync", "/new", "/private", "/close", "/reopen", "/group",
                "/ungroup", "/close-group", "/send", "/reader", "/find", "/block-ads", "/allow-ads", "/theme", "/space"), titles(sheet, PaletteSheet.RowKind.COMMAND));
        assertEquals("Close this tab", row(sheet, "/close").subtitle);
        type(sheet, "/cl");
        assertEquals(List.of("/close", "/close-group"), titles(sheet, PaletteSheet.RowKind.COMMAND));
        type(sheet, "/zz");
        assertEquals(List.of("No matching command"), titles(sheet, PaletteSheet.RowKind.EMPTY));
    }

    @Test
    public void aBareGroupCommandAsksForANameAndANamedOneGroupsTheTab() {
        PaletteSheet sheet = show();
        type(sheet, "/group");
        go(sheet);
        assertTrue(sheet.isShowing());
        assertEquals("/group ", sheet.field().getText().toString());
        type(sheet, "/group research");
        go(sheet);
        assertFalse(sheet.isShowing());
        assertEquals(1, mStore.groups().size());
        assertEquals(mStore.groups().get(0).id, mStore.tabs(false).get(2).groupId);
    }

    @Test
    public void aSearchGoesToTheEngineChosenInSettings() {
        ContextUtils.getAppSharedPreferences().edit().putString("blanc.search_engine", "kagi").commit();
        try {
            go(withText("hello world"));
            assertEquals("https://kagi.com/search?q=hello%20world", mLoaded.get(mLoaded.size() - 1));
        } finally {
            ContextUtils.getAppSharedPreferences().edit().remove("blanc.search_engine").commit();
        }
    }

    @Test
    public void tappingAnotherCommandRunsThatRowInsteadOfTheFirstMatch() {
        PaletteSheet sheet = withText("/");
        row(sheet, "/new").view.performClick();
        assertEquals(4, mStore.tabs(false).size());
        assertTrue(mOpened.isEmpty());
        assertFalse(sheet.isShowing());
    }

    @Test
    public void commandsRunThroughTheTabsAndCallbacks() {
        go(withText("/new"));
        assertEquals(4, mStore.tabs(false).size());
        go(withText("/close"));
        assertEquals(3, mStore.tabs(false).size());
        go(withText("/reopen"));
        assertEquals(4, mStore.tabs(false).size());
        go(withText("/favorites"));
        go(withText("/theme dark"));
        assertEquals(List.of("chrome://blanc/bookmarks.html"), mOpened);
        assertEquals(List.of("dark"), mThemes);
        go(withText("/find"));
        assertEquals(List.of("dark", "find"), mThemes);
        go(withText("/private"));
        assertEquals(1, mStore.tabs(true).size());
    }

    private PaletteSheet withText(String text) {
        PaletteSheet sheet = show();
        type(sheet, text);
        return sheet;
    }

    @Test
    public void typingSearchesTabsAndFavorites() {
        mFavorites = List.of(new QuickSwitcher.Page("f", "Example docs", "https://docs.example/"));
        PaletteSheet sheet = show();
        type(sheet, "exa");
        assertEquals(PaletteSheet.Mode.SWITCHER, sheet.mode());
        List<String> results = titles(sheet, PaletteSheet.RowKind.RESULT);
        assertTrue(results.size() <= 12);
        assertEquals("Example docs", results.get(results.size() - 1));
        // An address with no match: there's no search to offer either (#1445).
        type(sheet, "zzzz.example");
        assertEquals(List.of("No matches. Press Return to open it as an address or search."),
                titles(sheet, PaletteSheet.RowKind.EMPTY));
    }

    @Test
    public void goOpensAStrongMatchOrLoadsTheTypedAddressOrSearch() {
        mStore.select(mA);
        go(withText("example.com"));
        assertEquals(List.of("https://example.com"), mLoaded);
        go(withText("how tall is everest"));
        assertEquals("https://duckduckgo.com/?q=how%20tall%20is%20everest", mLoaded.get(1));
        PaletteSheet sheet = withText("b.example/");
        go(sheet);
        assertEquals(3, mLoaded.size());
        PaletteSheet strong = withText("research");
        go(strong);
        assertEquals(3, mLoaded.size());
        assertEquals(mA, mStore.activeId(false));
    }

    @Test
    public void theFooterOpensANewTabAndThePages() {
        PaletteSheet sheet = show();
        sheet.newTabButton().performClick();
        assertEquals(4, mStore.tabs(false).size());
        assertFalse(sheet.isShowing());
        PaletteSheet again = show();
        again.historyButton().performClick();
        assertEquals(List.of("chrome://blanc/history.html"), mOpened);
    }

    @Test
    public void controlsHaveTheIphonesLabels() {
        PaletteSheet sheet = show();
        // While nothing's typed the current page's address shows in its pill and the placeholder
        // steps aside (#1693); typing brings the placeholder back to the field.
        assertEquals(null, sheet.field().getHint());
        sheet.field().setText("x");
        ShadowLooper.idleMainLooper();
        assertEquals("Search, enter URL or / for commands", sheet.field().getHint().toString());
        sheet.field().setText("");
        ShadowLooper.idleMainLooper();
        assertEquals("Clear search", sheet.clearButton().getContentDescription().toString());
        assertEquals("Collapse Island", sheet.collapseButton().getContentDescription().toString());
        assertEquals("Favorites", sheet.favoritesButton().getContentDescription().toString());
        sheet.collapseButton().performClick();
        assertFalse(sheet.isShowing());
    }

    @Test
    public void blancAddressesOpenTheServedPagesAndUnservedOnesNothing() {
        go(withText("blanc://history"));
        assertEquals(List.of("chrome://blanc/history.html"), mLoaded);
        go(withText("blanc://newtab/?private=1"));
        assertEquals("chrome://blanc/newtab.html?private=1", mLoaded.get(1));
        PaletteSheet settings = withText("blanc://settings");
        go(settings);
        assertEquals(2, mLoaded.size());
        assertFalse(settings.isShowing());
        // Blanc doesn't offer Mahjong on phones yet: its address opens nothing.
        go(withText("blanc://mahjong"));
        assertEquals(2, mLoaded.size());
    }

    @Test
    public void blancSettingsAddressesOpenSettingsAtTheirPart() {
        go(withText("blanc://settings"));
        go(withText("blanc://settings#sync"));
        go(withText("blanc://settings#privacy"));
        assertEquals(List.of(SettingsDestination.ROOT, SettingsDestination.SYNC, SettingsDestination.PRIVACY), mSettings);
        assertTrue(mLoaded.isEmpty());
    }

    @Test
    public void slashSettingsOpensSettings() {
        PaletteSheet sheet = withText("/settings");
        go(sheet);
        assertEquals(List.of(SettingsDestination.ROOT), mSettings);
        assertFalse(sheet.isShowing());
    }

    @Test
    public void theSettingsButtonInTheFooterOpensSettings() {
        PaletteSheet sheet = show();
        assertEquals("Settings", sheet.settingsButton().getContentDescription().toString());
        sheet.settingsButton().performClick();
        assertEquals(List.of(SettingsDestination.ROOT), mSettings);
        assertFalse(sheet.isShowing());
    }

    private static void withSpace(Runnable body) {
        BlancSpaces library = new BlancSpaces();
        assertEquals(BlancSpaces.Result.OK, library.create("Work", BlancSpaces.COLORS[0], "briefcase"));
        SpaceSwitcher.Tabs unused = (SpaceSwitcher.Tabs) Proxy.newProxyInstance(
                SpaceSwitcher.Tabs.class.getClassLoader(), new Class<?>[] {SpaceSwitcher.Tabs.class}, (o, m, args) -> null);
        SpacesController.setCurrent(new SpacesController(library, unused));
        try {
            body.run();
        } finally {
            SpacesController.setCurrent(null);
        }
    }

    @Test
    public void theFooterHasNoSpaceMarkBeforeAnySpaceExists() {
        assertEquals(View.GONE, show().spaceButton().getVisibility());
    }

    // The closed Island has no room for it, so the open Island carries the mark.
    @Test
    public void theFooterShowsTheSpaceMarkOnceASpaceExists() {
        withSpace(() -> {
            PaletteSheet sheet = show();
            assertEquals(View.VISIBLE, sheet.spaceButton().getVisibility());
            assertEquals("Spaces", sheet.spaceButton().getContentDescription().toString());
        });
    }

    @Test
    public void deletingTheLastSpaceKeepsRecoveryAvailableOnlyOutsidePrivateTabs() {
        withSpace(() -> {
            BlancSpaces library = SpacesController.current().library();
            library.delete(library.spaces.get(0).id, System.currentTimeMillis());
            assertTrue(library.spaces.isEmpty());
            PaletteSheet sheet = show();
            assertEquals(View.VISIBLE, sheet.spaceButton().getVisibility());
            sheet.dismiss();
            mStore.select(mStore.create("https://private.example/", true, null, -1));
            assertEquals(View.GONE, show().spaceButton().getVisibility());
        });
    }

    @Test
    public void spaceChoicesKeepTheirSelectionWhenTheWindowNarrows() {
        withSpace(() -> {
            SpacesCard.create(mActivity, "Travel", null);
            Dialog dialog = ShadowDialog.getLatestDialog();
            try {
                ArrayList<View> matches = new ArrayList<>();
                dialog.getWindow().getDecorView().findViewsWithText(
                        matches, "Sage", View.FIND_VIEWS_WITH_CONTENT_DESCRIPTION);
                View sage = matches.get(0);
                GridLayout grid = (GridLayout) sage.getParent();
                float density = mActivity.getResources().getDisplayMetrics().density;
                sage.performClick();
                for (int columns : new int[] {8, 4, 8}) {
                    int width = Math.round(columns * 60 * density);
                    grid.measure(View.MeasureSpec.makeMeasureSpec(width, View.MeasureSpec.EXACTLY),
                            View.MeasureSpec.makeMeasureSpec(0, View.MeasureSpec.UNSPECIFIED));
                    grid.layout(0, 0, width, grid.getMeasuredHeight());
                    assertEquals(columns, grid.getColumnCount());
                    assertTrue(sage.isSelected());
                }
            } finally {
                dialog.dismiss();
            }
        });
    }

    @Test
    public void aPrivateTabsFooterHasNoSpaceMark() {
        withSpace(() -> {
            mStore.select(mStore.create("https://private.example/", true, null, -1));
            assertEquals(View.GONE, show().spaceButton().getVisibility());
        });
    }

    @Test
    public void aGroupsHeaderSaysItsCountAndWhetherItIsFolded() {
        PaletteSheet sheet = show();
        assertEquals("Research, 2 tabs, Fold group", row(sheet, "Research").view.getContentDescription().toString());
    }

    @Test
    public void theBlockingCommandsRunThroughTheCallbacks() {
        go(withText("/block-ads"));
        go(withText("/allow-ads"));
        assertEquals(List.of("block-ads", "allow-ads"), mThemes);
    }

    @Test
    public void aSendResultNamesTheDevice() {
        assertEquals("Sent to Mac.", PaletteSheet.sendResult(Robolectric.buildActivity(Activity.class).get(), "sent", "Mac"));
    }

    // #1682 and the owner on 2026-11-21: no search glass and no copy button; the search row starts
    // with the page's whole address as a pill while it's empty. A long one fades at its end rather
    // than an ellipsis. A tap puts it in the field to edit; TalkBack (or a long press) offers Copy
    // Link; typing sets it aside and clearing the field brings it back.
    @Test
    public void theSearchRowStartsWithTheAddressPill() {
        PaletteSheet sheet = show();
        assertEquals(PaletteSheet.RowKind.HEADING, sheet.rows().get(0).kind);
        TextView pill = sheet.urlPill();
        assertEquals("'clig' 0, 'calt' 0", pill.getFontFeatureSettings());
        assertEquals(pill.getFontFeatureSettings(), sheet.field().getFontFeatureSettings());
        assertEquals(View.VISIBLE, pill.getVisibility());
        assertEquals("https://example.com/", pill.getText().toString());
        assertNull("a long address fades, not an ellipsis", pill.getEllipsize());
        assertTrue(pill.isHorizontalFadingEdgeEnabled());
        int inset = Math.round(10 * pill.getResources().getDisplayMetrics().density);
        assertEquals("the address keeps its capsule's start padding", inset, pill.getPaddingStart());
        assertEquals("and its end padding", inset, pill.getPaddingEnd());
        assertNull("the placeholder steps aside for the address", sheet.field().getHint());
        type(sheet, "b");
        assertEquals("typing sets the address aside", View.GONE, pill.getVisibility());
        assertNotNull(sheet.field().getHint());
        type(sheet, "");
        assertEquals(View.VISIBLE, pill.getVisibility());
        String edit = null;
        int copy = -1;
        for (AccessibilityNodeInfo.AccessibilityAction a : pill.createAccessibilityNodeInfo().getActionList()) {
            if (a.getId() == AccessibilityNodeInfo.ACTION_CLICK) edit = String.valueOf(a.getLabel());
            if ("Copy Link".contentEquals(String.valueOf(a.getLabel()))) copy = a.getId();
        }
        assertEquals("Edit address", edit);
        assertTrue("no Copy Link action", copy != -1);
        assertTrue(pill.performClick());
        assertEquals("a tap edits the address in place", "https://example.com/", sheet.field().getText().toString());
        assertEquals(View.GONE, pill.getVisibility());
        assertTrue(sheet.isShowing());
        PaletteSheet again = show();
        assertTrue(again.urlPill().performAccessibilityAction(copy, null));
        ClipboardManager clipboard = mActivity.getSystemService(ClipboardManager.class);
        assertEquals("https://example.com/", clipboard.getPrimaryClip().getItemAt(0).getText().toString());
        assertFalse(again.isShowing());
    }

    @Test
    public void blancsOwnPagesHaveNoAddressPill() {
        mStore.select(mStore.create("chrome://blanc/newtab.html", false, null, -1));
        PaletteSheet sheet = show();
        assertEquals(PaletteSheet.RowKind.HEADING, sheet.rows().get(0).kind);
        assertEquals(View.GONE, sheet.urlPill().getVisibility());
        assertNotNull(sheet.field().getHint());
    }

    // #1682: the actions run along the Island's edge: Back (dimmed with nowhere to go) and New tab
    // as plain buttons, no filled capsule.
    @Test
    public void theActionsLeadWithBackAndNewTab() {
        PaletteSheet sheet = show();
        assertEquals("Back", sheet.backButton().getContentDescription().toString());
        assertFalse("nowhere to go back to", sheet.backButton().isEnabled());
        assertTrue(sheet.newTabButton() instanceof android.widget.ImageButton);
        assertEquals("New tab", sheet.newTabButton().getContentDescription().toString());
        assertFalse(sheet.atTop());
    }

    // The "No internet connection" strip runs along the top of the page: the sheet hangs below it.
    @Test
    public void atTheTopItHangsBelowTheOfflineStrip() {
        ContextUtils.getAppSharedPreferences()
                .edit()
                .putString(SettingsStore.POSITION_KEY, "top")
                .commit();
        int without = topMargin(show());
        mStripHeight = 63;
        assertEquals(without + 63, topMargin(show()));
    }

    private static int topMargin(PaletteSheet sheet) {
        assertTrue(sheet.atTop());
        View root = sheet.root();
        ((View) root.getParent()).dispatchApplyWindowInsets(new WindowInsets.Builder().build());
        return ((ViewGroup.MarginLayoutParams) root.getLayoutParams()).topMargin;
    }

    // On its side with the keyboard up, a phone leaves the sheet about 142dp: the actions step aside so
    // a row shows, and come back with the room.
    @Test
    public void aShortSheetShowsARowInsteadOfTheActions() {
        PaletteSheet sheet = show();
        type(sheet, "b");
        View root = sheet.root();
        float d = mActivity.getResources().getDisplayMetrics().density;
        layOut(root, Math.round(142 * d));
        assertFalse("the actions step aside", sheet.newTabButton().isShown());
        View row = sheet.rows().get(0).view;
        View scroll = row;
        while (!(scroll instanceof ScrollView)) scroll = (View) scroll.getParent();
        // A row's own least height (48dp): text here has no real font, so a row measures taller.
        View list = ((ScrollView) scroll).getChildAt(0);
        int room = scroll.getHeight() - list.getPaddingTop() - list.getPaddingBottom();
        assertTrue("room for a row: " + room + " px", room >= Math.round(48 * d));
        layOut(root, Math.round(400 * d));
        assertTrue("and come back", sheet.newTabButton().isShown());
    }

    private static void layOut(View root, int height) {
        root.measure(View.MeasureSpec.makeMeasureSpec(1000, View.MeasureSpec.EXACTLY),
                View.MeasureSpec.makeMeasureSpec(height, View.MeasureSpec.AT_MOST));
        root.layout(0, 0, root.getMeasuredWidth(), root.getMeasuredHeight());
    }

    // #1463/#1466: no × to miss; a swipe shows the trash, and TalkBack has Close Tab.
    @Test
    public void aTabRowHidesItsTrashUntilSwipedAndTalkBackCanCloseIt() {
        PaletteSheet sheet = show();
        PaletteSheet.Row b = row(sheet, "https://b.example/");
        assertEquals(View.GONE, ((View) b.button.getParent()).getVisibility());
        ((SwipeToCloseRow) b.view.getParent()).open();
        settle();
        assertEquals(View.VISIBLE, ((View) b.button.getParent()).getVisibility());
        // Opening another row shuts this one: one row open at a time.
        ((SwipeToCloseRow) row(sheet, "https://a.example/").view.getParent()).open();
        settle();
        assertEquals(View.GONE, ((View) b.button.getParent()).getVisibility());
        assertTrue(b.view.performAccessibilityAction(SwipeToCloseRow.closeActionId(), null));
        ShadowLooper.idleMainLooper();
        assertFalse(titles(sheet, PaletteSheet.RowKind.TAB).contains("https://b.example/"));
    }

    // A group's header and tabs share one tinted block, so loose tabs never read as members.
    @Test
    public void aGroupsTabsShareItsTintAndLooseTabsDoNot() {
        PaletteSheet sheet = show();
        View grouped = (View) row(sheet, "https://a.example/").view.getParent();
        View loose = (View) row(sheet, "https://example.com/").view.getParent();
        assertTrue(grouped.getBackground() instanceof GradientDrawable);
        assertEquals(null, loose.getBackground());
    }

    @Test
    public void aPrivateMatchKeepsItsLabelAndSwitchesToTheExistingTab() {
        String id = mStore.create("https://private.example/", true, null, -1);
        mStore.select(mC);
        PaletteSheet sheet = show();
        type(sheet, "private");
        PaletteSheet.Row match = sheet.rows().get(0);
        assertTrue(match.selected);
        assertEquals("Private tab · private.example", match.subtitle);
        assertTrue(match.view.getContentDescription().toString().contains("Private tab"));
        match.view.performClick();
        assertTrue(mTabs.privateSelected());
        assertEquals(id, mTabs.activeId());
    }

    // #1445: what Go does comes first: a strong match, or Search for "…" with the engine.
    @Test
    public void typedTextLeadsWithWhatGoDoes() {
        mFavorites = List.of(new QuickSwitcher.Page("f", "Kitten care", "https://kittens.example/"));
        PaletteSheet sheet = show();
        // Its letters in order, not a run of them: a weak match, so Go searches.
        type(sheet, "kittencare");
        assertEquals(PaletteSheet.RowKind.SEARCH, sheet.rows().get(0).kind);
        assertEquals("Search for \u201ckittencare\u201d", sheet.rows().get(0).title);
        assertEquals("DuckDuckGo", sheet.rows().get(0).subtitle);
        assertTrue(sheet.rows().get(0).view.isSelected());
        assertFalse(sheet.rows().get(1).selected);
        assertEquals("Favorites · https://kittens.example/", sheet.rows().get(1).subtitle);
        assertEquals(List.of("Kitten care"), titles(sheet, PaletteSheet.RowKind.RESULT));
        type(sheet, "research");
        assertEquals(PaletteSheet.RowKind.RESULT, sheet.rows().get(0).kind);
        type(sheet, "example.com");
        assertFalse(titles(sheet, PaletteSheet.RowKind.SEARCH).size() > 0);
        assertFalse(sheet.rows().get(0).view.isSelected());
        assertEquals("Open tabs · example.com", sheet.rows().get(0).subtitle);
        // A run of the title's letters is strong: the match comes first and Go opens it.
        type(sheet, "kitten");
        assertEquals("Kitten care", sheet.rows().get(0).title);
        assertTrue(sheet.rows().get(0).selected);
        assertFalse(sheet.rows().get(1).view.isSelected());
        assertEquals(PaletteSheet.RowKind.SEARCH, sheet.rows().get(1).kind);
        type(sheet, "kittencare");
        sheet.rows().get(0).view.performClick();
        assertEquals("https://duckduckgo.com/?q=kittencare", mLoaded.get(mLoaded.size() - 1));
    }
}
