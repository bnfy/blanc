// Copyright 2026 Bananify Creative. MIT; see LICENSE.

package org.chromium.blanc.island;

import android.app.Activity;
import android.content.res.Configuration;
import android.graphics.Rect;
import android.view.View;
import android.view.ViewGroup;

import org.chromium.blanc.grid.TabGrid;
import org.chromium.build.annotations.NullMarked;
import org.chromium.build.annotations.Nullable;
import org.chromium.chrome.browser.tab.Tab;
import org.chromium.chrome.browser.tab.TabObserver;
import org.chromium.chrome.browser.tab.TabSelectionType;
import org.chromium.chrome.browser.tabmodel.TabModelSelector;
import org.chromium.chrome.browser.tabmodel.TabModelUtils;
import org.chromium.components.embedder_support.view.ContentViewRenderView;
import org.chromium.content_public.browser.Visibility;
import org.chromium.content_public.browser.WebContents;
import org.chromium.ui.base.ActivityWindowAndroid;
import org.chromium.ui.base.IntentRequestTracker;
import org.chromium.ui.base.WindowAndroid;

import java.util.HashMap;
import java.util.Iterator;
import java.util.Map;

/**
 * One split per window. Chromium keeps ownership of both tabs. The selected tab always runs in
 * the ordinary compositor, with the usual input, permission prompts, history and Island. Its
 * partner lends its live WebContents to a second compositor until tapped or removed.
 */
@NullMarked
final class SplitCoordinator implements TabGrid.Splits {
    // Dark mode and folding make Chromium rebuild the window and hand its tabs to the new one. The split
    // waits here meanwhile, under its main tab's id.
    private static final Map<Integer, Kept> sKept = new HashMap<>();
    private static final int RETRY_MS = 100;
    private static final int RETRIES = 30;

    private record Kept(int active, int other, boolean first, float ratio) {}

    private final Activity mActivity;
    private final TabModelSelector mSelector;
    private final IslandCoordinator.Callbacks mCallbacks;
    private final Runnable mPaneMoved;
    private final Runnable mRestore = this::tryRestore;
    private @Nullable Pair mPair;
    private @Nullable Kept mKept;
    private int mTries;
    private int mGeneration;

    /** @param paneMoved runs when {@link #mainPane} may have changed, possibly inside a layout pass. */
    SplitCoordinator(Activity activity, TabModelSelector selector,
            IslandCoordinator.Callbacks callbacks, Runnable paneMoved) {
        mActivity = activity;
        mSelector = selector;
        mCallbacks = callbacks;
        mPaneMoved = paneMoved;
        // Posted, so BlancTabKeeper has selected the tab it saved by then.
        TabModelUtils.runOnTabStateInitialized(selector,
                ready -> activity.getWindow().getDecorView().post(this::settled));
    }

    /** Where the main page is in the window while the pages are side by side, or null. */
    @Nullable Rect mainPane() {
        Pair pair = mPair;
        return pair == null ? null : pair.layout.besidePane();
    }

    boolean showing() {
        return mPair != null;
    }

    @Override
    public boolean contains(String id) {
        Pair pair = mPair;
        return pair != null && (id.equals(String.valueOf(pair.active.getId()))
                || id.equals(String.valueOf(pair.other.getId())));
    }

    @Override
    public void focus(String id) {
        Pair pair = mPair;
        if (pair != null && id.equals(String.valueOf(pair.other.getId()))) pair.focusOther();
    }

    @Override
    public void start(String left, String right) {
        Tab first;
        Tab second;
        try {
            first = mSelector.getTabById(Integer.parseInt(left));
            second = mSelector.getTabById(Integer.parseInt(right));
        } catch (NumberFormatException stale) {
            return;
        }
        if (first == null || second == null || !canPair(first, second)) return;
        forgetKept();
        end();
        show(first, second, true, .5f);
    }

    private static boolean page(Tab tab) {
        if (tab.isDestroyed() || tab.isClosing() || tab.isDetachedFromActivity()
                || tab.isNativePage() || tab.isShowingCustomView()) return false;
        String scheme = tab.getUrl().getScheme();
        return "https".equals(scheme) || "http".equals(scheme);
    }

    private boolean canPair(Tab first, Tab second) {
        return first != second && page(first) && page(second)
                && first.isIncognito() == second.isIncognito()
                && first.getWindowAndroid() == second.getWindowAndroid()
                && first.getWindowAndroid() != null
                && mSelector.getTabById(first.getId()) == first
                && mSelector.getTabById(second.getId()) == second;
    }

    private void select(Tab tab) {
        if (mSelector.getCurrentTab() != tab) {
            TabModelUtils.selectTabById(mSelector, tab.getId(), TabSelectionType.FROM_USER);
        }
    }

