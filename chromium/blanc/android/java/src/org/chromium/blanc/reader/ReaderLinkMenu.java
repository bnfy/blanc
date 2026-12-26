// Copyright 2026 Bananify Creative. MIT; see LICENSE.

package org.chromium.blanc.reader;

import android.content.Context;

import org.chromium.build.annotations.NullMarked;
import org.chromium.build.annotations.Nullable;
import org.chromium.components.embedder_support.contextmenu.ChipDelegate;
import org.chromium.components.embedder_support.contextmenu.ContextMenuItemDelegate;
import org.chromium.components.embedder_support.contextmenu.ContextMenuNativeDelegate;
import org.chromium.components.embedder_support.contextmenu.ContextMenuParams;
import org.chromium.components.embedder_support.contextmenu.ContextMenuPopulator;
import org.chromium.components.embedder_support.contextmenu.ContextMenuPopulatorFactory;
import org.chromium.ui.modelutil.MVCListAdapter.ModelList;

import java.util.List;

/**
 * The tab's own link menu, for links in an article. A picture there has the reader's address, not
 * the site's, so nothing is offered for it: held alone it opens no menu, and in a link only the
 * link's entries.
 */
@NullMarked
final class ReaderLinkMenu implements ContextMenuPopulatorFactory {
    private final ContextMenuPopulatorFactory mTab;

    ReaderLinkMenu(ContextMenuPopulatorFactory tab) {
        mTab = tab;
    }

    @Override
    public ContextMenuPopulator createContextMenuPopulator(
            Context context, ContextMenuParams params, ContextMenuNativeDelegate nativeDelegate) {
        ContextMenuPopulator menu =
                mTab.createContextMenuPopulator(context, params, nativeDelegate);
        return params.isImage() ? new WithoutPicture(menu, params.isAnchor()) : menu;
    }

    @Override
    public void setItemDelegate(@Nullable ContextMenuItemDelegate itemDelegate) {
        mTab.setItemDelegate(itemDelegate);
    }

    @Override
    public boolean isEnabled() {
        return mTab.isEnabled();
    }

    @Override
    public void onDestroy() {
        mTab.onDestroy();
    }

    /** A menu without its picture's entries; the link's group is always the first. */
    private static final class WithoutPicture implements ContextMenuPopulator {
        private final ContextMenuPopulator mMenu;
        private final boolean mLink;

        WithoutPicture(ContextMenuPopulator menu, boolean link) {
            mMenu = menu;
            mLink = link;
        }

        @Override
        public List<ModelList> buildContextMenu() {
            List<ModelList> groups = mMenu.buildContextMenu();
            return mLink && !groups.isEmpty() ? List.of(groups.get(0)) : List.of();
        }

        @Override
        public boolean onItemSelected(int itemId) {
            return mMenu.onItemSelected(itemId);
        }

        @Override
        public void onMenuClosed() {
            mMenu.onMenuClosed();
        }

        @Override
        public boolean isIncognito() {
            return mMenu.isIncognito();
        }

        @Override
        public String getPageTitle() {
            return mMenu.getPageTitle();
        }

        @Override
        public @Nullable ChipDelegate getChipDelegate() {
            return mMenu.getChipDelegate();
        }

        @Override
        public boolean hasCustomItems() {
            return mMenu.hasCustomItems();
        }
    }
}
