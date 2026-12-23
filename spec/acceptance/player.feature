@desktop @test-flavor-player @player
Feature: Blanc Player is a video window, not a second Blanc
  Blanc Player, the Electron build that plays protected video for Blanc,
  shows only the sites Blanc hands it: one window per site, with Back,
  Forward, Reload and the site, and no way to browse anywhere else. (Spec
  docs/superpowers/specs/2026-11-30-blanc-player-reduced-role-design.md.)

  @F64-1 @F64
  Scenario: a handoff opens a site window
    When Blanc hands Player a page on the first site
    Then Player shows one window, for the first site, on that page
    And the first site's window has nothing to go back to

  @F64-2 @F64
  Scenario: a second handoff for the same site reuses its window, another site opens a second
    When Blanc hands Player a page on the first site
    And Blanc hands Player another page on the first site
    Then Player shows one window, for the first site, on the other page
    When Blanc hands Player a page on the second site
    Then Player shows two windows, one for each site

  @F64-3 @F64
  Scenario: reuses and restores a minimized site window
    When Blanc hands Player a page on the first site
    And the first site's window is minimized
    And Blanc hands Player another page on the first site
    Then Player shows one window, for the first site, on the other page
    And the first site's window is not minimized

  @F64-4 @F64
  Scenario: a cold launch with an address opens the site
    When Player is launched with a page on the first site
    Then Player shows one window, for the first site, on that page

  @F64-5 @F64
  Scenario: Player saves no session
    When I note the session file
    And Blanc hands Player a page on the first site
    Then Player has left the session file as it was

  @F64-6 @F64
  Scenario: a clicked link to another site opens in Blanc
    Given Blanc is installed
    And Blanc hands Player a page on the first site
    When I click a link on the page to the second site
    Then Blanc was asked to open the second site's page
    And the first site's window stayed on its page

  @F64-7 @F64
  Scenario: a page's own move to another site stays in Player
    Given Blanc is installed
    And Blanc hands Player a page on the first site
    When the page sends itself to the second site
    Then the first site's window shows the second site's page
    And Blanc was asked to open nothing

  @F64-8 @F64
  Scenario: a pop-up opens, and a same-site new-tab link loads in the window
    Given Blanc is installed
    And Blanc hands Player a page on the first site
    When the page opens a pop-up on the second site
    Then a pop-up window shows the second site's page
    When I click a new-tab link on the page to the first site
    Then the first site's window shows that page, still with one page
    When the page opens the second site in a new tab with a script
    Then a pop-up window shows the second site's page
    And the first site's window shows that page, still with one page
    And Blanc was asked to open nothing

  @F64-9 @F64
  Scenario: the Island is Player's
    Given Blanc is installed
    And Blanc hands Player a page on the first site
    Then the Island shows only Back, Forward, Reload and the site
    And the Island has no address field, tab dots, shield, Space mark, favorite, downloads or close button

  @F64-10 @F64
  Scenario: Open Blanc in the recent-sites window brings Blanc forward
    When Player is opened directly
    And Blanc is installed
    And I choose Open Blanc in the recent-sites window
    Then Blanc was asked to come forward without a page

  @F64-11 @F64
  Scenario: the first-visit line shows once
    Given Player has never opened a page
    And Blanc hands Player a page on the first site
    Then the line "Blanc Player plays protected video for Blanc." shows under the Island
    And the page kept the keyboard focus
    When I press "Got it" on that line
    Then no line shows under the Island
    When Blanc hands Player a page on the second site
    Then no line shows under the second site's Island

  @F64-12 @F64
  Scenario: Player's menus have none of Blanc's browsing keys
    Given Blanc hands Player a page on the first site
    Then no menu item answers New Tab, New Window, the address field, Reopen Closed Tab or a tab number
    And clicking the Island's site name opens nothing

  @F64-13 @F64
  Scenario: opened directly, Player lists the sites it has played
    Given Player has played no site
    And Blanc hands Player a page on the first site
    And Blanc hands Player a page on the second site
    And the first site's page then changes its title
    When Player is opened directly
    Then the recent-sites window lists the second site, then the first
    And Player shows no site window

  @F64-14 @F64
  Scenario: a recent site opens its window and closes the list
    Given Player has played no site
    And Blanc hands Player a page on the first site
    When Player is opened directly
    And I open the first site from the recent-sites window
    Then Player shows one window, for the first site, on its home page
    And the recent-sites window has closed

  @F64-15 @F64
  Scenario: removing a recent site
    Given Player has played no site
    And Blanc hands Player a page on the first site
    And Blanc hands Player a page on the second site
    When Player is opened directly
    And I remove the second site from the recent-sites window
    Then the recent-sites window lists only the first site

  @F64-16 @F64
  Scenario: before any site, the list explains itself and offers Blanc only when installed
    Given Player has played no site
    When Player is opened directly
    Then the recent-sites window says "Open a protected video in Blanc and it will play here."
    And the recent-sites window offers no Open Blanc button

  @F64-17 @F64
  Scenario: Player quits with its last window
    Given Player quits with its last window
    And Blanc hands Player a page on the first site
    When I close every Player window
    Then Player has quit

  @F64-18 @F64
  Scenario: Player's Settings shows only Player's sections, in a window of its own
    Given Blanc hands Player a page on the first site
    When I open Player's Settings
    Then Player's Settings shows Sites, Blocking, Permissions, Language and About
    And Player's Settings shows no Sync, Profiles, Spaces, Appearance or search settings
    And no Settings sheet covers a site window

  @F64-19 @F64
  Scenario: Clear Site Data signs out of a site
    Given Player has played no site
    And Blanc hands Player a page on the first site
    And the first site's page has set a cookie
    When I open Player's Settings
    And I clear the first site's data in Player's Settings
    Then the first site's page has no cookie after a reload

  @F64-20 @F64
  Scenario: ads are allowed on a site from the View menu
    Given Blanc hands Player a page on the first site
    Then Player's View menu offers "Allow Ads on 127.0.0.1"
    When I choose that menu item
    Then ads are allowed on 127.0.0.1
    And Player's View menu offers "Block Ads on 127.0.0.1"

  @F64-21 @F64
  Scenario: a finished download shows a short line with Show
    Given Player has never opened a page
    And Blanc hands Player a page on the first site
    And I press "Got it" on that line
    When a download from the page finishes
    Then the line "Saved to Downloads" shows under the Island with "Show"

  @F64-22 @F64
  Scenario: a downloaded update offers Restart to Update
    Given Player has never opened a page
    And Blanc hands Player a page on the first site
    And I press "Got it" on that line
    When an update for Player has downloaded
    Then the line "A Blanc Player update is ready." shows under the Island with "Restart to Update"
    When I press "Restart to Update" on that line
    Then Player was asked to restart to update

  @F64-23 @F64
  Scenario: a closed site window's page stops, while another window stays open
    Given Blanc hands Player a page on the first site
    And Blanc hands Player a page on the second site
    When I close the first site's window
    Then only the second site's page is still running

  @F64-24 @F64
  Scenario: the Island stays dark, with round ends, in light mode
    Given I set the appearance to "light"
    When Blanc hands Player a page on the first site
    Then the Island is dark with fully round ends in light mode
