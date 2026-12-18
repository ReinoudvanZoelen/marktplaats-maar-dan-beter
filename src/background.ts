// The toolbar icon opens the settings in a sidebar: Chrome and Edge's side panel, or
// Firefox's sidebar. Browsers without one (Firefox for Android) get the page in a tab.

interface FirefoxSidebar {
  sidebarAction?: { toggle(): Promise<void> };
}

/** Set by build.mjs, so each build only holds its own browser's code. */
declare const FIREFOX_BUILD: boolean;

const firefox = (globalThis as { browser?: FirefoxSidebar }).browser;

if (!FIREFOX_BUILD && chrome.sidePanel?.setPanelBehavior) {
  void chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });
} else if (firefox?.sidebarAction) {
  // Must run straight in the click handler: Firefox only opens a sidebar on user input.
  chrome.action.onClicked.addListener(() => void firefox.sidebarAction!.toggle());
} else {
  chrome.action.onClicked.addListener(() => void chrome.runtime.openOptionsPage());
}
