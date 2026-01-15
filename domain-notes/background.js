// Background service worker for Domain Notes

// Open side panel when extension icon is clicked
chrome.action.onClicked.addListener((tab) => {
  chrome.sidePanel.open({ windowId: tab.windowId });
});

// Enable side panel on all pages
chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });

// Send current URL to side panel when tab changes
chrome.tabs.onActivated.addListener(async (activeInfo) => {
  try {
    const tab = await chrome.tabs.get(activeInfo.tabId);
    if (tab.url) {
      broadcastUrl(tab.url);
    }
  } catch (e) {
    // Tab might not exist or URL might not be accessible
  }
});

// Send current URL when tab URL changes
chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (changeInfo.url && tab.active) {
    broadcastUrl(changeInfo.url);
  }
});

// Handle messages from side panel
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === 'GET_CURRENT_URL') {
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      if (tabs[0]?.url) {
        sendResponse({ url: tabs[0].url });
      } else {
        sendResponse({ url: null });
      }
    });
    return true; // Keep channel open for async response
  }
  
  if (message.type === 'OPEN_URL') {
    chrome.tabs.create({ url: message.url });
    sendResponse({ success: true });
    return true;
  }
});

function broadcastUrl(url) {
  chrome.runtime.sendMessage({ type: 'URL_CHANGED', url }).catch(() => {
    // Side panel might not be open
  });
}
