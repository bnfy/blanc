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
