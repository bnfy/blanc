// Copyright 2026 Bananify Creative. MIT; see LICENSE.

package org.chromium.blanc.reader;

import android.app.Activity;
import android.content.SharedPreferences;
import android.content.res.Configuration;
import android.os.Handler;
import android.os.Looper;
import android.view.View;
import android.view.ViewGroup;

import androidx.activity.ComponentActivity;
import androidx.activity.OnBackPressedCallback;
import androidx.core.view.WindowInsetsCompat;

import org.chromium.base.Callback;
import org.chromium.base.ContextUtils;
import org.chromium.base.supplier.NullableObservableSupplier;
import org.chromium.base.version_info.VersionInfo;
import org.chromium.blanc.island.IslandPosition;
import org.chromium.blanc.island.TopStrip;
import org.chromium.blanc.settings.SettingsStore;
import org.chromium.build.annotations.NullMarked;
import org.chromium.build.annotations.Nullable;
import org.chromium.chrome.browser.browser_controls.BrowserControlsStateProvider;
import org.chromium.chrome.browser.tab.Tab;
import org.chromium.chrome.browser.tab.TabObscuringHandler;
import org.chromium.chrome.browser.tabmodel.TabModelSelector;
import org.chromium.chrome.browser.tabmodel.TabModelSelectorTabObserver;
import org.chromium.components.embedder_support.contextmenu.ContextMenuPopulatorFactory;
import org.chromium.components.embedder_support.view.ContentView;
import org.chromium.components.thinwebview.ThinWebView;
import org.chromium.components.thinwebview.ThinWebViewAttachParams;
import org.chromium.components.thinwebview.ThinWebViewConstraints;
import org.chromium.components.thinwebview.ThinWebViewFactory;
import org.chromium.content_public.browser.NavigationHandle;
import org.chromium.content_public.browser.Visibility;
import org.chromium.content_public.browser.WebContents;
import org.chromium.ui.base.IntentRequestTracker;
import org.chromium.ui.base.ViewAndroidDelegate;
import org.chromium.ui.base.WindowAndroid;
import org.chromium.ui.insets.InsetObserver;
import org.chromium.url.GURL;

import java.util.HashMap;
import java.util.Map;

/**
 * Reader Mode in a browser window: which tabs show an article, and the reading page right over the
 * tab's own page, under Chromium's sheets and messages and the Island. The page underneath stays as it was, so leaving the reader is
 * instant; anything that takes the tab to another page closes it.
 */
@NullMarked
public final class ReaderCoordinator {
    /** What the reader needs from the window. */
    public interface Callbacks {
        /** This page has no article to read. */
        void notAnArticle();

        void load(Tab tab, String url);

        void openTab(Tab tab, String url, boolean background);

        /** The menu a long press on one of the tab's links opens. */
        ContextMenuPopulatorFactory linkMenu(Tab tab);

        /** The shown tab's reader opened, closed or came on offer. */
        void changed();
    }

    /** The find bar, while it searches the article. */
    public interface FindListener {
        void onResult(int active, int total);

        void onClosed();
    }

    /** The Island and its margin, as android-start.css and favorites.css keep clear of it. */
    private static final int ISLAND_DP = 68;

    /** How long a page that isn't an article yet gets before it's looked at once more. */
    private static final long SECOND_LOOK_MS = 2500;

    // reader.css's --paper, so the page doesn't flash another color before it draws.
    private static final int LIGHT = 0xFFFFFFFF;
    private static final int SEPIA = 0xFFF2EADE;
    private static final int DARK = 0xFF17130F;

    /** One tab's reader. */
    private final class Reader implements ReaderBridge.Delegate {
        final Tab tab;
        final ReaderState state = new ReaderState();
        @Nullable ReaderBridge bridge;
        @Nullable ThinWebView view;

        Reader(Tab tab) {
            this.tab = tab;
        }

        @Override
        public void onExit() {
            exit(tab);
        }

        @Override
        public @Nullable String onAppearance(String json) {
            ReaderAppearance appearance = ReaderAppearance.parse(json);
            if (appearance == null) return null;
            mPreferences.set(appearance, tab.isIncognito());
            // The status bar takes the page's new color at once.
            if (tab == mShown) mCallbacks.changed();
            return appearance.toJson();
        }

        @Override
        public void onOpenLink(String url, String disposition) {
            if (disposition.equals("current-tab")) {
                exit(tab);
                mCallbacks.load(tab, url);
            } else {
                mCallbacks.openTab(tab, url, disposition.equals("background-tab"));
            }
        }

        @Override
        public void onFindResult(int active, int total) {
            if (mFind != null && tab == mShown) mFind.onResult(active, total);
        }

