// Copyright 2026 Bananify Creative. MIT; see LICENSE.

package org.chromium.blanc.island;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertTrue;

import android.app.Activity;
import android.view.Menu;
import android.view.MenuItem;
import android.view.View;
import android.widget.PopupMenu;

import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.Robolectric;

import org.chromium.base.test.BaseRobolectricTestRunner;

import java.util.ArrayList;
import java.util.List;

/** The Sunrise menu as the iPhone shows it (ContentView.islandMenuElements), with A1's entries. */
@RunWith(BaseRobolectricTestRunner.class)
public class IslandMenuPopupTest {
    private Activity mActivity;
    private View mAnchor;
    private final List<String> mRan = new ArrayList<>();
    private final IslandMenuPopup.Actions mActions =
            new IslandMenuPopup.Actions() {
                @Override
                public void setSiteProtected(boolean on) {
                    mRan.add("protect:" + on);
                }

                @Override
                public void turnBlockingOn() {
                    mRan.add("blocking-on");
                }

                @Override
                public void retryBlocking() {
                    mRan.add("retry");
                }

                @Override
                public void toggleFavorite() {
                    mRan.add("favorite");
                }

                @Override
                public void share() {
                    mRan.add("share");
                }

                @Override
                public void copyLink() {
                    mRan.add("copy");
                }

                @Override
                public void find() {
                    mRan.add("find");
                }

                @Override
                public void pageZoom() {
                    mRan.add("zoom");
                }

                @Override
                public void toggleDesktopSite() {
                    mRan.add("desktop");
                }

                @Override
                public void toggleReader() {
                    mRan.add("reader");
                }

                @Override
                public void send() {
                    mRan.add("send");
                }

                @Override
                public void newPrivateTab() {
                    mRan.add("private");
                }

                @Override
                public void reload() {
                    mRan.add("reload");
                }

                @Override
                public void openSettings() {
                    mRan.add("settings");
                }
            };

    @Before
    public void setUp() {
        mActivity = Robolectric.buildActivity(Activity.class).setup().get();
        mAnchor = new View(mActivity);
        mActivity.setContentView(mAnchor);
    }

    private static IslandMenu.Context page(boolean privateTab, boolean favorite) {
        IslandMenu.Context c = new IslandMenu.Context();
        c.blockableSite = true;
        c.blockingEnabled = true;
        c.siteProtected = true;
        c.privateTab = privateTab;
        c.canFavorite = true;
        c.favorite = favorite;
        c.canSend = !privateTab;
        c.hasSendTargets = true;
        return c;
    }

    private static List<String> titles(PopupMenu popup) {
        Menu menu = popup.getMenu();
        List<String> titles = new ArrayList<>();
        for (int i = 0; i < menu.size(); i++) titles.add(menu.getItem(i).getTitle().toString());
        return titles;
    }

    @Test
    public void theStartPageOffersCustomizeFirst() {
        IslandMenu.Context start = new IslandMenu.Context();
        start.startPage = true;
        // As on the iPhone; it opens the Start Page's own Customize (A5b).
        assertEquals(List.of("Customize", "New Private Tab", "Settings"),
                titles(IslandMenuPopup.show(mAnchor, start, mActions)));
    }

    @Test
    public void pageActionsKeepTheirOrder() {
        assertEquals(
                List.of("Ad & tracker blocking", "Nothing blocked on this page yet", "Save to Favorites", "Send to Device", "Reload", "Share",
                        "Copy Link", "Find in Page", "Page Zoom", "Request Desktop Website", "New Private Tab", "Settings"),
                titles(IslandMenuPopup.show(mAnchor, page(false, false), mActions)));
    }