    private void show(Tab active, Tab other, boolean first, float ratio) {
        if (!canPair(active, other)) return;
        int generation = mGeneration;
        if (mCallbacks.readerPage(active) != null) mCallbacks.exitReader(active);
        if (mCallbacks.readerPage(other) != null) mCallbacks.exitReader(other);
        select(active);
        // The departing Reader view can disappear during selection. Post on the window and
        // resolve the ordinary page holder only once the selected tab has taken over.
        mActivity.getWindow().getDecorView().postOnAnimation(() -> {
            if (generation != mGeneration || mPair != null || mActivity.isFinishing() || mActivity.isDestroyed()
                    || mSelector.getCurrentTab() != active || !canPair(active, other)
                    || active.isHidden() || !other.isHidden() || mCallbacks.readerPage(active) != null) return;
            View pages = mCallbacks.pageView();
            if (pages == null || !pages.isAttachedToWindow()
                    || !(pages.getParent() instanceof ViewGroup parent)
                    || !(pages.getLayoutParams() instanceof ViewGroup.MarginLayoutParams margins)) return;
            WindowAndroid window = other.getWindowAndroid();
            IntentRequestTracker tracker = window == null ? null : window.getIntentRequestTracker();
            if (window == null || tracker == null) return;
            other.loadIfNeeded(false);
            WebContents contents = other.getWebContents();
            if (contents == null || contents.isDestroyed() || contents.getTopLevelNativeWindow() != window
                    || generation != mGeneration || !canPair(active, other)
                    || mSelector.getCurrentTab() != active || !other.isHidden()) return;
            Pair pair = new Pair(active, other, first, pages, parent, margins, window, contents, tracker);
            mPair = pair;
            pair.attach(ratio);
            forgetKept();
        });
    }

    void changed(@Nullable Tab current) {
        Pair pair = mPair;
        if (pair != null && (current != pair.active || mCallbacks.readerPage(current) != null)) end();
        // Tabs leave one by one for the next window, which selects others here.
        if (mKept == null || current == null || mSelector.isReparentingInProgress()) return;
        if (mKept.active() == current.getId()) restore();
        else forgetKept();
    }

    /**
     * The tabs have loaded and the one the window had is selected again; before that, Chromium can pass
     * through others. A split that waited for this window comes back now or not at all.
     */
    private void settled() {
        if (mActivity.isDestroyed() || mSelector.isReparentingInProgress()) return;
        Tab current = mSelector.getCurrentTab();
        Iterator<Kept> waiting = sKept.values().iterator();
        while (waiting.hasNext()) {
            Kept kept = waiting.next();
            if (mSelector.getTabById(kept.active()) == null) continue;
            waiting.remove();
            if (current != null && current.getId() == kept.active()) mKept = kept;
        }
        restore();
    }

    private void forgetKept() {
        mKept = null;
        mActivity.getWindow().getDecorView().removeCallbacks(mRestore);
    }

    /** Brings back the split this window had before it was rebuilt, once its main tab is shown. */
    void restore() {
        if (mKept == null) return;
        mTries = RETRIES;
        tryRestore();
    }

    private void tryRestore() {
        Kept kept = mKept;
        View decor = mActivity.getWindow().getDecorView();
        decor.removeCallbacks(mRestore);
        if (kept == null || mPair != null || mSelector.isReparentingInProgress() || mActivity.isFinishing() || mActivity.isDestroyed()) return;
        Tab active = mSelector.getTabById(kept.active());
        Tab other = mSelector.getTabById(kept.other());
        // In the background the main tab is hidden; onShown tries again.
        if (active != null && active.isHidden()) return;
        if (active == null || other == null || mTries-- <= 0) {
            forgetKept();
            return;
        }
        if (mSelector.getCurrentTab() == active && other.isHidden()) {
            show(active, other, kept.first(), kept.ratio());
        }
        decor.postDelayed(mRestore, RETRY_MS);
    }

    void destroy() {
        end();
        // Rebuilt again before the split was back: it waits for the next window.
        if (mKept != null && mSelector.isReparentingInProgress()) sKept.put(mKept.active(), mKept);
        forgetKept();
    }

    void appearanceChanged() {
        Pair pair = mPair;
        if (pair == null) return;
        float ratio = pair.layout.fraction();
        end();
        show(pair.active, pair.other, pair.first, ratio);
    }

    void end() {
        mGeneration++;
        Pair pair = mPair;
        mPair = null;
        if (pair == null) return;
        if (mSelector.isReparentingInProgress()) {
            sKept.put(pair.active.getId(), new Kept(pair.active.getId(), pair.other.getId(),
                    pair.first, pair.layout.fraction()));
        }
        pair.detach();
        mPaneMoved.run();
    }

    private final class Pair implements SplitLayout.Actions, TabObserver {
        final Tab active;
        final Tab other;
        final boolean first;
        final View pages;
        final ViewGroup parent;
        final ViewGroup.MarginLayoutParams params;
        final Rect saved;
        final WindowAndroid original;
        final WebContents contents;
        final ActivityWindowAndroid window;
        final ContentViewRenderView renderer;
        final SplitLayout layout;
        // When the main window changes size, Chromium sizes every tab to it, this one included.
        final View.OnLayoutChangeListener pagesLaidOut =
                (view, l, t, r, b, oldL, oldT, oldR, oldB) -> fitOther();

