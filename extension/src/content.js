// Runs on LinkedIn, Indeed and NaukriGulf pages.
// - Captures job listings from search results and job pages.
// - Fills application forms with saved answers. It NEVER clicks Submit,
//   Next, Review or Apply: you check the form and submit it yourself.
(() => {
  if (window.__jobApplyLoaded) return;
  window.__jobApplyLoaded = true;

  const host = location.hostname;
  const SITE = host.includes('linkedin') ? 'linkedin' : host.includes('naukrigulf') ? 'naukrigulf' : host.includes('indeed') ? 'indeed' : null;
  const PLATFORM = { linkedin: 'LinkedIn', indeed: 'Indeed', naukrigulf: 'NaukriGulf' }[SITE];
  if (!SITE) return;

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
  const txt = el => (el ? (el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim() : '');
  const first = (...sels) => { for (const s of sels) { const el = $(s); if (txt(el)) return txt(el); } return ''; };
  const visible = el => !!(el && (el.offsetWidth || el.offsetHeight || el.getClientRects().length));

  const api = (method, path, body) => new Promise((resolve, reject) => {
    chrome.runtime.sendMessage({ type: 'api', method, path, body }, r => {
      if (chrome.runtime.lastError) return reject(new Error(chrome.runtime.lastError.message));
      r && r.ok ? resolve(r.data) : reject(new Error(r ? r.error : 'No response'));
    });
  });

  // ---------- toast ----------
  function toast(html, ms = 7000) {
    let box = document.getElementById('jaa-toast');
    if (!box) {
      box = document.createElement('div');
      box.id = 'jaa-toast';
      box.style.cssText = 'position:fixed;z-index:2147483647;right:16px;bottom:16px;max-width:360px;background:#111827;color:#f9fafb;font:13px/1.45 system-ui,sans-serif;padding:12px 14px;border-radius:10px;box-shadow:0 8px 24px rgba(0,0,0,.25)';
      document.documentElement.appendChild(box);
    }
    box.innerHTML = html;
    box.style.display = 'block';
    clearTimeout(box._t);
    box._t = setTimeout(() => (box.style.display = 'none'), ms);
  }
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  // ---------- sign-in detection ----------
  function signedIn() {
    if (SITE === 'linkedin') return !!$('.global-nav__me, .global-nav__me-photo, [data-control-name="nav.settings"], img.global-nav__me-photo');
    if (SITE === 'indeed') return !!$('#AccountMenu, [data-gnav-element-name="AccountMenu"], a[href*="myjobs.indeed.com"]') && !$('a[href*="/account/login"][data-gnav-element-name="SignIn"]');
    if (SITE === 'naukrigulf') return /My Naukrigulf|Logout|Applied Jobs|Recommended Jobs|View & Edit Profile/i.test((document.body.innerText || '').slice(0, 6000));
    return false;
  }
  setTimeout(() => chrome.runtime.sendMessage({ type: 'siteStatus', site: SITE, signedIn: signedIn() }), 2500);

  // ---------- job extraction ----------
  function linkedinDetail() {
    const id = new URLSearchParams(location.search).get('currentJobId') || (location.pathname.match(/\/jobs\/view\/(\d+)/) || [])[1];
    if (!id) return null;
    const title = first('.job-details-jobs-unified-top-card__job-title h1', '.jobs-unified-top-card__job-title', '.t-24.job-details-jobs-unified-top-card__job-title', 'h1');
    if (!title) return null;
    const topCard = txt($('.job-details-jobs-unified-top-card__primary-description-container, .job-details-jobs-unified-top-card__tertiary-description-container, .jobs-unified-top-card__primary-description'));
    const insight = $$('.job-details-preferences-and-skills, .job-details-jobs-unified-top-card__job-insight, .job-details-fit-level-preferences button').map(txt).join(' ');
    const salary = (insight.match(/(AED|\$|USD|€|£)[^·|]{2,40}/) || [''])[0];
    const workplace = (insight.match(/Remote|Hybrid|On-site/i) || [''])[0];
    return {
      platform: 'LinkedIn', externalId: id, url: `https://www.linkedin.com/jobs/view/${id}/`, title,
      company: first('.job-details-jobs-unified-top-card__company-name', '.jobs-unified-top-card__company-name'),
      location: topCard.split('·')[0].trim(), salary, workplace,
      description: txt($('#job-details, .jobs-description__content, .jobs-box__html-content')).slice(0, 15000),
      applyType: /easy apply/i.test(txt($('.jobs-apply-button'))) ? 'easy' : 'external',
      alreadyApplied: /Applied \d+|Application submitted/i.test(txt($('.jobs-details__main-content, .job-view-layout')).slice(0, 3000)),
    };
  }
  function linkedinList() {
    return $$('[data-occludable-job-id], [data-job-id], li.scaffold-layout__list-item').map(card => {
      const id = card.getAttribute('data-occludable-job-id') || card.getAttribute('data-job-id') || ((card.querySelector('a[href*="/jobs/view/"]') || {}).href || '').match(/view\/(\d+)/)?.[1];
      const title = txt($('.job-card-list__title, .job-card-container__link strong, a.job-card-container__link, .artdeco-entity-lockup__title', card));
      if (!id || !title) return null;
      const t = txt(card);
      return {
        platform: 'LinkedIn', externalId: id, url: `https://www.linkedin.com/jobs/view/${id}/`, title: title.replace(/ with verification$/i, ''),
        company: txt($('.artdeco-entity-lockup__subtitle, .job-card-container__primary-description', card)),
        location: txt($('.artdeco-entity-lockup__caption, .job-card-container__metadata-item', card)),
        salary: (t.match(/(AED|\$|USD|€|£)\s?[\d.,]+[KkMm]?(\s?[-–\/]\s?(AED|\$|USD|€|£)?\s?[\d.,]+[KkMm]?)?(\s?\/(yr|mo|hr))?/) || [''])[0],
        workplace: (t.match(/\((Remote|Hybrid|On-site)\)/) || [, ''])[1],
        applyType: /Easy Apply/.test(t) ? 'easy' : 'external',
        alreadyApplied: /\bApplied\b/.test(t),
      };
    }).filter(Boolean);
  }

  function indeedDetail() {
    const jk = new URLSearchParams(location.search).get('jk') || new URLSearchParams(location.search).get('vjk');
    const title = first('[data-testid="jobsearch-JobInfoHeader-title"]', 'h1.jobsearch-JobInfoHeader-title', '.jobsearch-JobInfoHeader-title');
    if (!jk || !title) return null;
    return {
      platform: 'Indeed', externalId: jk, url: `https://${host}/viewjob?jk=${jk}`, title: title.replace(/ - job post$/i, ''),
      company: first('[data-testid="inlineHeader-companyName"]', '[data-company-name]', '.jobsearch-CompanyInfoContainer a'),
      location: first('[data-testid="inlineHeader-companyLocation"]', '[data-testid="job-location"]', '.jobsearch-JobInfoHeader-subtitle div:last-child'),
      salary: first('#salaryInfoAndJobType', '[data-testid="jobsearch-OtherJobDetailsContainer"] [aria-label*="Pay"]', '.js-match-insights-provider-tvvxwd'),
      description: txt($('#jobDescriptionText')).slice(0, 15000),
      applyType: $('#indeedApplyButton, [data-testid="indeedApplyButton"], .ia-IndeedApplyButton') || /Apply with Indeed|Apply now/i.test(txt($('#jobsearch-ViewJobButtons-container, .jobsearch-IndeedApplyButton-newDesign'))) && !/company site/i.test(txt($('#jobsearch-ViewJobButtons-container'))) ? 'easy' : 'external',
      alreadyApplied: /You applied|Applied on/i.test(txt($('.jobsearch-ViewJobLayout, main')).slice(0, 2000)),
    };
  }
  function indeedList() {
    return $$('a.jcs-JobTitle[data-jk], a[data-jk]').map(a => {
      const card = a.closest('.job_seen_beacon, .cardOutline, li') || a.parentElement;
      const jk = a.getAttribute('data-jk');
      return {
        platform: 'Indeed', externalId: jk, url: `https://${host}/viewjob?jk=${jk}`, title: txt(a),
        company: txt($('[data-testid="company-name"], .companyName', card)),
        location: txt($('[data-testid="text-location"], .companyLocation', card)),
        salary: txt($('[data-testid="attribute_snippet_testid"].salary-snippet-container, .salary-snippet-container, .estimated-salary, [data-testid="attribute_snippet_testid"]', card)),
        description: txt($('.job-snippet, [data-testid="jobsnippet_footer"]', card)),
        applyType: /Easily apply/i.test(txt(card)) ? 'easy' : 'external',
      };
    }).filter(j => j.externalId && j.title);
  }

  function naukriDetail() {
    const m = location.pathname.match(/-jid-(\d+)/);
    if (!m) return null;
    const body = document.body.innerText;
    const grab = label => ((body.match(new RegExp(label + '\\s*\\n\\s*([^\\n]+)')) || [])[1] || '').trim();
    const title = first('h1', '.info-position h1', '.candidate-title');
    if (!title) return null;
    return {
      platform: 'NaukriGulf', externalId: m[1], url: location.href.split('?')[0], title,
      company: first('.info-org', 'h1 + a', 'h1 + div', '.company-name'),
      location: grab('Job Location'), salary: grab('Monthly Salary'),
      description: txt($('.job-description, .jd-description, article') || document.body).slice(0, 15000),
      applyType: /Easy Apply/i.test(body.slice(0, 4000)) ? 'easy' : 'external',
      alreadyApplied: /Applied\b/.test(txt($('.apply-btn, .apply-button, button[class*="apply"]'))),
    };
  }
  function naukriList() {
    const seen = new Set();
    return $$('a[href*="-jid-"]').map(a => {
      const id = (a.href.match(/-jid-(\d+)/) || [])[1];
      if (!id || seen.has(id)) return null;
      seen.add(id);
      const card = a.closest('.ng-box, .srp-tuple, article, li') || a.parentElement.parentElement;
      const lines = txt(card) ? card.innerText.split('\n').map(s => s.trim()).filter(Boolean) : [];
      return {
        platform: 'NaukriGulf', externalId: id, url: a.href.split('?')[0], title: txt(a) || lines[0] || '',
        company: lines[1] || '', location: (lines.find(l => /United Arab Emirates|UAE|Remote/i.test(l)) || '').replace(/^.*?Years/, '').trim(),
        description: lines.slice(2, 6).join(' '),
        applyType: /Easy Apply/i.test(txt(card)) ? 'easy' : 'external',
      };
    }).filter(j => j && j.title);
  }

  function currentJob() {
    if (SITE === 'linkedin') return linkedinDetail();
    if (SITE === 'indeed') return indeedDetail();
    return naukriDetail();
  }
  function listJobs() {
    if (SITE === 'linkedin') return linkedinList();
    if (SITE === 'indeed') return indeedList();
    return naukriList();
  }

  // Remember the Indeed job when the user goes from the job page to SmartApply.
  if (SITE === 'indeed' && /viewjob|jobs/.test(location.pathname)) {
    setTimeout(() => { const j = indeedDetail(); if (j) chrome.storage.local.set({ lastIndeedJob: { ...j, savedAt: Date.now() } }); }, 2000);
  }

  async function jobForForm() {
    const j = currentJob();
    if (j) return j;
    if (SITE === 'indeed' && host.startsWith('smartapply')) {
      const { lastIndeedJob } = await chrome.storage.local.get('lastIndeedJob');
      if (lastIndeedJob && Date.now() - lastIndeedJob.savedAt < 2 * 3600e3) return lastIndeedJob;
    }
    return null;
  }

  async function capture() {
    const list = listJobs();
    const detail = currentJob();
    const jobs = [...list];
    if (detail) {
      const i = jobs.findIndex(j => j.externalId === detail.externalId);
      if (i >= 0) jobs[i] = { ...jobs[i], ...detail }; else jobs.push(detail);
    }
    if (!jobs.length) { toast('No jobs found on this page. Open a search results page or a job page.'); return { added: [], updated: [] }; }
    const r = await api('POST', '/api/jobs', { jobs });
    const skipped = r.added.filter(a => a.status === 'skipped').length;
    toast(`<b>Captured ${jobs.length} job${jobs.length > 1 ? 's' : ''}</b><br>${r.added.length} new (${skipped} auto-skipped), ${r.updated.length} already in your queue.<br>Ask your GPT to review them.`);
    return r;
  }

  // ---------- application forms ----------
  function formRoot() {
    const dialogs = $$('.jobs-easy-apply-modal, .artdeco-modal, [role="dialog"], .modal, .ng-modal, [class*="chatbot"], [class*="Modal"]').filter(visible);
    if (dialogs.length) return dialogs[dialogs.length - 1];
    if (SITE === 'indeed' && host.startsWith('smartapply')) return $('main') || document.body;
    return null;
  }

  const SKIP_FIELD = /e-?mail|phone|mobile|first name|last name|full name|^name$|country code|city|street|address|postal|zip|password|search/i;

  function labelFor(el) {
    const byFor = el.id && document.querySelector(`label[for="${CSS.escape(el.id)}"]`);
    if (txt(byFor)) return txt(byFor);
    const aria = el.getAttribute('aria-label');
    if (aria && aria.length > 3) return aria.trim();
    const lb = el.getAttribute('aria-labelledby');
    if (lb) { const t = lb.split(' ').map(id => txt(document.getElementById(id))).join(' ').trim(); if (t) return t; }
    const wrap = el.closest('label');
    if (txt(wrap)) return txt(wrap);
    let p = el.parentElement;
    for (let i = 0; i < 4 && p; i++, p = p.parentElement) {
      const lab = p.querySelector('label, legend, .fb-dash-form-element__label, [class*="question"], [class*="label"]');
      if (lab && txt(lab) && !lab.contains(el)) return txt(lab);
    }
    return el.placeholder || el.name || '';
  }

  function cleanQ(q) { return q.replace(/\s*\*\s*$/, '').replace(/\s*Required\s*$/i, '').replace(/\s+/g, ' ').trim(); }

  function extractFields(root) {
    const fields = [];
    const radiosDone = new Set();
    for (const el of $$('input, textarea, select', root)) {
      if (!visible(el) && el.type !== 'radio') continue;
      const type = (el.type || el.tagName).toLowerCase();
      if (['hidden', 'submit', 'button', 'file', 'search', 'checkbox'].includes(type)) continue;
      if (type === 'radio') {
        if (radiosDone.has(el.name)) continue;
        radiosDone.add(el.name);
        const group = $$(`input[type="radio"][name="${CSS.escape(el.name)}"]`, root);
        const fs = el.closest('fieldset');
        const q = cleanQ(txt(fs && $('legend, [class*="title"], span', fs)) || labelFor(fs || el.parentElement.parentElement || el));
        const options = group.map(r => txt(document.querySelector(`label[for="${CSS.escape(r.id)}"]`)) || r.value);
        fields.push({ kind: 'radio', question: q, options, els: group, filled: group.some(r => r.checked) });
        continue;
      }
      const q = cleanQ(labelFor(el));
      if (!q || SKIP_FIELD.test(q)) continue;
      if (type === 'select-one' || el.tagName === 'SELECT') {
        const options = [...el.options].map(o => o.text.trim()).filter(t => t && !/^select/i.test(t));
        fields.push({ kind: 'select', question: q, options, els: [el], filled: el.selectedIndex > 0 });
      } else {
        fields.push({ kind: 'text', question: q, options: null, els: [el], filled: !!el.value });
      }
    }
    // Comboboxes / typeaheads are treated as text.
    return fields.filter(f => f.question.length > 2);
  }

  function setNativeValue(el, value) {
    const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : el.tagName === 'SELECT' ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, value);
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    el.dispatchEvent(new Event('blur', { bubbles: true }));
  }

  const norm = s => String(s || '').toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
  function pickOption(answer, options) {
    const a = norm(answer);
    const exact = options.find(o => norm(o) === a);
    if (exact) return exact;
    if (/^(yes|y|true|i am|i do|i can|i have)\b/.test(a)) return options.find(o => /^yes\b/i.test(o.trim()));
    if (/^(no|n|false|not|i am not|i do not|i cannot)\b/.test(a)) return options.find(o => /^no\b/i.test(o.trim()));
    return options.find(o => norm(o).includes(a) || (norm(o).length > 2 && a.includes(norm(o)))) || null;
  }

  function fillField(f, answer) {
    if (f.kind === 'text') {
      const el = f.els[0];
      let v = answer;
      if (el.type === 'number' || /numeric/.test(el.getAttribute('inputmode') || '')) v = (String(answer).replace(/,/g, '').match(/\d+(\.\d+)?/) || [''])[0];
      if (!v) return false;
      setNativeValue(el, v);
      return true;
    }
    const opt = pickOption(answer, f.options);
    if (!opt) return false;
    if (f.kind === 'select') {
      const el = f.els[0];
      const o = [...el.options].find(x => x.text.trim() === opt);
      if (!o) return false;
      setNativeValue(el, o.value);
      return true;
    }
    const idx = f.options.indexOf(opt);
    const r = f.els[idx];
    if (!r) return false;
    (document.querySelector(`label[for="${CSS.escape(r.id)}"]`) || r).click();
    return true;
  }

  function mark(f, color, title) {
    const target = f.kind === 'radio' ? (f.els[0].closest('fieldset') || f.els[0].parentElement.parentElement) : f.els[0];
    target.style.outline = `2px solid ${color}`;
    target.style.outlineOffset = '2px';
    target.title = title;
  }

  function untickFollow(root) {
    for (const cb of $$('input[type="checkbox"]', root)) {
      const l = txt(document.querySelector(`label[for="${CSS.escape(cb.id)}"]`));
      if (/^follow\b|job alert|email updates/i.test(l) && cb.checked) (document.querySelector(`label[for="${CSS.escape(cb.id)}"]`) || cb).click();
    }
  }

  let activeJobId = null;
  let usedAnswers = [];

  async function autofill() {
    const root = formRoot();
    if (!root) { toast('No application form is open. Click Easy Apply / Apply first, then run Autofill.'); return; }
    const fields = extractFields(root);
    untickFollow(root);
    if (!fields.length) { toast('Nothing to fill on this step. Check it and press <b>Next</b> yourself, then run Autofill again.'); return; }

    const job = await jobForForm();
    if (job && !activeJobId) {
      const r = await api('POST', '/api/jobs', { jobs: [job] });
      activeJobId = (r.added[0] || r.updated[0] || {}).id || null;
    }
    const questions = fields.map(f => ({ question: f.question, options: f.options || undefined }));
    const res = activeJobId
      ? await api('POST', `/api/jobs/${activeJobId}/questions`, { questions })
      : await api('POST', '/api/answers/match', { questions });

    let filled = 0;
    const unknown = [];
    for (const f of fields) {
      const m = res.matched.find(x => x.question === f.question);
      if (m && fillField(f, m.answer)) { filled++; mark(f, '#10b981', `Filled from saved answer: ${m.answer}`); usedAnswers.push({ question: f.question, answer: m.answer }); }
      else if (!f.filled) { unknown.push(f.question); mark(f, '#f59e0b', 'No saved answer yet. Answer it here, or ask your GPT.'); }
    }
    const list = unknown.slice(0, 6).map(q => `<li>${esc(q)}</li>`).join('');
    toast(`<b>Filled ${filled} field${filled === 1 ? '' : 's'}</b> (green).` +
      (unknown.length ? `<br>${unknown.length} need an answer (orange). They're saved for your GPT to ask you:<ul style="margin:6px 0 0 16px;padding:0">${list}</ul>` : '') +
      `<br><br>Check everything, then press <b>Next / Submit</b> yourself.`, 12000);
  }

  // Mark the job applied when the site shows its confirmation.
  const DONE = /your application (was sent|has been submitted)|application submitted|successfully applied|you have successfully applied/i;
  let reported = false;
  new MutationObserver(async () => {
    if (reported || !DONE.test(document.body.innerText.slice(0, 20000))) return;
    reported = true;
    try {
      if (!activeJobId) {
        const job = await jobForForm();
        if (!job) return;
        const r = await api('POST', '/api/jobs', { jobs: [job] });
        activeJobId = (r.added[0] || r.updated[0] || {}).id;
      }
      if (activeJobId) {
        await api('PATCH', `/api/jobs/${activeJobId}`, { status: 'applied', answersUsed: usedAnswers });
        toast('Marked as <b>applied</b> in your queue.', 4000);
      }
    } catch (e) { reported = false; }
  }).observe(document.body, { childList: true, subtree: true });

  chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    const run = async () => {
      if (msg.type === 'capture') return capture();
      if (msg.type === 'autofill') return autofill();
      if (msg.type === 'pageInfo') return { site: SITE, job: currentJob(), listCount: listJobs().length, formOpen: !!formRoot(), signedIn: signedIn() };
      if (msg.type === 'markApplied') {
        const job = await jobForForm();
        if (!job) throw new Error('Open the job page first.');
        const r = await api('POST', '/api/jobs', { jobs: [job] });
        const id = (r.added[0] || r.updated[0]).id;
        return api('PATCH', `/api/jobs/${id}`, { status: 'applied' });
      }
    };
    run().then(d => sendResponse({ ok: true, data: d }), e => { toast(esc(e.message)); sendResponse({ ok: false, error: e.message }); });
    return true;
  });
})();
