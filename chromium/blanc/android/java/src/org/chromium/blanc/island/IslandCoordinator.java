// Copyright 2026 Bananify Creative. MIT; see LICENSE.

package org.chromium.blanc.island;

import android.animation.Animator;
import android.animation.ObjectAnimator;
import android.app.Activity;
import android.content.SharedPreferences;
import android.graphics.Bitmap;
import android.graphics.Rect;
import android.os.SystemClock;
import android.provider.Settings;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.accessibility.AccessibilityManager;
import android.view.animation.DecelerateInterpolator;
import android.widget.FrameLayout;

import androidx.core.graphics.Insets;
import androidx.core.view.WindowInsetsCompat;

import org.chromium.base.Callback;
import org.chromium.base.ContextUtils;
import org.chromium.base.supplier.NullableObservableSupplier;
import org.chromium.blanc.grid.TabGrid;
import org.chromium.blanc.settings.SettingsStore;
import org.chromium.blanc.settings.StartPageCustomize;
import org.chromium.build.annotations.NullMarked;
import org.chromium.build.annotations.Nullable;
import org.chromium.cc.mojom.RootScrollOffsetUpdateFrequency;
import org.chromium.chrome.browser.browser_controls.BrowserControlsStateProvider;
import org.chromium.chrome.browser.tab.Tab;
import org.chromium.chrome.browser.tab.TabLaunchType;
import org.chromium.chrome.browser.tab.TabObserver;
import org.chromium.chrome.browser.tab.TabSelectionType;
import org.chromium.chrome.browser.tabmodel.TabModel;
import org.chromium.chrome.browser.tabmodel.TabModelSelector;
import org.chromium.chrome.browser.tabmodel.TabModelSelectorTabModelObserver;
import org.chromium.chrome.browser.tabmodel.TabModelSelectorTabObserver;
import org.chromium.components.url_formatter.SchemeDisplay;
import org.chromium.components.url_formatter.UrlFormatter;
import org.chromium.content_public.browser.GestureListenerManager;
import org.chromium.content_public.browser.GestureStateListener;
import org.chromium.content_public.browser.LoadUrlParams;
import org.chromium.content_public.browser.RenderCoordinates;
import org.chromium.content_public.browser.WebContents;
import org.chromium.ui.insets.InsetObserver;
import org.chromium.url.GURL;

import java.util.HashMap;
import java.util.Map;
import java.util.Objects;

/**
 * Puts Blanc for iPhone's Island over the page and keeps it in step with the browser: the active
 * tab's site, loading state, history and privacy, the tab count for TalkBack, the iPhone's tuck rules on the person's
 * scrolling, its position setting, and the window's insets (system bars, cutout and keyboard,
 * which the Island rides above, as on the iPhone). Actions that need the activity go to
 * {@link Callbacks}. Spike: docs/android/a1-island-spike.md.
 */
@NullMarked
public final class IslandCoordinator {
    /** What the Island's buttons do; the activity implements them. */
    public interface Callbacks {
        void onMenu(View anchor);

        void onAddress();

        void onTabs();

        void onNewTab();

        void onClosePrivateTab(Tab tab);

        /** The view the page draws in, which follows the finger during the Island's swipe. */
        @Nullable View pageView();

        /** The open Reader Mode page over this tab's own, or null. */
        default @Nullable WebContents readerPage(@Nullable Tab tab) {
            return null;
        }

        /** What that page is drawn on, for the status bar above it, or {@link TopColor#NONE}. */
        default int readerColor(@Nullable Tab tab) {
            return TopColor.NONE;
        }

        /** Leaves Reader Mode; the tab's page is where it was. */
        default void exitReader(Tab tab) {}

        /** The shown tab's {@link #topColor} changed: the status bar redraws. */
        default void onTopColorChanged() {}
    }

    /** Device-local settings, as the iPhone stores them (SettingsStore.swift). */
    public static final String POSITION_KEY = SettingsStore.POSITION_KEY;

    public static final String TUCK_KEY = "blanc.island_tucks_on_scroll";