    @Test
    public void actionsAreGroupedAndStatusIsNotAnAction() {
        Menu menu = IslandMenuPopup.show(mAnchor, page(false, false), mActions).getMenu();
        // Protection, Favorites and Send, page actions, reading tools, then the browser.
        List<Integer> sizes = new ArrayList<>();
        int last = -1;
        for (int i = 0; i < menu.size(); i++) {
            MenuItem item = menu.getItem(i);
            if (item.getGroupId() != last) {
                sizes.add(0);
                last = item.getGroupId();
            }
            sizes.set(sizes.size() - 1, sizes.get(sizes.size() - 1) + 1);
            if (item.isEnabled()) assertNotNull(item.getIcon());
        }
        assertEquals(List.of(2, 2, 3, 3, 2), sizes);
        assertFalse(menu.getItem(1).isEnabled());
    }

    @Test
    public void aPrivatePopupDoesNotChangeTheWindowTheme() {
        int mode = mActivity.getResources().getConfiguration().uiMode;
        Menu menu = IslandMenuPopup.show(mAnchor, page(true, false), mActions).getMenu();
        assertEquals(mode, mActivity.getResources().getConfiguration().uiMode);
        assertEquals(IslandTheme.forTab(true, false).text, menu.getItem(2).getIconTintList().getDefaultColor());
    }

    @Test
    public void theReadersEntryReadsForWhatItDoes() {
        IslandMenu.Context article = page(false, false);
        article.readerAvailable = true;
        PopupMenu popup = IslandMenuPopup.show(mAnchor, article, mActions);
        assertEquals("Enter Reader Mode", titles(popup).get(8));
        popup.getMenu().performIdentifierAction(popup.getMenu().getItem(8).getItemId(), 0);
        assertEquals(List.of("reader"), mRan);
        article.readerActive = true;
        assertEquals("Exit Reader Mode", titles(IslandMenuPopup.show(mAnchor, article, mActions)).get(8));
    }

    @Test
    public void aSavedPageOffersRemoval() {
        assertEquals("Remove from Favorites", titles(IslandMenuPopup.show(mAnchor, page(false, true), mActions)).get(2));
    }

    @Test
    public void aPrivateTabHasNoFavorite() {
        assertEquals(
                List.of("Ad & tracker blocking", "Nothing blocked on this page yet", "Reload", "Share", "Copy Link",
                        "Find in Page", "Page Zoom", "Request Desktop Website", "New Private Tab", "Settings"),
                titles(IslandMenuPopup.show(mAnchor, page(true, false), mActions)));
    }

    // #1682: the Island tags its menu button with what only it can do. A private tab's menu leads with
    // Close Private Tab, and New tab joins the menu while Stop holds its place on the Island.
    @Test
    public void theIslandsOwnActionsComeFromItsButton() {
        mAnchor.setTag(R.id.blanc_island_menu_actions, new IslandMenuPopup.IslandActions() {
            @Override
            public void newTab() {
                mRan.add("new-tab");
            }

            @Override
            public void closePrivateTab() {
                mRan.add("close-private");
            }
        });
        PopupMenu popup = IslandMenuPopup.show(mAnchor, page(true, false), mActions);
        assertEquals("Close Private Tab", titles(popup).get(0));
        popup.getMenu().performIdentifierAction(popup.getMenu().getItem(0).getItemId(), 0);
        IslandMenu.Context loading = page(false, false);
        loading.loading = true;
        List<String> titles = titles(IslandMenuPopup.show(mAnchor, loading, mActions));
        assertEquals(titles.indexOf("New Private Tab") - 1, titles.indexOf("New tab"));
        PopupMenu again = IslandMenuPopup.show(mAnchor, loading, mActions);
        again.getMenu().performIdentifierAction(again.getMenu().getItem(titles.indexOf("New tab")).getItemId(), 0);
        assertEquals(List.of("close-private", "new-tab"), mRan);
    }

    @Test
    public void eachEntryRunsItsAction() {
        PopupMenu popup = IslandMenuPopup.show(mAnchor, page(false, false), mActions);
        Menu menu = popup.getMenu();
        for (int i = 0; i < menu.size(); i++) {
            assertNotNull(menu.getItem(i));
            menu.performIdentifierAction(menu.getItem(i).getItemId(), 0);
        }
        assertEquals(List.of("protect:false", "favorite", "send", "reload", "share", "copy", "find", "zoom", "desktop",
                "private", "settings"), mRan);
    }

