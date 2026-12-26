const $ = id => document.getElementById(id);

chrome.storage.local.get(['serverUrl', 'apiKey']).then(({ serverUrl = '', apiKey = '' }) => {
  $('url').value = serverUrl;
  $('key').value = apiKey;
});

$('save').onclick = async () => {
  const serverUrl = $('url').value.trim().replace(/\/$/, '');
  const apiKey = $('key').value.trim();
  const out = $('out');
  if (!/^https:\/\//.test(serverUrl) && !/^http:\/\/localhost/.test(serverUrl)) {
    out.className = 'err'; out.textContent = 'The server URL must start with https:// (or http://localhost for testing).'; return;
  }
  // Ask for access to the server's origin so the extension can call it.
  try { await chrome.permissions.request({ origins: [new URL(serverUrl).origin + '/*'] }); } catch (_) {}
  await chrome.storage.local.set({ serverUrl, apiKey });
  out.className = ''; out.textContent = 'Testing…';
  chrome.runtime.sendMessage({ type: 'api', method: 'GET', path: '/api/status' }, r => {
    if (r && r.ok) {
      out.className = 'ok';
      out.textContent = `Connected. Next step in your GPT: ${r.data.onboardingStep.replace(/_/g, ' ')}.`;
      chrome.runtime.sendMessage({ type: 'ping' });
    } else {
      out.className = 'err';
      out.textContent = `Could not connect: ${r ? r.error : 'no response'}`;
    }
  });
};