    private static final long TUCK_MS = 300;
    private static final int PANE_MIN_DP = 280;
    private static final int PANE_SLIDE_DP = 48;
    private static final long PANE_END_MS = 120;

    /** The page settling after a swipe (the iPhone's spring, response 0.35, damping 0.85). */
    private static final long SETTLE_MS = 350;

    private final Activity mActivity;
    private final SplitCoordinator mSplit;
    private final Runnable mFollowPane = this::followPane;
    private @Nullable Rect mPane;
    private int mPaneWindow;
    private @Nullable Animator mPaneSlide;
    private final PagePinch mPinch = new PagePinch();
    private final NullableObservableSupplier<Tab> mActiveTab;
    private final TabModelSelector mSelector;
    private final @Nullable InsetObserver mInsets;
    private final TopStrip mStrip;
    private final Callbacks mCallbacks;
    private final IslandView mView;
    private final IslandTuck mTuck = new IslandTuck();
    private final TopColorSampler mTopColor;
    private final float mDensity;
    private final Callback<@Nullable Tab> mTabChanged = this::setTab;
    // Settings can move the Island while it is showing, so it follows the stored position at once.
    private final SharedPreferences.OnSharedPreferenceChangeListener mPositionChanged =
            (prefs, key) -> onPositionChanged(key);
    private final TabModelSelectorTabModelObserver mCountObserver;

    /**
     * Each tab's site icon as Chromium last reported it, with the site it was for, so the page menu
     * shows it (#1682). In memory only, never for a site the tab has since left.
     */
    private final Map<Integer, SiteIcon> mIcons = new HashMap<>();

    private final TabModelSelectorTabObserver mIconObserver;

    private static final class SiteIcon {
        final String host;
        final Bitmap icon;

        SiteIcon(String host, Bitmap icon) {
            this.host = host;
            this.icon = icon;
        }
    }
    private final InsetObserver.WindowInsetObserver mInsetObserver =
            new InsetObserver.WindowInsetObserver() {
                @Override
                public void onInsetChanged() {
                    applyInsets();
                }
            };

    private @Nullable Tab mTab;
    private @Nullable WebContents mWebContents;
    private boolean mScrollingByPerson;
    private float mLastOffset;
    private boolean mSheetOpen;
    private boolean mShownTucked;

    private final TabObserver mTabObserver =
            new TabObserver() {
                @Override
                public void onUrlUpdated(Tab tab) {
                    refresh();
                }

                @Override
                public void onShown(Tab tab, int type) {
                    mSplit.restore();
                }

                @Override
                public void onPageLoadStarted(Tab tab, GURL url) {
                    mTopColor.pageChanged();
                    // Each new page brings the Island back, as on the iPhone.
                    mTuck.show();
                    refresh();
                }

                @Override
                public void onLoadStarted(Tab tab, boolean toDifferentDocument) {
                    refresh();
                }

                @Override
                public void onLoadStopped(Tab tab, boolean toDifferentDocument) {
                    refresh();
                }

                // The line along the Island's edge (#1445); only the line redraws.
                @Override
                public void onLoadProgressChanged(Tab tab, float progress) {
                    mView.setLoadProgress(tab.isLoading(), progress);
                }

                // The status bar takes the color drawn at the page's top: read it once there is
                // something drawn, and again when the page settles or changes its colors.
                @Override
                public void didFirstVisuallyNonEmptyPaint(Tab tab) {
                    mTopColor.schedule(50);
                }

                @Override
                public void onPageLoadFinished(Tab tab, GURL url) {
                    mTopColor.schedule(300);
                }

                @Override
                public void onBackgroundColorChanged(Tab tab, int color) {
                    mTopColor.schedule(50);
                }

                @Override
                public void onDidChangeThemeColor(Tab tab, int color) {
                    mTopColor.schedule(50);
                }

                // Back and Forward follow the page's history, including pages that change it with
                // pushState.
                @Override
                public void onNavigationEntriesDeleted(Tab tab) {
                    refresh();
                }

                @Override
                public void onDidFinishNavigationInPrimaryMainFrame(
                        Tab tab, org.chromium.content_public.browser.NavigationHandle navigation) {
                    refresh();
                }

                @Override
                public void onContentChanged(Tab tab) {
                    attachGestures(page(tab));
                    pointTopColor(tab);
                    mTopColor.schedule(100);
                    refresh();
                }
            };

