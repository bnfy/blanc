// Copyright 2026 Bananify Creative. MIT; see LICENSE.

package org.chromium.blanc.reader;

import org.jni_zero.CalledByNative;
import org.jni_zero.JNINamespace;
import org.jni_zero.NativeMethods;

import org.chromium.base.Callback;
import org.chromium.build.annotations.NullMarked;
import org.chromium.build.annotations.Nullable;
import org.chromium.content_public.browser.WebContents;

/**
 * One article open in the reader (blanc/android/browser/reader_session.cc), and the two questions
 * asked of a page first. The article itself stays in native code and the reading page.
 */
@NullMarked
@JNINamespace("blanc")
public final class ReaderBridge {
    /** What the reading page asks for. Any of these may destroy the reader. */
    public interface Delegate {
        void onExit();

        /** The appearance now in use, or null for one the reader doesn't offer. */
        @Nullable String onAppearance(String json);

        /** `disposition` is current-tab, background-tab, foreground-tab or new-window. */
        void onOpenLink(String url, String disposition);

        /** `active` counts from 1, and is 0 without a match. */
        void onFindResult(int active, int total);

        /** The reading page crashed. */
        void onGone();
    }

    private final Delegate mDelegate;
    private @Nullable Callback<@Nullable ReaderBridge> mOpened;
    private long mReader;
    private boolean mDestroyed;

    private ReaderBridge(Delegate delegate, Callback<@Nullable ReaderBridge> opened) {
        mDelegate = delegate;
        mOpened = opened;
    }

    /** Whether the page looks like an article. */
    public static void probe(WebContents page, Callback<Boolean> answer) {
        ReaderBridgeJni.get().probe(page, answer);
    }

    /** Takes the article out of the page: `opened` hears null when there is none to read. */
    public static void open(WebContents page, String appearanceJson, Delegate delegate,
            Callback<@Nullable ReaderBridge> opened) {
        ReaderBridgeJni.get().open(new ReaderBridge(delegate, opened), page, appearanceJson);
    }

    /** The reading page. */
    public WebContents contents() {
        return ReaderBridgeJni.get().getContents(mReader);
    }

    /** Loads the reading page; call it once the page has its view. */
    public void load() {
        if (mReader != 0) ReaderBridgeJni.get().load(mReader);
    }

    /** Where the Island sits over the page and how much of that edge it needs, in dp. */
    public void setIsland(boolean top, int insetDp) {
        if (mReader != 0) ReaderBridgeJni.get().setIsland(mReader, top, insetDp);
    }

    public void find(String text, boolean forward) {
        if (mReader != 0) ReaderBridgeJni.get().find(mReader, text, forward);
    }

    public void stopFind() {
        if (mReader != 0) ReaderBridgeJni.get().stopFind(mReader);
    }

    /** Closes the reading page and forgets the article. Safe to call again. */
    public void destroy() {
        mDestroyed = true;
        long reader = mReader;
        mReader = 0;
        if (reader != 0) ReaderBridgeJni.get().destroy(reader);
    }

    @CalledByNative
    private static void onProbed(Callback<Boolean> answer, boolean article) {
        answer.onResult(article);
    }

    @CalledByNative
    private void onOpened(long reader) {
        mReader = reader;
        Callback<@Nullable ReaderBridge> opened = mOpened;
        mOpened = null;
        if (opened != null) opened.onResult(reader == 0 ? null : this);
    }

    @CalledByNative
    private void onExit() {
        if (!mDestroyed) mDelegate.onExit();
    }

    @CalledByNative
    private @Nullable String onAppearance(String json) {
        return mDestroyed ? null : mDelegate.onAppearance(json);
    }

    @CalledByNative
    private void onOpenLink(String url, String disposition) {
        if (!mDestroyed) mDelegate.onOpenLink(url, disposition);
    }

    @CalledByNative
    private void onFindResult(int active, int total) {
        if (!mDestroyed) mDelegate.onFindResult(active, total);
    }

    @CalledByNative
    private void onGone() {
        if (!mDestroyed) mDelegate.onGone();
    }

    @NativeMethods
    interface Natives {
        void probe(WebContents page, Callback<Boolean> answer);

        void open(ReaderBridge bridge, WebContents page, String appearanceJson);

        WebContents getContents(long reader);

        void load(long reader);

        void setIsland(long reader, boolean top, int inset);

        void find(long reader, String text, boolean forward);

        void stopFind(long reader);

        void destroy(long reader);
    }
}
