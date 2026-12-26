// HTTP API used by the custom GPT (via Actions) and the Chrome extension.
// No framework: one request handler that works on Node's http server and on
// Vercel's Node runtime.
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createStore } from './store.js';
import { scoreJob } from './scoring.js';
import { classify, matchQuestions } from './matching.js';
import { buildSearchLinks } from './searchLinks.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const STATUSES = ['new', 'approved', 'skipped', 'pending_questions', 'applied', 'closed'];
const PLATFORMS = ['LinkedIn', 'Indeed', 'NaukriGulf', 'Other'];

export function createApp(env = process.env) {
  const store = createStore(env);
  const apiKey = env.API_KEY;
  if (!apiKey) console.warn('[job-apply] API_KEY is not set: every protected request will be refused.');

  const send = (res, code, body, headers = {}) => {
    const isText = typeof body === 'string';
    res.writeHead(code, {
      'Content-Type': isText ? 'text/plain; charset=utf-8' : 'application/json',
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': 'Authorization, Content-Type, X-API-Key',
      'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
      ...headers,
    });
    res.end(isText ? body : JSON.stringify(body));
  };

  const readBody = async req => {
    if (req.body !== undefined) return typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body;
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const raw = Buffer.concat(chunks).toString('utf8');
    if (raw.length > 2_000_000) throw Object.assign(new Error('Body too large'), { status: 413 });
    return raw ? JSON.parse(raw) : {};
  };

  const authorized = req => {
    if (!apiKey) return false;
    const h = req.headers['authorization'] || '';
    const token = h.startsWith('Bearer ') ? h.slice(7) : req.headers['x-api-key'];
    if (!token) return false;
    const a = Buffer.from(String(token)), b = Buffer.from(apiKey);
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  };

  const today = () => new Date().toISOString().slice(0, 10);

  async function rescorePending() {
    const [jobs, answers] = await Promise.all([store.get('jobs'), store.get('answers')]);
    let changed = 0;
    for (const j of jobs) {
      if (j.status !== 'pending_questions' || !j.pendingQuestions?.length) continue;
      const { unknown } = matchQuestions(j.pendingQuestions, answers);
      if (!unknown.length) { j.status = 'approved'; j.pendingQuestions = []; j.note = 'All questions now answered; ready to apply'; changed++; }
      else j.pendingQuestions = unknown;
    }
    if (changed) await store.set('jobs', jobs);
    return changed;
  }

  async function onboardingStep() {
    const [profile, criteria, status] = await Promise.all([store.get('profile'), store.get('criteria'), store.get('status')]);
    if (!profile.summary && !profile.skills?.length) return 'resume';
    if (!status.extensionLastSeen) return 'connect_extension';
    const sites = status.sites || {};
    if (!sites.linkedin || !sites.indeed || !sites.naukrigulf) return 'sign_in_sites';
    if (!criteria.minSalaryAED || !criteria.fields?.length) return 'criteria';
    return 'ready';
  }

  const routes = [
    ['GET', /^\/api\/health$/, false, async () => ({ ok: true, time: new Date().toISOString() })],

    ['GET', /^\/(api\/)?openapi\.(yaml|json)$/, false, async (req) => {
      const spec = await fs.readFile(path.resolve(__dirname, '../openapi.yaml'), 'utf8');
      const host = env.PUBLIC_URL || `https://${req.headers['x-forwarded-host'] || req.headers.host}`;
      return { __text: spec.replace(/https:\/\/YOUR-SERVER-URL/g, host.replace(/\/$/, '')) };
    }],

    ['GET', /^\/api\/status$/, true, async () => {
      const [profile, criteria, answers, jobs, status] = await Promise.all(['profile', 'criteria', 'answers', 'jobs', 'status'].map(k => store.get(k)));
      const counts = Object.fromEntries(STATUSES.map(s => [s, jobs.filter(j => j.status === s).length]));
      const appliedToday = Object.fromEntries(PLATFORMS.map(p => [p, jobs.filter(j => j.platform === p && j.appliedAt?.startsWith(today())).length]));
      return {
        onboardingStep: await onboardingStep(),
        hasProfile: Boolean(profile.summary || profile.skills?.length),
        hasCriteria: Boolean(criteria.minSalaryAED),
        savedAnswers: answers.length,
        jobs: counts,
        appliedToday,
        dailyLimitPerSite: criteria.dailyLimitPerSite || 10,
        extension: { lastSeen: status.extensionLastSeen || null, version: status.extensionVersion || null, sites: status.sites || {} },
      };
    }],

    ['GET', /^\/api\/profile$/, true, async () => store.get('profile')],
    ['PUT', /^\/api\/profile$/, true, async (req) => {
      const body = await readBody(req);
      const current = await store.get('profile');
      return store.set('profile', { ...current, ...body, updatedAt: new Date().toISOString() });
    }],

    ['GET', /^\/api\/criteria$/, true, async () => store.get('criteria')],
    ['PUT', /^\/api\/criteria$/, true, async (req) => {
      const body = await readBody(req);
      const current = await store.get('criteria');
      const next = { ...current, ...body, locations: { ...(current.locations || {}), ...(body.locations || {}) }, updatedAt: new Date().toISOString() };
      return store.set('criteria', next);
    }],

    ['GET', /^\/api\/answers$/, true, async () => ({ answers: await store.get('answers') })],
    ['POST', /^\/api\/answers$/, true, async (req) => {
      const body = await readBody(req);
      const list = Array.isArray(body.answers) ? body.answers : [body];
      const answers = await store.get('answers');
      const saved = [];
      for (const { question, answer, scope } of list) {
        if (!question || answer === undefined || answer === null || String(answer).trim() === '') continue;
        const { key } = classify(question);
        const entry = { key, question, answer: String(answer), scope: scope || 'always', updatedAt: new Date().toISOString() };
        const i = answers.findIndex(a => a.key === key);
        if (i >= 0) answers[i] = entry; else answers.push(entry);
        saved.push(entry);
      }
      await store.set('answers', answers);
      const unlocked = await rescorePending();
      return { saved, unlockedJobs: unlocked, total: answers.length };
    }],
    ['DELETE', /^\/api\/answers\/(.+)$/, true, async (req, m) => {
      const key = decodeURIComponent(m[1]);
      const answers = (await store.get('answers')).filter(a => a.key !== key);
      await store.set('answers', answers);
      return { deleted: key, total: answers.length };
    }],
    ['POST', /^\/api\/answers\/match$/, true, async (req) => {
      const body = await readBody(req);
      return matchQuestions(body.questions || [], await store.get('answers'));
    }],

    ['GET', /^\/api\/jobs$/, true, async (req) => {
      const url = new URL(req.url, 'http://x');
      const status = url.searchParams.get('status');
      const platform = url.searchParams.get('platform');
      const limit = Math.min(200, parseInt(url.searchParams.get('limit') || '50', 10));
      let jobs = await store.get('jobs');
      if (status) jobs = jobs.filter(j => status.split(',').includes(j.status));
      if (platform) jobs = jobs.filter(j => j.platform === platform);
      jobs = [...jobs].sort((a, b) => (b.score || 0) - (a.score || 0) || String(b.createdAt).localeCompare(String(a.createdAt)));
      return { jobs: jobs.slice(0, limit).map(({ description, ...j }) => ({ ...j, descriptionPreview: (description || '').slice(0, 400) })), total: jobs.length };
    }],
    ['POST', /^\/api\/jobs$/, true, async (req) => {
      const body = await readBody(req);
      const incoming = Array.isArray(body.jobs) ? body.jobs : [body];
      const [jobs, criteria, profile] = await Promise.all([store.get('jobs'), store.get('criteria'), store.get('profile')]);
      const added = [], updated = [];
      for (const raw of incoming) {
        if (!raw.title || !raw.url) continue;
        const platform = PLATFORMS.includes(raw.platform) ? raw.platform : 'Other';
        const externalId = raw.externalId || raw.url.split('?')[0];
        const existing = jobs.find(j => j.platform === platform && j.externalId === externalId);
        const fields = {
          title: String(raw.title).slice(0, 200), company: raw.company || '', location: raw.location || '',
          salary: raw.salary || '', workplace: raw.workplace || '', description: String(raw.description || '').slice(0, 20000),
          url: raw.url, applyType: raw.applyType || 'easy', postedAt: raw.postedAt || null,
        };
        if (existing) {
          Object.assign(existing, Object.fromEntries(Object.entries(fields).filter(([, v]) => v)));
          if (raw.alreadyApplied && existing.status !== 'applied') { existing.status = 'applied'; existing.appliedAt = existing.appliedAt || new Date().toISOString(); }
          Object.assign(existing, scoreFields(existing, criteria, profile));
          updated.push({ id: existing.id, title: existing.title, company: existing.company, score: existing.score, verdict: existing.verdict, status: existing.status });
          continue;
        }
        const job = { id: crypto.randomUUID().slice(0, 8), platform, externalId, ...fields, createdAt: new Date().toISOString(), status: raw.alreadyApplied ? 'applied' : 'new', pendingQuestions: [] };
        Object.assign(job, scoreFields(job, criteria, profile));
        if (job.status === 'new' && job.verdict === 'skip') { job.status = 'skipped'; job.note = job.reasons[0]; }
        jobs.push(job);
        added.push({ id: job.id, title: job.title, company: job.company, score: job.score, verdict: job.verdict, status: job.status });
      }
      await store.set('jobs', jobs);
      return { added, updated };
    }],
    ['GET', /^\/api\/jobs\/([\w-]+)$/, true, async (req, m) => {
      const job = (await store.get('jobs')).find(j => j.id === m[1]);
      if (!job) throw Object.assign(new Error('Job not found'), { status: 404 });
      return job;
    }],
    ['PATCH', /^\/api\/jobs\/([\w-]+)$/, true, async (req, m) => {
      const body = await readBody(req);
      const jobs = await store.get('jobs');
      const job = jobs.find(j => j.id === m[1]);
      if (!job) throw Object.assign(new Error('Job not found'), { status: 404 });
      if (body.status) {
        if (!STATUSES.includes(body.status)) throw Object.assign(new Error(`status must be one of ${STATUSES.join(', ')}`), { status: 400 });
        job.status = body.status;
        if (body.status === 'applied') job.appliedAt = new Date().toISOString();
      }
      if (body.note !== undefined) job.note = body.note;
      if (body.skipReason) job.skipReason = body.skipReason;
      if (Array.isArray(body.answersUsed)) job.answersUsed = body.answersUsed;
      await store.set('jobs', jobs);
      return job;
    }],
    ['POST', /^\/api\/jobs\/([\w-]+)\/questions$/, true, async (req, m) => {
      const body = await readBody(req);
      const [jobs, answers] = await Promise.all([store.get('jobs'), store.get('answers')]);
      const job = jobs.find(j => j.id === m[1]);
      if (!job) throw Object.assign(new Error('Job not found'), { status: 404 });
      const { matched, unknown } = matchQuestions(body.questions || [], answers);
      job.pendingQuestions = unknown;
      if (unknown.length && job.status !== 'applied') job.status = 'pending_questions';
      await store.set('jobs', jobs);
      return { jobId: job.id, matched, unknown };
    }],

    ['GET', /^\/api\/pending-questions$/, true, async () => {
      const [jobs, answers] = await Promise.all([store.get('jobs'), store.get('answers')]);
      const groups = new Map();
      for (const j of jobs.filter(x => x.status === 'pending_questions')) {
        const { unknown } = matchQuestions(j.pendingQuestions || [], answers);
        for (const q of unknown) {
          const g = groups.get(q.key) || { key: q.key, question: q.question, options: q.options, variants: new Set(), jobs: [] };
          g.variants.add(q.question);
          g.jobs.push({ id: j.id, title: j.title, company: j.company, platform: j.platform, url: j.url });
          groups.set(q.key, g);
        }
      }
      const questions = [...groups.values()]
        .map(g => ({ ...g, variants: [...g.variants], unlocks: g.jobs.length }))
        .sort((a, b) => b.unlocks - a.unlocks)
        .map((g, i) => ({ number: i + 1, ...g }));
      return { questions };
    }],

    ['GET', /^\/api\/search-links$/, true, async () => {
      const [criteria, profile] = await Promise.all([store.get('criteria'), store.get('profile')]);
      return { links: buildSearchLinks(criteria, profile) };
    }],

    ['POST', /^\/api\/extension\/ping$/, true, async (req) => {
      const body = await readBody(req);
      const status = await store.get('status');
      status.extensionLastSeen = new Date().toISOString();
      status.extensionVersion = body.version || status.extensionVersion;
      status.sites = { ...(status.sites || {}), ...(body.sites || {}) };
      await store.set('status', status);
      return { ok: true, dailyLimitPerSite: (await store.get('criteria')).dailyLimitPerSite || 10 };
    }],
  ];

  function scoreFields(job, criteria, profile) {
    const r = scoreJob(job, criteria, profile);
    return { score: r.score, verdict: r.verdict, reasons: r.reasons, salaryAED: r.salary ? { min: r.salary.minAED, max: r.salary.maxAED } : null };
  }

  return async function handle(req, res) {
    try {
      if (req.method === 'OPTIONS') return send(res, 204, '');
      const pathname = new URL(req.url, 'http://x').pathname.replace(/\/$/, '') || '/';
      if (pathname === '/') return send(res, 200, 'Job Apply GPT backend is running. See /api/health and /openapi.yaml');
      for (const [method, re, needsAuth, fn] of routes) {
        const m = pathname.match(re);
        if (!m || req.method !== method) continue;
        if (needsAuth && !authorized(req)) return send(res, 401, { error: 'Missing or wrong API key' });
        const out = await fn(req, m);
        if (out && out.__text) return send(res, 200, out.__text, { 'Content-Type': 'text/yaml; charset=utf-8' });
        return send(res, 200, out);
      }
      return send(res, 404, { error: 'Not found' });
    } catch (err) {
      const status = err.status || (err instanceof SyntaxError ? 400 : 500);
      if (status === 500) console.error(err);
      return send(res, status, { error: err.message || 'Server error' });
    }
  };
}