    private final GestureStateListener mGestures =
            new GestureStateListener() {
                @Override
                public void onScrollStarted(int offset, int extent, boolean isDirectionUp) {
                    mScrollingByPerson = true;
                }

                @Override
                public void onFlingStartGesture(int offset, int extent, boolean isDirectionUp) {
                    mScrollingByPerson = true;
                }

                @Override
                public void onFlingEndGesture(int offset, int extent) {
                    mScrollingByPerson = false;
                    topMoved(0);
                }

                @Override
                public void onScrollEnded(int offset, int extent) {
                    mScrollingByPerson = false;
                    topMoved(0);
                }

                @Override
                public void onScrollOffsetOrExtentChanged(int offset, int extent) {
                    scrolled(offset, extent);
                    // What's at the top changes as the page moves; read it once it rests.
                    topMoved(150);
                }
            };

    public IslandCoordinator(
            Activity activity,
            NullableObservableSupplier<Tab> activeTab,
            TabModelSelector selector,
            @Nullable InsetObserver insets,
            BrowserControlsStateProvider controls,
            Callbacks callbacks) {
        mActivity = activity;
        mSplit = new SplitCoordinator(activity, selector, callbacks, this::paneMoved);
        PagePinchBridge.setListener(this::onPagePinch);
        mActiveTab = activeTab;
        mSelector = selector;
        mInsets = insets;
        mCallbacks = callbacks;
        mTopColor = new TopColorSampler(callbacks::onTopColorChanged);
        mDensity = activity.getResources().getDisplayMetrics().density;
        mView = new IslandView(activity);
        mView.menuButton().setOnClickListener(mCallbacks::onMenu);
        // The page menu's New tab (while Stop holds its place) and Close Private Tab (#1682).
        mView.menuButton()
                .setTag(
                        R.id.blanc_island_menu_actions,
                        new IslandMenuPopup.IslandActions() {
                            @Override
                            public void newTab() {
                                mCallbacks.onNewTab();
                            }

                            @Override
                            public void closePrivateTab() {
                                Tab tab = mTab;
                                if (tab != null && tab.isIncognito()) mCallbacks.onClosePrivateTab(tab);
                            }
                        });
        mView.domainView().setOnClickListener(v -> mCallbacks.onAddress());
        mView.setSwipeListener(
                new IslandView.SwipeListener() {
                    @Override
                    public void onSwipe(float displayedPx) {
                        View page = mCallbacks.pageView();
                        if (page != null) page.setTranslationX(displayedPx);
                    }

                    @Override
                    public void onSwipeEnd(IslandSwipe.Outcome outcome) {
                        swiped(outcome);
                    }

                    @Override
                    public void onSwipeIntoPage() {
                        mCallbacks.onTabs();
                    }
                });
        mView.newTabButton().setOnClickListener(v -> mCallbacks.onNewTab());
        // #1682: Stop in New tab's place while a page loads; Reload is in the page menu.
        mView.stopButton()
                .setOnClickListener(
                        v -> {
                            Tab tab = mTab;
                            if (tab != null) tab.stopLoading();
                        });
        mView.backButton()
                .setOnClickListener(
                        v -> {
                            Tab tab = mTab;
                            if (tab == null) return;
                            if (mCallbacks.readerPage(tab) != null) {
                                mCallbacks.exitReader(tab);
                            } else if (tab.canGoBack()) {
                                tab.goBack();
                            }
                        });
        mView.forwardButton()
                .setOnClickListener(
                        v -> {
                            Tab tab = mTab;
                            if (tab != null && tab.canGoForward()) tab.goForward();
                        });
        ViewGroup content = activity.findViewById(android.R.id.content);
        content.addView(
                mView,
                new FrameLayout.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT,
                        ViewGroup.LayoutParams.WRAP_CONTENT,
                        gravity()));
        mCountObserver =
                new TabModelSelectorTabModelObserver(selector) {
                    @Override
                    public void didAddTab(
                            Tab tab, int type, int creationState, boolean markedForSelection) {
                        refresh();
                    }

                    @Override
                    public void tabRemoved(Tab tab) {
                        refresh();
                    }
                };
        mIconObserver =
                new TabModelSelectorTabObserver(selector) {
                    @Override
                    public void onFaviconUpdated(Tab tab, @Nullable Bitmap icon, @Nullable GURL iconUrl) {
                        String host = tab.getUrl().getHost();
                        if (icon == null || host.isEmpty()) {
                            mIcons.remove(tab.getId());
                        } else {
                            mIcons.put(tab.getId(), new SiteIcon(host, icon));
                        }
                        if (tab == mTab) refresh();
                    }

                    @Override
                    public void onDestroyed(Tab tab) {
                        mIcons.remove(tab.getId());
                    }
                };
        if (mInsets != null) mInsets.addObserver(mInsetObserver);
        ContextUtils.getAppSharedPreferences().registerOnSharedPreferenceChangeListener(mPositionChanged);
        applyTextWrap();
        mStrip = new TopStrip(controls, this::stripMoved);
        mActiveTab.addSyncObserverAndCall(mTabChanged);
        applyInsets();
    }

    /** The address sheet or palette is open: the Island stays shown. */
    public void setSheetOpen(boolean open) {
        mSheetOpen = open;
        updateTuck();
    }

    /** Share the Island's positioning, private palette, keyboard and system bar insets. */
    public void showNotice(String message, IslandNotice.Kind kind) {
        mView.showNotice(message, kind);
        forceShow();
    }

    /** Shows the Island now (a new tab, the Start Page, a sheet closing). */
    public void forceShow() {
        mTuck.show();
        updateTuck();
    }

    public View view() {
        return mView;
    }

    /** The height of the "No internet connection" strip above the page, in pixels; 0 without it. */
    public int stripHeight() {
        return mStrip.height();
    }

    private void stripMoved() {
        if (position() == IslandPosition.TOP) applyInsets();
    }

    /** Reader Mode opened over the shown tab's page or closed: the Island follows what's on show. */
    public void pageChanged() {
        mSplit.changed(mTab);
        Tab tab = mTab;
        if (mWebContents != page(tab)) {
            mTopColor.pageChanged();
            mTuck.show();
        }
        attachGestures(page(tab));
        pointTopColor(tab);
        mTopColor.schedule(150);
        mCallbacks.onTopColorChanged();
        refresh();
    }

    /** What the person sees in this tab: the reading page while Reader Mode is open. */
    private @Nullable WebContents page(@Nullable Tab tab) {
        if (tab == null) return null;
        WebContents reader = mCallbacks.readerPage(tab);
        return reader == null ? tab.getWebContents() : reader;
    }

    /**
     * The color drawn at the top of this tab's page, for the status bar behind it, or {@link
     * TopColor#NONE} for Chrome's own (private tabs, or a page not read yet).
     */
    public int topColor(@Nullable Tab tab) {
        if (tab == null) return TopColor.NONE;
        // Reader Mode's color is known; the tab's own page keeps the one read from it.
        int reader = tab.isIncognito() ? TopColor.NONE : mCallbacks.readerColor(tab);
        return reader == TopColor.NONE ? mTopColor.colorFor(tab.getId()) : reader;
    }

    public TabGrid.Splits splits() {
        return mSplit;
    }

    public void destroy() {
        mSplit.destroy();
        mView.removeCallbacks(mFollowPane);
        PagePinchBridge.setListener(null);
        ContextUtils.getAppSharedPreferences().unregisterOnSharedPreferenceChangeListener(mPositionChanged);
        setTab(null);
        mTopColor.destroy();
        mActiveTab.removeObserver(mTabChanged);
        mCountObserver.destroy();
        mIconObserver.destroy();
        mIcons.clear();
        mStrip.destroy();
        if (mInsets != null) mInsets.removeObserver(mInsetObserver);
        ViewGroup parent = (ViewGroup) mView.getParent();
        if (parent != null) parent.removeView(mView);
    }

    private void setTab(@Nullable Tab tab) {
        mSplit.changed(tab);
        if (mTab == tab) return;
        if (mTab != null) mTab.removeObserver(mTabObserver);
        mTab = tab;
        if (tab != null) tab.addObserver(mTabObserver);
        attachGestures(page(tab));
        pointTopColor(tab);
        mTopColor.schedule(150);
        mTuck.show();
        refresh();
    }

    /** The shown page scrolled, which changes what's at its top. */
    private void topMoved(long delayMs) {
        WebContents contents = mWebContents;
        if (contents == null) return;
        RenderCoordinates page = RenderCoordinates.fromWebContents(contents);
        mTopColor.scrolled(delayMs, page.getScrollYPixInt(), page.getMaxVerticalScrollPixInt());
    }

    /** Points the status bar's sampler at the shown tab's own page; Reader Mode's isn't read. */
    private void pointTopColor(@Nullable Tab tab) {
        WebContents contents =
                tab == null || tab.isNativePage() || mCallbacks.readerPage(tab) != null
                        ? null
                        : tab.getWebContents();
        mTopColor.setPage(
                tab == null ? -1 : tab.getId(),
                contents == null ? null : row -> TopColorBridge.read(contents, row),
                tab != null && tab.isIncognito());
    }

    /**
     * The iPhone's pinch into the tab grid: a pinch in on the page on show, fully zoomed out, opens
     * the grid once the fingers have closed far or fast enough (PagePinch).
     */
    private void onPagePinch(WebContents contents, int phase, float scale) {
        if (contents != mWebContents) return;
        long now = SystemClock.uptimeMillis();
        if (phase == PagePinchBridge.BEGAN) {
            RenderCoordinates page = RenderCoordinates.fromWebContents(contents);
            mPinch.begin(
                    PagePinch.zoomedOut(page.getPageScaleFactor(), page.getMinPageScaleFactor()), now);
        } else if (phase == PagePinchBridge.CHANGED) {
            mPinch.update(scale, now);
        } else if (mPinch.end(now)) {
            mCallbacks.onTabs();
        }
    }

    private void attachGestures(@Nullable WebContents webContents) {
        if (mWebContents == webContents) return;
        GestureListenerManager old =
                mWebContents == null ? null : GestureListenerManager.fromWebContents(mWebContents);
        if (old != null) old.removeListener(mGestures);
        mWebContents = webContents;
        mScrollingByPerson = false;
        mLastOffset = 0;
        GestureListenerManager manager =
                webContents == null ? null : GestureListenerManager.fromWebContents(webContents);
        // Every offset, not just at scroll ends (the spike found the default stops updating).
        if (manager != null) {
            manager.addListener(mGestures, RootScrollOffsetUpdateFrequency.ALL_UPDATES);
        }
        if (webContents != null) PagePinchBridge.watch(webContents);
    }

    /** Switches to the neighbor (left goes to the next), sliding the page in from that side. */
    private void swiped(IslandSwipe.Outcome outcome) {
        View page = mCallbacks.pageView();
        TabModel model = mSelector.getCurrentModel();
        int index = model.index();
        int target =
                outcome == IslandSwipe.Outcome.NEXT
                        ? index + 1
                        : outcome == IslandSwipe.Outcome.PREVIOUS ? index - 1 : index;
        if (target != index && target >= 0 && target < model.getCount()) {
            model.setIndex(target, TabSelectionType.FROM_USER);
            if (page != null) {
                float width = page.getWidth();
                // Reader Mode has its own view: the page left goes back to its place, off the screen.
                page.setTranslationX(0);
                page = mCallbacks.pageView();
                if (page != null) {
                    page.setTranslationX(outcome == IslandSwipe.Outcome.NEXT ? width * 0.3f : -width * 0.3f);
                }
            }
        }
        if (page != null) {
            page.animate()
                    .translationX(0)
                    .setInterpolator(new DecelerateInterpolator())
                    .setDuration(SETTLE_MS)
                    .start();
        }
    }

    private void scrolled(int offsetPx, int extentPx) {
        WebContents webContents = mWebContents;
        if (webContents == null) return;
        float offset = offsetPx / mDensity;
        float content =
                RenderCoordinates.fromWebContents(webContents).getContentHeightPixInt() / mDensity;
        mTuck.scrolled(
                mLastOffset,
                new IslandTuck.Position(offset, content, extentPx / mDensity, 0, 0),
                mScrollingByPerson);
        mLastOffset = offset;
        updateTuck();
    }

    private void refresh() {
        Tab tab = mTab;
        IslandView.State state = new IslandView.State();
        state.title = title(tab);
        state.loading = tab != null && tab.isLoading();
        mView.setLoadProgress(state.loading, tab == null ? 0 : tab.getProgress());
        state.privateTab = tab != null && tab.isIncognito();
        state.startPage = onStartPage();
        state.blancPage = onBlancPage(tab);
        state.favicon = icon(tab);
        state.canGoBack = tab != null && (tab.canGoBack() || mCallbacks.readerPage(tab) != null);
        state.canGoForward = tab != null && tab.canGoForward();
        state.tabCount = mSelector.getTotalTabCount();
        TabModel model = mSelector.getCurrentModel();
        state.hasPrevious = model.index() > 0;
        state.hasNext = model.index() < model.getCount() - 1;
        mView.setAtTop(position() == IslandPosition.TOP);
        mView.bind(state);
        updateTuck();
    }

    private String title(@Nullable Tab tab) {
        GURL url = tab == null ? null : tab.getUrl();
        IslandTitle.Strings strings = key -> mActivity.getString(stringFor(key));
        if (url == null || !url.isValid()) return IslandTitle.forUrl(null, null, null, strings);
        String scheme = url.getScheme();
        String host = url.getHost();
        if ("http".equals(scheme) || "https".equals(scheme)) {
            // The display host: IDN as readable Unicode, as Chromium's address bar shows it.
            host = UrlFormatter.formatUrlForSecurityDisplay(url, SchemeDisplay.OMIT_HTTP_AND_HTTPS);
        }
        return IslandTitle.forUrl(scheme, host, url.getPath(), strings);
    }

    private static int stringFor(String key) {
        switch (key) {
            case "pagesNav.bookmarks":
                return R.string.blanc_pages_nav_bookmarks;
            case "pagesNav.history":
                return R.string.blanc_pages_nav_history;
            default:
                return R.string.blanc_ios_tabs_start_page;
        }
    }

    /**
     * The Start Page's Customize (StartPageCustomize, from Settings or the Island menu): on this tab
     * when it shows a Start Page, else on a new one.
     */
    private void openCustomize() {
        Tab tab = mTab;
        String here = tab == null ? null : StartPageCustomize.onTab(tab.getUrl().getSpec());
        if (tab != null && here != null) {
            tab.loadUrl(new LoadUrlParams(here));
            return;
        }
        mSelector.openNewTab(new LoadUrlParams(StartPageCustomize.START_PAGE + StartPageCustomize.FRAGMENT),
                TabLaunchType.FROM_CHROME_UI, null, false);
    }

    /** One of Blanc's own pages, which the page menu marks with the Blanc 2 mark. */
    private static boolean onBlancPage(@Nullable Tab tab) {
        if (tab == null) return true;
        GURL url = tab.getUrl();
        String scheme = url.getScheme();
        return "chrome-native".equals(scheme)
                || "blanc".equals(scheme)
                || ("chrome".equals(scheme) && "blanc".equals(url.getHost()));
    }

    /** The tab's site icon, while it's still on the site the icon came from. */
    private @Nullable Bitmap icon(@Nullable Tab tab) {
        if (tab == null) return null;
        SiteIcon icon = mIcons.get(tab.getId());
        return icon != null && icon.host.equals(tab.getUrl().getHost()) ? icon.icon : null;
    }

    private boolean onStartPage() {
        Tab tab = mTab;
        if (tab == null) return true;
        GURL url = tab.getUrl();
        return ("chrome".equals(url.getScheme()) && "blanc".equals(url.getHost())
                        && "/newtab.html".equals(url.getPath()))
                || "chrome-native".equals(url.getScheme());
    }

    private void updateTuck() {
        AccessibilityManager a11y = mActivity.getSystemService(AccessibilityManager.class);
        boolean talkBack = a11y != null && a11y.isTouchExplorationEnabled();
        SharedPreferences prefs = ContextUtils.getAppSharedPreferences();
        if (mView.hasNotice() || !IslandVisibility.mayTuck(
                onStartPage(), talkBack, mSheetOpen, prefs.getBoolean(TUCK_KEY, true))) {
            mTuck.show();
        }
        boolean tucked = mTuck.isTucked();
        if (tucked == mShownTucked) return;
        mShownTucked = tucked;
        boolean reduceMotion =
                Settings.Global.getFloat(
                                mActivity.getContentResolver(),
                                Settings.Global.ANIMATOR_DURATION_SCALE,
                                1f)
                        == 0f;
        boolean top = position() == IslandPosition.TOP;
        float height = mView.getHeight() / mDensity;
        float away = (top ? -(height + 80) : height + 40) * mDensity;
        mView.animate().cancel();
        if (reduceMotion) {
            // Only fades, and takes no touches while tucked, as on the iPhone.
            mView.animate().alpha(tucked ? 0f : 1f).setDuration(TUCK_MS).start();
            mView.setTranslationY(0);
        } else {
            mView.setAlpha(1f);
            mView.animate()
                    .translationY(tucked ? away : 0f)
                    .setInterpolator(new DecelerateInterpolator())
                    .setDuration(TUCK_MS)
                    .start();
        }
        mView.setDescendantFocusability(
                tucked ? ViewGroup.FOCUS_BLOCK_DESCENDANTS : ViewGroup.FOCUS_AFTER_DESCENDANTS);
        mView.setTucked(tucked);
        setButtonsEnabled(!tucked);
    }

    private void setButtonsEnabled(boolean enabled) {
        View[] buttons = {
            mView.menuButton(), mView.domainView(),
            mView.stopButton(), mView.backButton(), mView.forwardButton(), mView.newTabButton()
        };
        for (View button : buttons) button.setEnabled(enabled);
    }

    private static void applyTextWrap() {
        TextWrapBridge.setEnabled(new SettingsStore(ContextUtils.getAppSharedPreferences()).textWrap());
    }

    private void onPositionChanged(@Nullable String key) {
        if (SettingsStore.TEXT_WRAP_KEY.equals(key)) {
            applyTextWrap();
            return;
        }
        if (SettingsStore.VISUAL_THEME_KEY.equals(key)) {
            mSplit.appearanceChanged();
            refresh();
            IslandPositionBridge.onVisualThemeChanged();
            return;
        }
        if (StartPageCustomize.KEY.equals(key)) {
            openCustomize();
            return;
        }
        if (!POSITION_KEY.equals(key)) return;
        mSplit.appearanceChanged();
        mView.animate().cancel();
        mView.setTranslationY(0);
        mView.setAlpha(1f);
        mShownTucked = false;
        applyInsets();
        refresh();
        reloadStartPages();
    }

    /**
     * Open Start Pages, Favorites and History reload, so they make room for the Island where it now
     * sits (android-start.js and android-library.js ask again), as on the iPhone. A tab not loaded yet
     * asks when it loads.
     */
    private void reloadStartPages() {
        for (TabModel model : mSelector.getModels()) {
            for (int i = 0; i < model.getCount(); i++) {
                Tab tab = model.getTabAt(i);
                if (tab == null || tab.getWebContents() == null) continue;
                String spec = tab.getUrl().getSpec();
                if (StartPageCustomize.onTab(spec) != null || spec.startsWith(FAVORITES_PAGE)
                        || spec.startsWith(HISTORY_PAGE)) {
                    tab.reload();
                }
            }
        }
    }

    private static final String HISTORY_PAGE = "chrome://blanc/history.html";
    private static final String FAVORITES_PAGE = "chrome://blanc/bookmarks.html";

    static IslandPosition position() {
        return IslandPosition.fromSetting(
                ContextUtils.getAppSharedPreferences().getString(POSITION_KEY, null));
    }

    // Top or bottom only: the view spans the window and centers its pill itself. Centering the
    // full-width view as well shifted it by a side navigation bar's width (three-button nav in
    // landscape, found by island-insets.mjs).
    private static int gravity() {
        return position() == IslandPosition.TOP ? Gravity.TOP : Gravity.BOTTOM;
    }

    // The main page moved, or the split ended. Trading sides ends one split and starts the next, so an end
    // waits a moment rather than sending the Island through the middle.
    private void paneMoved() {
        mView.removeCallbacks(mFollowPane);
        mView.postDelayed(mFollowPane, mSplit.showing() ? 0 : PANE_END_MS);
    }

    /** Side by side, the Island belongs to the main page, so it sits over that one and not the seam. */
    private void followPane() {
        Rect pane = mSplit.mainPane();
        // The margins depend on the window's width too: the left page can stay put while the window narrows.
        int window = mView.getParent() instanceof View content ? content.getWidth() : 0;
        if (Objects.equals(pane, mPane) && (pane == null || window == mPaneWindow)) return;
        boolean sameWindow = window == mPaneWindow || mPaneWindow == 0;
        mPaneWindow = window;
        FrameLayout.LayoutParams lp = (FrameLayout.LayoutParams) mView.getLayoutParams();
        int before = lp.leftMargin - lp.rightMargin;
        mPane = pane;
        applyInsets();
        float moved = (before - (lp.leftMargin - lp.rightMargin)) / 2f;
        // A turned or resized window redraws everything, and dragging the divider moves the Island a little at a
        // time: neither needs a slide.
        if (!sameWindow || Math.abs(moved) < PANE_SLIDE_DP * mDensity) return;
        if (mPaneSlide != null) mPaneSlide.cancel();
        mPaneSlide = ObjectAnimator.ofFloat(mView, View.TRANSLATION_X, mView.getTranslationX() + moved, 0f);
        mPaneSlide.setInterpolator(new DecelerateInterpolator());
        mPaneSlide.setDuration(TUCK_MS);
        mPaneSlide.start();
    }

    private void applyInsets() {
        WindowInsetsCompat raw = mInsets == null ? null : mInsets.getLastRawWindowInsets();
        Insets bars =
                raw == null
                        ? Insets.NONE
                        : raw.getInsets(
                                WindowInsetsCompat.Type.systemBars()
                                        | WindowInsetsCompat.Type.displayCutout()
                                        | WindowInsetsCompat.Type.ime());
        FrameLayout.LayoutParams lp = (FrameLayout.LayoutParams) mView.getLayoutParams();
        lp.gravity = gravity();
        int[] sides = {bars.left, bars.right};
        if (mPane != null && mView.getParent() instanceof View content) {
            int[] at = new int[2];
            content.getLocationInWindow(at);
            sides = SplitLayout.islandMargins(mPane.left - at[0], mPane.right - at[0], content.getWidth(),
                    bars.left, bars.right, Math.round(PANE_MIN_DP * mDensity));
        }
        lp.leftMargin = sides[0];
        lp.rightMargin = sides[1];
        boolean top = position() == IslandPosition.TOP;
        lp.topMargin = top ? bars.top + mStrip.height() : 0;
        lp.bottomMargin = top ? 0 : bars.bottom;
        mView.setLayoutParams(lp);
    }
}