        @Override
        public void onGone() {
            exit(tab);
        }
    }

    private final Activity mActivity;
    private final View mPages;
    private final TabObscuringHandler mObscuring;
    private final NullableObservableSupplier<Tab> mActiveTab;
    private final TabModelSelector mSelector;
    private final @Nullable InsetObserver mInsets;
    private final TopStrip mStrip;
    private final ReaderPreferences mPreferences;
    private final Callbacks mCallbacks;
    private final Handler mHandler = new Handler(Looper.getMainLooper());
    private final Map<Integer, Reader> mReaders = new HashMap<>();
    private final TabModelSelectorTabObserver mTabObserver;
    private final Callback<@Nullable Tab> mTabChanged = this::showing;
    private final InsetObserver.WindowInsetObserver mInsetObserver =
            new InsetObserver.WindowInsetObserver() {
                @Override
                public void onInsetChanged() {
                    placeAll();
                }
            };
    private final SharedPreferences.OnSharedPreferenceChangeListener mPositionChanged =
            (prefs, key) -> {
                if (SettingsStore.POSITION_KEY.equals(key)) placeAll();
            };
    private final OnBackPressedCallback mBack =
            new OnBackPressedCallback(false) {
                @Override
                public void handleOnBackPressed() {
                    if (mShown != null) exit(mShown);
                }
            };
    private @Nullable Tab mShown;
    private @Nullable FindListener mFind;
    private TabObscuringHandler.@Nullable Token mCover;
    private boolean mDestroyed;

    /** `pages` is the view tabs show their pages in: the reading page goes right above it. */
    public ReaderCoordinator(
            ComponentActivity activity,
            View pages,
            TabObscuringHandler obscuring,
            NullableObservableSupplier<Tab> activeTab,
            TabModelSelector selector,
            @Nullable InsetObserver insets,
            BrowserControlsStateProvider controls,
            Callbacks callbacks) {
        mActivity = activity;
        mPages = pages;
        mObscuring = obscuring;
        mActiveTab = activeTab;
        mSelector = selector;
        mInsets = insets;
        mCallbacks = callbacks;
        mPreferences = new ReaderPreferences(ContextUtils.getAppSharedPreferences());
        mTabObserver =
                new TabModelSelectorTabObserver(selector) {
                    // Every way the tab leaves its page starts here: a link, Reload, the desktop
                    // site, a change to blocking.
                    @Override
                    public void onPageLoadStarted(Tab tab, GURL url) {
                        navigated(tab);
                    }

                    @Override
                    public void onDidFinishNavigationInPrimaryMainFrame(
                            Tab tab, NavigationHandle navigation) {
                        if (!navigation.hasCommitted()) return;
                        navigated(tab);
                        if (navigation.isSameDocument()) probe(tab, /* secondLook= */ false);
                    }

                    @Override
                    public void onPageLoadFinished(Tab tab, GURL url) {
                        probe(tab, /* secondLook= */ false);
                    }

                    // The tab went quiet, or its page was replaced.
                    @Override
                    public void onContentChanged(Tab tab) {
                        navigated(tab);
                    }

                    @Override
                    public void onCrash(Tab tab) {
                        navigated(tab);
                    }

                    // Another window may take the tab without destroying it.
                    @Override
                    protected void onTabUnregistered(Tab tab) {
                        removed(tab);
                    }

                    @Override
                    public void onDestroyed(Tab tab) {
                        removed(tab);
                        if (tab.isIncognito() && mSelector.getModel(true).getCount() == 0) {
                            mPreferences.privateTabsClosed();
                        }
                    }
                };
        mStrip = new TopStrip(controls, this::placeAll);
        if (mInsets != null) mInsets.addObserver(mInsetObserver);
        ContextUtils.getAppSharedPreferences()
                .registerOnSharedPreferenceChangeListener(mPositionChanged);
        // After Chromium's own, so Back leaves the reader before anything underneath it.
        activity.getOnBackPressedDispatcher().addCallback(mBack);
        mActiveTab.addSyncObserverAndCall(mTabChanged);
    }

    /** Whether the tab's page looks like an article. */
    public boolean available(@Nullable Tab tab) {
        Reader reader = tab == null ? null : mReaders.get(tab.getId());
        return reader != null && reader.state.available();
    }

    /** Whether the reader is open over the tab's page. */
    public boolean active(@Nullable Tab tab) {
        return contents(tab) != null;
    }

    /** The tab's open reading page. */
    public @Nullable WebContents contents(@Nullable Tab tab) {
        Reader reader = tab == null ? null : mReaders.get(tab.getId());
        return reader == null || reader.bridge == null ? null : reader.bridge.contents();
    }