    // #1445: once the tab asks for desktop sites, the entry offers the mobile site back.
    @Test
    public void aDesktopSiteOffersTheMobileSite() {
        IslandMenu.Context c = page(false, false);
        c.desktopSite = true;
        assertTrue(titles(IslandMenuPopup.show(mAnchor, c, mActions)).contains("Request Mobile Website"));
    }

    private IslandMenu.Context blockable() {
        IslandMenu.Context c = new IslandMenu.Context();
        c.blockableSite = true;
        c.blockingEnabled = true;
        c.siteProtected = true;
        return c;
    }

    @Test
    public void aProtectedSiteShowsTheSwitchOnAndItsCount() {
        IslandMenu.Context c = blockable();
        c.blockedCount = 3;
        PopupMenu popup = IslandMenuPopup.show(mAnchor, c, mActions);
        assertEquals(List.of("Ad & tracker blocking", "3 ads & trackers blocked on this page", "Reload", "Share",
                "Copy Link", "Find in Page", "Page Zoom", "Request Desktop Website", "New Private Tab", "Settings"),
                titles(popup));
        assertTrue(popup.getMenu().getItem(0).isChecked());
        assertFalse(popup.getMenu().getItem(1).isEnabled());
        int protectionGroup = popup.getMenu().getItem(0).getGroupId();
        assertEquals(protectionGroup, popup.getMenu().getItem(1).getGroupId());
        assertTrue(protectionGroup != popup.getMenu().getItem(2).getGroupId());
    }

    @Test
    public void nothingBlockedYetSaysSo() {
        assertEquals("Nothing blocked on this page yet", titles(IslandMenuPopup.show(mAnchor, blockable(), mActions)).get(1));
    }

    @Test
    public void anAllowedSiteSaysSoAndTheSwitchProtectsIt() {
        IslandMenu.Context c = blockable();
        c.siteProtected = false;
        PopupMenu popup = IslandMenuPopup.show(mAnchor, c, mActions);
        assertEquals("Ads allowed on this site", titles(popup).get(1));
        assertFalse(popup.getMenu().getItem(0).isChecked());
        popup.getMenu().performIdentifierAction(popup.getMenu().getItem(0).getItemId(), 0);
        assertEquals(List.of("protect:true"), mRan);
    }

    @Test
    public void blockingOffEverywhereOffersTheWayBack() {
        IslandMenu.Context c = blockable();
        c.blockingEnabled = false;
        PopupMenu popup = IslandMenuPopup.show(mAnchor, c, mActions);
        assertEquals("Ad blocking is off everywhere", titles(popup).get(1));
        popup.getMenu().performIdentifierAction(popup.getMenu().getItem(0).getItemId(), 0);
        assertEquals(List.of("blocking-on"), mRan);
    }

    @Test
    public void anUnavailableBlockerSaysSoAndOffersRetry() {
        IslandMenu.Context c = blockable();
        c.blockingUnavailable = true;
        PopupMenu popup = IslandMenuPopup.show(mAnchor, c, mActions);
        assertEquals(List.of("Blocking could not start.", "Retry"), titles(popup).subList(0, 2));
        popup.getMenu().performIdentifierAction(popup.getMenu().getItem(1).getItemId(), 0);
        assertEquals(List.of("retry"), mRan);
    }

    @Test
    public void reloadIsStopWhileThePageLoads() {
        IslandMenu.Context c = page(false, false);
        c.loading = true;
        assertTrue(titles(IslandMenuPopup.show(mAnchor, c, mActions)).contains("Stop loading"));
        assertFalse(titles(IslandMenuPopup.show(mAnchor, c, mActions)).contains("Reload"));
    }
}
