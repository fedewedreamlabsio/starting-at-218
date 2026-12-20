// Restrict storage before content scripts run. The trusted panel also sets
// this on open, so a cold service worker never blocks the first read.
chrome.storage.local.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' }).catch(console.error);
chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(console.error);