    /** The paper the tab's open reading page is drawn on, or 0. */
    public int color(@Nullable Tab tab) {
        return tab == null || !active(tab) ? 0 : paper(mPreferences.get(tab.isIncognito()));
    }

    /** The view the tab's reading page draws in. */
    public @Nullable View view(@Nullable Tab tab) {
        Reader reader = tab == null ? null : mReaders.get(tab.getId());
        return reader == null || reader.view == null ? null : reader.view.getView();
    }

    /** Opens the reader over the tab's page, or leaves it. */
    public void toggle(Tab tab) {
        if (active(tab)) {
            exit(tab);
            return;
        }
        WebContents page = tab.getWebContents();
        if (page == null) {
            mCallbacks.notAnArticle();
            return;
        }
        Reader reader = reader(tab);
        int generation = reader.state.begin();
        if (generation < 0) return;
        ReaderBridge.open(
                page,
                mPreferences.get(tab.isIncognito()).toJson(),
                reader,
                bridge -> opened(reader, generation, bridge));
    }

    public void exit(Tab tab) {
        Reader reader = mReaders.get(tab.getId());
        if (reader == null) return;
        reader.state.exit();
        close(reader);
        if (tab == mShown) {
            ContentView page = tab.getContentView();
            if (page != null) page.requestFocus();
            update();
        }
    }

    public void find(Tab tab, String text, boolean forward) {
        Reader reader = mReaders.get(tab.getId());
        if (reader != null && reader.bridge != null) reader.bridge.find(text, forward);
    }

    public void stopFind(Tab tab) {
        Reader reader = mReaders.get(tab.getId());
        if (reader != null && reader.bridge != null) reader.bridge.stopFind();
    }

    /** Hears the shown article's matches, until its reader closes or another listener comes. */
    public void setFindListener(@Nullable FindListener listener) {
        mFind = listener;
    }

    public void destroy() {
        mDestroyed = true;
        mHandler.removeCallbacksAndMessages(null);
        mBack.remove();
        mActiveTab.removeObserver(mTabChanged);
        mTabObserver.destroy();
        mStrip.destroy();
        if (mInsets != null) mInsets.removeObserver(mInsetObserver);
        ContextUtils.getAppSharedPreferences()
                .unregisterOnSharedPreferenceChangeListener(mPositionChanged);
        for (Reader reader : mReaders.values()) close(reader);
        mReaders.clear();
        cover(false);
    }

    private Reader reader(Tab tab) {
        Reader reader = mReaders.get(tab.getId());
        if (reader == null) {
            reader = new Reader(tab);
            mReaders.put(tab.getId(), reader);
        }
        return reader;
    }

    private void removed(Tab tab) {
        Reader reader = mReaders.remove(tab.getId());
        if (reader == null) return;
        close(reader);
        if (tab == mShown) update();
    }

    private void navigated(Tab tab) {
        Reader reader = mReaders.get(tab.getId());
        if (reader == null) return;
        boolean showed = reader.state.available() || reader.bridge != null;
        reader.state.navigated();
        close(reader);
        if (showed && tab == mShown) update();
    }

    private void probe(Tab tab, boolean secondLook) {
        WebContents page = tab.getWebContents();
        if (page == null || tab.isNativePage() || active(tab)) return;
        Reader reader = reader(tab);
        int generation = reader.state.generation();
        ReaderBridge.probe(
                page,
                article -> {
                    if (!current(reader, generation)) return;
                    reader.state.probed(generation, article);
                    if (article) {
                        if (tab == mShown) update();
                    } else if (!secondLook) {
                        mHandler.postDelayed(
                                () -> {
                                    if (current(reader, generation)) probe(tab, true);
                                },
                                SECOND_LOOK_MS);
                    }
                });
    }

    /** Whether the tab is still open, on the page a question was asked about. */
    private boolean current(Reader reader, int generation) {
        return !mDestroyed
                && mReaders.get(reader.tab.getId()) == reader
                && reader.state.generation() == generation;
    }

    private void opened(Reader reader, int generation, @Nullable ReaderBridge bridge) {
        boolean current = current(reader, generation);
        if (current && reader.state.finish(generation, bridge != null) && bridge != null) {
            show(reader, bridge);
        } else if (bridge != null) {
            bridge.destroy();
        } else if (current && reader.tab == mShown) {
            mCallbacks.notAnArticle();
        }
        if (current && reader.tab == mShown) update();
    }

