// Copyright 2026 Bananify Creative. MIT; see LICENSE.

package org.chromium.blanc.island;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.annotation.Config;

import org.chromium.base.test.BaseRobolectricTestRunner;
import org.chromium.blanc.island.IslandMenu.Item;
import org.chromium.blanc.island.IslandMenu.Kind;

import java.util.List;

/** Port of the iPhone's IslandMenuTests: what the Sunrise mark's menu offers on each page. */
@RunWith(BaseRobolectricTestRunner.class)
@Config(manifest = Config.NONE)
public class IslandMenuTest {
    private static IslandMenu.Context web() {
        IslandMenu.Context c = new IslandMenu.Context();
        c.blockableSite = true;
        c.blockingEnabled = true;
        c.siteProtected = true;
        c.canFavorite = true;
        return c;
    }

    @Test
    public void webPageOffersEverything() {
        assertEquals(
                List.of(Item.blocking(true), Item.favorite(false), Item.of(Kind.RELOAD), Item.of(Kind.SHARE),
                        Item.of(Kind.COPY_LINK), Item.of(Kind.FIND), Item.of(Kind.PAGE_ZOOM), Item.desktopSite(false),
                        Item.of(Kind.NEW_PRIVATE_TAB), Item.of(Kind.SETTINGS)),
                IslandMenu.items(web()));
    }

    // An article offers Reader Mode after Find in Page; while reading, the way out of it. Page Zoom
    // would change the page underneath, and the reader has its own text size.
    @Test
    public void anArticleOffersTheReaderAndReadingOffersTheWayOut() {
        IslandMenu.Context c = web();
        c.readerAvailable = true;
        assertEquals(List.of(Item.of(Kind.FIND), Item.reader(false), Item.of(Kind.PAGE_ZOOM), Item.desktopSite(false)),
                IslandMenu.items(c).subList(5, 9));
        c.readerActive = true;
        assertEquals(List.of(Item.of(Kind.FIND), Item.reader(true), Item.desktopSite(false), Item.of(Kind.NEW_PRIVATE_TAB)),
                IslandMenu.items(c).subList(5, 9));
        assertEquals("READER(true)", Item.reader(true).toString());
    }

    @Test
    public void theStartPageNeverOffersTheReader() {
        IslandMenu.Context c = new IslandMenu.Context();
        c.startPage = true;
        c.readerAvailable = true;
        assertFalse(IslandMenu.items(c).contains(Item.reader(false)));
    }

    // #1445: Request Desktop Website, or Request Mobile Website once the tab asked for it.
    @Test
    public void theSiteRequestFollowsTheTab() {
        IslandMenu.Context c = web();
        c.desktopSite = true;
        assertTrue(IslandMenu.items(c).contains(Item.desktopSite(true)));
        assertEquals("DESKTOP_SITE(true)", Item.desktopSite(true).toString());
    }

    @Test
    public void startPageOffersCustomizeAndAPrivateTab() {
        IslandMenu.Context c = new IslandMenu.Context();
        c.startPage = true;
        assertEquals(List.of(Item.of(Kind.CUSTOMIZE_START_PAGE), Item.of(Kind.NEW_PRIVATE_TAB), Item.of(Kind.SETTINGS)),
                IslandMenu.items(c));
    }

    @Test
    public void privatePageIsNeverAFavorite() {
        IslandMenu.Context c = web();
        c.privateTab = true;
        assertEquals(
                List.of(Item.of(Kind.CLOSE_PRIVATE_TAB), Item.blocking(true), Item.of(Kind.RELOAD), Item.of(Kind.SHARE), Item.of(Kind.COPY_LINK),
                        Item.of(Kind.FIND), Item.of(Kind.PAGE_ZOOM), Item.desktopSite(false),
                        Item.of(Kind.NEW_PRIVATE_TAB), Item.of(Kind.SETTINGS)),
                IslandMenu.items(c));
    }

    @Test
    public void statesFollowTheSiteAndTheFavorite() {
        IslandMenu.Context c = web();
        c.siteProtected = false;
        c.favorite = true;
        assertEquals(List.of(Item.blocking(false), Item.favorite(true)), IslandMenu.items(c).subList(0, 2));
    }

    @Test
    public void blockingOffEverywhereOffersSettings() {
        IslandMenu.Context c = web();
        c.blockingEnabled = false;
        assertEquals(Item.of(Kind.BLOCKING_SETTINGS), IslandMenu.items(c).get(0));
    }

    @Test
    public void sendNeedsSomewhereToSend() {
        IslandMenu.Context c = web();
        c.canSend = true;
        assertEquals(Item.favorite(false), IslandMenu.items(c).get(1));
        assertEquals(Item.of(Kind.RELOAD), IslandMenu.items(c).get(2));
        c.hasSendTargets = true;
        assertEquals(Item.of(Kind.SEND), IslandMenu.items(c).get(2));
    }

    @Test
    public void anUnavailableBlockerShowsOffAWebPageToo() {
        // A page the blocker stopped never commits, so the tab isn't on a web page.
        IslandMenu.Context c = new IslandMenu.Context();
        c.blockingUnavailable = true;
        assertEquals(List.of(IslandMenu.Item.of(IslandMenu.Kind.BLOCKING_UNAVAILABLE), IslandMenu.Item.of(IslandMenu.Kind.NEW_PRIVATE_TAB),
                        IslandMenu.Item.of(IslandMenu.Kind.SETTINGS)),
                IslandMenu.items(c));
    }

    // #1682: with no Private chip on the Island, Close Private Tab leads a private tab's menu.
    @Test
    public void aPrivateTabLeadsWithClosePrivateTab() {
        IslandMenu.Context c = web();
        assertFalse(IslandMenu.items(c).contains(Item.of(Kind.CLOSE_PRIVATE_TAB)));
        c.privateTab = true;
        assertEquals(Item.of(Kind.CLOSE_PRIVATE_TAB), IslandMenu.items(c).get(0));
    }

    // #1682: Stop holds New tab's place on the Island while a page loads, so New tab is in the menu.
    @Test
    public void newTabIsInTheMenuWhileAPageLoads() {
        IslandMenu.Context c = web();
        assertFalse(IslandMenu.items(c).contains(Item.of(Kind.NEW_TAB)));
        c.loading = true;
        List<Item> items = IslandMenu.items(c);
        assertEquals(items.indexOf(Item.of(Kind.NEW_PRIVATE_TAB)) - 1, items.indexOf(Item.of(Kind.NEW_TAB)));
    }

    // #1463: the iPhone Island has no Reload button, so Reload sits in the menu before Share (Stop
    // while the page loads), and Settings is always last.
    @Test
    public void reloadIsOnWebPagesAndSettingsIsAlwaysLast() {
        List<Item> items = IslandMenu.items(web());
        assertEquals(items.indexOf(Item.of(Kind.SHARE)) - 1, items.indexOf(Item.of(Kind.RELOAD)));
        assertEquals(Item.of(Kind.SETTINGS), items.get(items.size() - 1));
    }
}
