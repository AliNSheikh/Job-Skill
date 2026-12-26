const $ = id => document.getElementById(id);
const msg = t => ($('msg').textContent = t || '');

function bg(message) {
  return new Promise((resolve, reject) => chrome.runtime.sendMessage(message, r => (r && r.ok ? resolve(r.data) : reject(new Error(r ? r.error : 'No response')))));
}

async function tab() {
  const [t] = await chrome.tabs.query({ active: true, currentWindow: true });
  return t;
}

function toTab(t, message) {
  return new Promise((resolve, reject) => chrome.tabs.sendMessage(t.id, message, r => {
    if (chrome.runtime.lastError) return reject(new Error('This page is not a supported job site, or it needs a reload.'));
    r && r.ok ? resolve(r.data) : reject(new Error(r ? r.error : 'No response'));
  }));
}

async function init() {
  $('opts').onclick = () => chrome.runtime.openOptionsPage();
  try {
    const s = await bg({ type: 'api', method: 'GET', path: '/api/status' });
    $('conn').textContent = 'Connected to your server';
    const j = s.jobs || {};
    $('counts').textContent = `${j.approved || 0} ready · ${j.pending_questions || 0} waiting · ${j.applied || 0} applied`;
    bg({ type: 'ping' }).catch(() => {});
  } catch (e) {
    $('conn').textContent = 'Not connected';
    msg(e.message);
  }

  const t = await tab();
  let info = null;
  try { info = await toTab(t, { type: 'pageInfo' }); } catch (_) {}
  if (!info) {
    for (const id of ['capture', 'autofill', 'applied']) $(id).disabled = true;
    return;
  }
  const site = { linkedin: 'LinkedIn', indeed: 'Indeed', naukrigulf: 'NaukriGulf' }[info.site];
  $('page').innerHTML = `<b>${site}</b>${info.signedIn ? '' : ' · <span style="color:#b45309">not signed in?</span>'}<small>${info.job ? info.job.title + ' · ' + (info.job.company || '') : info.listCount + ' listings on this page'}</small>`;
  $('autofill').disabled = !info.formOpen;
  if (!info.formOpen) $('autofill').querySelector('small').textContent = 'Click the site\'s Apply button first';
  $('applied').disabled = !info.job;

  $('capture').onclick = async () => { msg('Capturing…'); try { const r = await toTab(t, { type: 'capture' }); msg(`Added ${r.added.length}, updated ${r.updated.length}.`); } catch (e) { msg(e.message); } };
  $('autofill').onclick = async () => { msg('Filling…'); try { await toTab(t, { type: 'autofill' }); window.close(); } catch (e) { msg(e.message); } };
  $('applied').onclick = async () => { try { await toTab(t, { type: 'markApplied' }); msg('Marked as applied.'); } catch (e) { msg(e.message); } };
}

init();