    private void show(Reader reader, ReaderBridge bridge) {
        Tab tab = reader.tab;
        WindowAndroid window = tab.getWindowAndroid();
        IntentRequestTracker tracker = window == null ? null : window.getIntentRequestTracker();
        ViewGroup parent = (ViewGroup) mPages.getParent();
        if (tracker == null || parent == null) {
            bridge.destroy();
            reader.state.exit();
            return;
        }
        WebContents contents = bridge.contents();
        ThinWebViewConstraints constraints = new ThinWebViewConstraints();
        constraints.backgroundColor = paper(mPreferences.get(tab.isIncognito()));
        ThinWebView view =
                ThinWebViewFactory.create(
                        mActivity, constraints, tracker, /* enablePermissionRequests= */ false);
        ContentView content = ContentView.createContentView(mActivity, contents);
        contents.setDelegates(
                VersionInfo.getProductVersion(),
                ViewAndroidDelegate.createBasicDelegate(content),
                content,
                window,
                WebContents.createDefaultInternalsHolder());
        view.attachWebContents(
                contents,
                content,
                new ThinWebViewAttachParams.Builder()
                        .setContextMenuPopulatorFactory(
                                new ReaderLinkMenu(mCallbacks.linkMenu(tab)))
                        .setSupportTheming(true)
                        .setEnableBrowserAutofill(false)
                        .build());
        reader.bridge = bridge;
        reader.view = view;
        parent.addView(
                view.getView(),
                parent.indexOfChild(mPages) + 1,
                new ViewGroup.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        place(reader);
        setShown(reader, tab == mShown);
        bridge.load();
    }

    private int paper(ReaderAppearance appearance) {
        boolean night =
                (mActivity.getResources().getConfiguration().uiMode
                                & Configuration.UI_MODE_NIGHT_MASK)
                        == Configuration.UI_MODE_NIGHT_YES;
        return switch (appearance.theme) {
            case "sepia" -> SEPIA;
            case "dark" -> DARK;
            case "light" -> LIGHT;
            default -> night ? DARK : LIGHT;
        };
    }

    private void showing(@Nullable Tab tab) {
        if (mShown == tab) return;
        mShown = tab;
        for (Reader reader : mReaders.values()) setShown(reader, reader.tab == tab);
        update();
    }

    /** Puts one tab's reading page on or off the screen. */
    private void setShown(Reader reader, boolean shown) {
        if (reader.view == null || reader.bridge == null) return;
        reader.view.getView().setVisibility(shown ? View.VISIBLE : View.GONE);
        reader.bridge
                .contents()
                .updateWebContentsVisibility(shown ? Visibility.VISIBLE : Visibility.HIDDEN);
        if (shown) reader.view.getView().requestFocus();
    }

    /** While reading, TalkBack reads the article and not the page underneath. */
    private void cover(boolean reading) {
        if (reading && mCover == null) {
            mCover = mObscuring.obscure(TabObscuringHandler.Target.TAB_CONTENT);
        } else if (!reading && mCover != null) {
            mObscuring.unobscure(mCover);
            mCover = null;
        }
    }

    private void close(Reader reader) {
        ThinWebView view = reader.view;
        reader.view = null;
        if (view != null) {
            ViewGroup parent = (ViewGroup) view.getView().getParent();
            if (parent != null) parent.removeView(view.getView());
            view.destroy();
        }
        ReaderBridge bridge = reader.bridge;
        reader.bridge = null;
        if (bridge != null) bridge.destroy();
    }

    /** The shown tab's reader may have come or gone. */
    private void update() {
        boolean reading = active(mShown);
        mBack.setEnabled(reading);
        cover(reading);
        FindListener find = mFind;
        if (!reading && find != null) {
            mFind = null;
            find.onClosed();
        }
        mCallbacks.changed();
    }

    private void placeAll() {
        for (Reader reader : mReaders.values()) place(reader);
    }

    /**
     * Keeps the reading page's last line and toolbar clear of the Island. The view fills the same
     * space as the pages, which is below the status bar, beside any other bar and above the keyboard.
     */
    private void place(Reader reader) {
        if (reader.bridge == null) return;
        WindowInsetsCompat raw = mInsets == null ? null : mInsets.getLastRawWindowInsets();
        int bar =
                raw == null
                        ? 0
                        : raw.getInsets(
                                        WindowInsetsCompat.Type.systemBars()
                                                | WindowInsetsCompat.Type.displayCutout())
                                .bottom;
        boolean top =
                IslandPosition.fromSetting(
                                ContextUtils.getAppSharedPreferences()
                                        .getString(SettingsStore.POSITION_KEY, null))
                        == IslandPosition.TOP;
        float density = mActivity.getResources().getDisplayMetrics().density;
        // The strip lies over this view and moves an Island at the top down.
        reader.bridge.setIsland(
                top, ISLAND_DP + Math.round((top ? mStrip.height() : bar) / density));
    }
}