        Pair(Tab active, Tab other, boolean first, View pages, ViewGroup parent,
                ViewGroup.MarginLayoutParams params, WindowAndroid original,
                WebContents contents, IntentRequestTracker tracker) {
            this.active = active;
            this.other = other;
            this.first = first;
            this.pages = pages;
            this.parent = parent;
            this.params = params;
            this.saved = new Rect(params.leftMargin, params.topMargin,
                    params.rightMargin, params.bottomMargin);
            this.original = original;
            this.contents = contents;
            // A second compositor on the activity's existing WindowAndroid would steal the
            // primary surface. This window owns no tabs, profiles or navigation delegates.
            window = new ActivityWindowAndroid(mActivity, true, tracker, null, false);
            renderer = new ContentViewRenderView(mActivity);
            renderer.onNativeLibraryLoaded(window);
            boolean dark = (mActivity.getResources().getConfiguration().uiMode
                    & Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES;
            IslandStyle style = IslandTheme.forTab(active.isIncognito(), dark);
            renderer.setSurfaceViewBackgroundColor(style.canvas);
            layout = new SplitLayout(mActivity, renderer, style, this);
        }

        void attach(float ratio) {
            update();
            layout.resize(ratio);
            other.startOffscreenRendering();
            contents.setTopLevelNativeWindow(window);
            renderer.setCurrentWebContents(contents);
            parent.addView(layout, parent.indexOfChild(pages) + 1,
                    new ViewGroup.LayoutParams(params.width, params.height));
            if (layout.getLayoutParams() instanceof ViewGroup.MarginLayoutParams margins) {
                margins.setMargins(saved.left, saved.top, saved.right, saved.bottom);
            }
            pages.addOnLayoutChangeListener(pagesLaidOut);
            active.addObserver(this);
            other.addObserver(this);
        }

        private void update() {
            layout.show(first, active.getUrl().getHost(), other.getUrl().getHost(),
                    IslandCoordinator.position() == IslandPosition.TOP);
        }

        @Override
        public void position(Rect rect) {
            if (mPair != this) return;
            margins(saved.left + rect.left, saved.top + rect.top,
                    saved.right + layout.getWidth() - rect.right,
                    saved.bottom + layout.getHeight() - rect.bottom);
            mPaneMoved.run();
        }

        private void fitOther() {
            if (mPair != this || contents.isDestroyed()) return;
            if (renderer.getWidth() > 0 && renderer.getHeight() > 0) {
                contents.setSize(renderer.getWidth(), renderer.getHeight());
            }
        }

        private void margins(int left, int top, int right, int bottom) {
            if (params.leftMargin == left && params.topMargin == top
                    && params.rightMargin == right && params.bottomMargin == bottom) return;
            params.setMargins(left, top, right, bottom);
            pages.requestLayout();
            // SplitLayout places the pages from inside a layout pass, which can drop a request made in it.
            if (pages.isInLayout()) pages.post(pages::requestLayout);
        }

        @Override
        public void focusOther() {
            if (mPair != this) return;
            float ratio = layout.fraction();
            end();
            // The two pages trade places on purpose.
            show(/* active= */ other, /* other= */ active, !first, ratio);
        }

        @Override
        public void remove(boolean focused) {
            if (mPair != this) return;
            end();
            if (focused && page(other)) select(other);
        }

        @Override
        public void onUrlUpdated(Tab tab) {
            if (canPair(active, other)) update();
            else end();
        }

        @Override
        public void onClosingStateChanged(Tab tab, boolean closing) {
            if (closing) end();
        }

        @Override
        public void onShown(Tab tab, int type) {
            if (tab == other) {
                end();
            } else if (!contents.isDestroyed()) {
                contents.updateWebContentsVisibility(Visibility.VISIBLE);
            }
        }

        @Override
        public void onHidden(Tab tab, int type) {
            if (tab == active && !contents.isDestroyed()) {
                contents.updateWebContentsVisibility(Visibility.HIDDEN);
            }
        }

        @Override
        public void onContentChanged(Tab tab) {
            if (other.getWebContents() != contents || !canPair(active, other)) end();
        }

        @Override
        public void onActivityAttachmentChanged(Tab tab, @Nullable WindowAndroid newWindow) {
            if (newWindow != original) end();
        }

        @Override
        public void onCrash(Tab tab) {
            end();
        }

        @Override
        public void onDestroyed(Tab tab) {
            end();
        }

        void detach() {
            active.removeObserver(this);
            other.removeObserver(this);
            pages.removeOnLayoutChangeListener(pagesLaidOut);
            parent.removeView(layout);
            renderer.destroy();
            // Puts the page's layer back in its tab, which Chromium otherwise fills only once: without
            // it the page is blank in the main window. Its window and visibility go back too.
            if (!other.isDestroyed()) other.stopOffscreenRendering();
            // A page its tab no longer holds.
            if (!contents.isDestroyed() && contents.getTopLevelNativeWindow() == window) {
                contents.updateWebContentsVisibility(Visibility.HIDDEN);
                contents.setTopLevelNativeWindow(null);
            }
            window.destroy();
            margins(saved.left, saved.top, saved.right, saved.bottom);
        }
    }
}
