import SwiftUI

/// Hardware-keyboard shortcuts (D7's iPad allowance): desktop's keys for what
/// the app already does, in iPadOS's menu bar and its ⌘-hold list. Every one
/// also has a touch path (the Island, its menu, a slash command). One table
/// holds each command's key and what it does, so a unit test can read both;
/// `BrowserCommands` lays it out as menus.
enum BrowserCommand: Hashable {
    case newTab, newWindow, newPrivateTab, search, closeTab, reopenClosedTab
    case settings, findInPage
    case reload, back, forward, zoomIn, zoomOut, actualSize, showHistory, showFavorites
    case nextTab, previousTab, tab(Int), lastTab
    case focusNextPane, focusPreviousPane, toggleGlance, addFavorite

    static let all: [BrowserCommand] = [
        .newTab, .newWindow, .newPrivateTab, .search, .closeTab, .reopenClosedTab, .settings, .findInPage,
        .reload, .back, .forward, .zoomIn, .zoomOut, .actualSize, .showHistory, .showFavorites, .nextTab, .previousTab,
    ] + (1..<9).map(BrowserCommand.tab) + [.lastTab, .focusNextPane, .focusPreviousPane, .toggleGlance, .addFavorite]

    struct Shortcut: Hashable {
        let key: KeyEquivalent
        var shift = false
        var option = false
        var modifiers: EventModifiers {
            var all: EventModifiers = .command
            if shift { all.insert(.shift) }
            if option { all.insert(.option) }
            return all
        }
        /// The key's name in a web page's keydown.
        var pageKey: String {
            switch key {
            case .rightArrow: "ArrowRight"
            case .leftArrow: "ArrowLeft"
            default: String(key.character)
            }
        }
    }

    var shortcut: Shortcut {
        switch self {
        case .newTab: Shortcut(key: "t")
        case .newWindow: Shortcut(key: "n")
        case .newPrivateTab: Shortcut(key: "n", shift: true)
        case .search: Shortcut(key: "l")
        case .closeTab: Shortcut(key: "w")
        case .reopenClosedTab: Shortcut(key: "t", shift: true)
        case .settings: Shortcut(key: ",")
        case .findInPage: Shortcut(key: "f")
        case .reload: Shortcut(key: "r")
        case .back: Shortcut(key: "[")
        case .forward: Shortcut(key: "]")
        case .zoomIn: Shortcut(key: "+")
        case .zoomOut: Shortcut(key: "-")
        case .actualSize: Shortcut(key: "0")
        case .showHistory: Shortcut(key: "y")
        case .showFavorites: Shortcut(key: "b", option: true)
        // Safari's keys, not desktop's Ctrl+Tab: iPadOS keeps Tab for
        // moving keyboard focus, and Ctrl+Tab never reaches the app.
        case .nextTab: Shortcut(key: "]", shift: true)
        case .previousTab: Shortcut(key: "[", shift: true)
        case .tab(let number): Shortcut(key: KeyEquivalent(Character("\(number)")))
        case .lastTab: Shortcut(key: "9")
        case .focusNextPane: Shortcut(key: .rightArrow, option: true)
        case .focusPreviousPane: Shortcut(key: .leftArrow, option: true)
        case .toggleGlance: Shortcut(key: "g", shift: true)
        case .addFavorite: Shortcut(key: "d")
        }
    }

    var title: String {
        switch self {
        case .newTab: SyncCopy.text("menu.newTab")
        case .newWindow: SyncCopy.text("menu.newWindow")
        case .newPrivateTab: SyncCopy.text("menu.newPrivateTab")
        case .search: SyncCopy.text("menu.searchCommands")
        case .closeTab: SyncCopy.text("menu.closeTab")
        case .reopenClosedTab: SyncCopy.text("menu.reopenClosedTab")
        case .settings: SyncCopy.text("menu.settings")
        case .findInPage: SyncCopy.text("menu.findInPage")
        case .reload: SyncCopy.text("menu.reload")
        case .back: SyncCopy.text("pill.back")
        case .forward: SyncCopy.text("pill.forward")
        case .zoomIn: SyncCopy.text("menu.zoomIn")
        case .zoomOut: SyncCopy.text("menu.zoomOut")
        case .actualSize: SyncCopy.text("menu.actualSize")
        case .showHistory: SyncCopy.text("menu.showHistory")
        case .showFavorites: SyncCopy.text("menu.showFavorites")
        case .nextTab: SyncCopy.text("menu.nextTab")
        case .previousTab: SyncCopy.text("menu.previousTab")
        case .tab(let number): SyncCopy.text("menu.tabOrGroup", ["number": "\(number)"])
        case .lastTab: SyncCopy.text("menu.lastTabOrGroup")
        case .focusNextPane: SyncCopy.text("menu.focusNextPane")
        case .focusPreviousPane: SyncCopy.text("menu.focusPreviousPane")
        case .toggleGlance: SyncCopy.text("menu.toggleGlance")
        case .addFavorite: SyncCopy.text("menu.addFavorite")
        }
    }

