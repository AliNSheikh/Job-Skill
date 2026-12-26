// Service worker: the only place that talks to the backend, so the API key
// never reaches web pages.

const VERSION = chrome.runtime.getManifest().version;

async function settings() {
  const { serverUrl = '', apiKey = '', sites = {} } = await chrome.storage.local.get(['serverUrl', 'apiKey', 'sites']);
  return { serverUrl: serverUrl.replace(/\/$/, ''), apiKey, sites };
}

async function api(method, path, body) {
  const { serverUrl, apiKey } = await settings();
  if (!serverUrl || !apiKey) throw new Error('Open the extension options and add your server URL and API key.');
  const res = await fetch(serverUrl + path, {
    method,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Server returned ${res.status}`);
  return data;
}

async function ping() {
  const { sites } = await settings();
  try { await api('POST', '/api/extension/ping', { version: VERSION, sites }); } catch (_) { /* not configured yet */ }
}

chrome.runtime.onInstalled.addListener(() => {
  chrome.alarms.create('ping', { periodInMinutes: 30 });
  chrome.runtime.openOptionsPage();
});
chrome.runtime.onStartup.addListener(ping);
chrome.alarms.onAlarm.addListener(a => { if (a.name === 'ping') ping(); });

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  (async () => {
    if (msg.type === 'api') return api(msg.method, msg.path, msg.body);
    if (msg.type === 'siteStatus') {
      // Content scripts report whether the user looks signed in on each site.
      const { sites } = await settings();
      const next = { ...sites, [msg.site]: msg.signedIn };
      await chrome.storage.local.set({ sites: next });
      if (sites[msg.site] !== msg.signedIn) await ping();
      return { ok: true };
    }
    if (msg.type === 'ping') { await ping(); return { ok: true }; }
    throw new Error(`Unknown message ${msg.type}`);
  })().then(r => sendResponse({ ok: true, data: r }), e => sendResponse({ ok: false, error: e.message }));
  return true;
});

chrome.commands.onCommand.addListener(async command => {
  if (command !== 'autofill') return;
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab) chrome.tabs.sendMessage(tab.id, { type: 'autofill' }).catch(() => {});
});