    /// A focused page gets a shortcut first (`PageKeys`), except the ones Blanc
    /// keeps: ⌘L, ⌘T, ⌘N, ⌘W and their ⇧ forms, as desktop keeps them.
    var pageFirst: Bool {
        switch self {
        case .newTab, .newWindow, .newPrivateTab, .search, .closeTab, .reopenClosedTab: false
        default: true
        }
    }

    @MainActor func isEnabled(_ manager: TabsManager?) -> Bool {
        switch self {
        case .closeTab, .findInPage, .reload: manager?.activeTab != nil
        case .back: manager?.activeTab?.canGoBack == true
        case .forward: manager?.activeTab?.canGoForward == true
        case .focusNextPane, .focusPreviousPane: manager?.activeSplit != nil
        case .toggleGlance: manager?.canToggleGlance == true
        case .addFavorite: manager?.activeTab.map { !$0.isPrivate && TabsManager.canFavorite($0.currentURL) } == true
        default: true
        }
    }

    /// What the command does, once no page has kept the key.
    @MainActor func run(_ manager: TabsManager) {
        switch self {
        case .newTab: manager.createTab()
        case .newWindow: manager.services.openNewWindow()
        case .newPrivateTab: manager.createTab(isPrivate: true)
        case .search: manager.isPalettePresented = true
        case .closeTab: if let id = manager.activeTabId { manager.closeTab(id) }
        case .reopenClosedTab: manager.reopenLast()
        case .settings: manager.showSettings()
        case .findInPage: manager.presentFind()
        case .reload: manager.activeTab?.reload()
        case .back: manager.activeTab?.goBack()
        case .forward: manager.activeTab?.goForward()
        case .zoomIn: manager.zoomActive(step: 1)
        case .zoomOut: manager.zoomActive(step: -1)
        case .actualSize: manager.zoomActive(step: 0)
        case .showHistory: manager.createTab(url: URL(string: "blanc://history/")!)
        case .showFavorites: manager.createTab(url: URL(string: "blanc://bookmarks/")!)
        case .nextTab: manager.cycleTab(by: 1)
        case .previousTab: manager.cycleTab(by: -1)
        case .tab(let number): manager.selectTab(number: number)
        case .lastTab: manager.selectTab(number: 9)
        case .focusNextPane: manager.focusPane(by: 1)
        case .focusPreviousPane: manager.focusPane(by: -1)
        case .toggleGlance: manager.toggleGlance()
        case .addFavorite: if let tab = manager.activeTab { manager.toggleFavorite(tab) }
        }
    }
}

struct BrowserCommands: Commands {
    /// The focused window's tabs.
    @FocusedValue(\.tabsManager) private var manager: TabsManager?

    var body: some Commands {
        CommandGroup(replacing: .newItem) {
            item(.newTab)
            if UIApplication.shared.supportsMultipleScenes { item(.newWindow) }
            item(.newPrivateTab)
            item(.search)
            Divider()
            item(.closeTab)
            item(.reopenClosedTab)
        }
        CommandGroup(replacing: .appSettings) { item(.settings) }
        CommandGroup(after: .pasteboard) {
            Divider()
            item(.findInPage)
        }
        CommandMenu(SyncCopy.text("menu.view")) {
            item(.reload)
            item(.back)
            item(.forward)
            Divider()
            item(.zoomIn)
            item(.zoomOut)
            item(.actualSize)
            Divider()
            item(.showHistory)
            item(.showFavorites)
        }
        CommandMenu(SyncCopy.text("menu.tabs")) {
            item(.nextTab)
            item(.previousTab)
            Divider()
            ForEach(1..<9) { item(.tab($0)) }
            item(.lastTab)
            Divider()
            item(.focusNextPane)
            item(.focusPreviousPane)
            item(.toggleGlance)
            Divider()
            item(.addFavorite)
        }
    }

    private func item(_ command: BrowserCommand) -> some View {
        let shortcut = command.shortcut
        return Button(command.title) { perform(command) }
            .keyboardShortcut(shortcut.key, modifiers: shortcut.modifiers)
            .disabled(!command.isEnabled(manager))
    }

    private func perform(_ command: BrowserCommand) {
        guard let manager else { return }
        guard command.pageFirst else { return command.run(manager) }
        let shortcut = command.shortcut
        PageKeys.offer(shortcut.pageKey, shift: shortcut.shift, option: shortcut.option, to: manager.activeTab) { command.run(manager) }
    }
}
