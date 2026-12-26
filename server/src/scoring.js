// Scores a job against the user's criteria and explains the result.
// Pure functions, no I/O, so they are easy to test.

const UAE_PLACES = [
  'uae', 'united arab emirates', 'dubai', 'abu dhabi', 'sharjah', 'ajman',
  'ras al khaimah', 'rak', 'fujairah', 'umm al quwain', 'umm al-quwain', 'al ain',
  'jebel ali', 'business bay', 'dubai marina', 'jlt', 'difc', 'al quoz', 'deira',
];

// Approximate rates to AED. Override with criteria.fxToAED if needed.
const DEFAULT_FX = { AED: 1, USD: 3.67, EUR: 4.0, GBP: 4.7, SAR: 0.98, QAR: 1.01, INR: 0.044, PKR: 0.013, EGP: 0.075 };

const SCAM_SIGNS = [
  /registration fee/i, /processing fee/i, /pay (a|the)? ?(fee|deposit)/i, /visa fee.*(you|candidate) (pay|bear)/i,
  /whatsapp only/i, /no interview/i, /earn \$?\d+.*per day/i, /training fee/i,
];

const GIG_SIGNS = [/ai (training|trainer)/i, /data labell?ing/i, /annotation/i, /rlhf/i, /review ai (content|output)/i];

const SENIOR_TITLE = /\b(head of|director|vp|vice president|chief|cmo|principal|lead\b|team lead|manager)\b/i;

export function normalize(s) {
  return String(s || '').toLowerCase().replace(/\s+/g, ' ').trim();
}

/**
 * Parses a salary string into { min, max, currency, period, minAED, maxAED } (monthly AED).
 * Returns null when nothing usable is found.
 */
export function parseSalary(text, fx = DEFAULT_FX) {
  if (!text) return null;
  const t = String(text).replace(/,/g, '').replace(/\u2013|\u2014/g, '-');
  if (/not (provided|disclosed)|negotiable|competitive/i.test(t) && !/\d/.test(t)) return null;

  let currency = 'AED';
  if (/\$|usd/i.test(t)) currency = 'USD';
  else if (/€|eur/i.test(t)) currency = 'EUR';
  else if (/£|gbp/i.test(t)) currency = 'GBP';
  else if (/sar|riyal/i.test(t)) currency = 'SAR';
  else if (/qar/i.test(t)) currency = 'QAR';
  else if (/inr|₹|rupee/i.test(t)) currency = 'INR';

  const nums = [...t.matchAll(/(\d+(?:\.\d+)?)\s*(k)?/gi)]
    .map(m => parseFloat(m[1]) * (m[2] ? 1000 : 1))
    .filter(n => n >= 1);
  if (!nums.length) return null;

  let period = 'month';
  if (/(per|a|\/)\s*(year|annum|yr)|annual|yearly|p\.?a\.?/i.test(t)) period = 'year';
  else if (/(per|an|\/)\s*(hour|hr)|hourly/i.test(t)) period = 'hour';
  else if (/(per|a|\/)\s*(week|wk)|weekly/i.test(t)) period = 'week';
  else if (/(per|a|\/)\s*day|daily/i.test(t)) period = 'day';

  // Ignore obviously bogus placeholders like "AED 1 - AED 10 per month".
  const min = Math.min(...nums.slice(0, 2));
  const max = Math.max(...nums.slice(0, 2));
  const perMonth = { month: 1, year: 1 / 12, hour: 173, week: 4.33, day: 21.7 }[period];
  const rate = (fx && fx[currency]) || DEFAULT_FX[currency] || 1;
  const minAED = Math.round(min * perMonth * rate);
  const maxAED = Math.round(max * perMonth * rate);
  if (maxAED < 100) return null; // placeholder values
  return { min, max, currency, period, minAED, maxAED };
}

export function isUAE(location) {
  const l = normalize(location);
  return UAE_PLACES.some(p => l.includes(p));
}

export function isRemote(job) {
  const s = normalize(`${job.location} ${job.workplace || ''} ${job.title}`);
  return /\bremote\b|work from home|wfh|anywhere/.test(s);
}

/**
 * Returns { score 0-100, verdict: 'apply'|'review'|'skip', reasons[], salary }.
 * Hard rules (salary below minimum, wrong location, excluded) produce 'skip'.
 */
export function scoreJob(job, criteria = {}, profile = {}) {
  const reasons = [];
  const skip = [];
  let score = 50;

  const text = normalize(`${job.title} ${job.description || ''}`);
  const title = normalize(job.title);

  // Fields / target roles
  const fields = (criteria.fields || profile.targetRoles || []).map(normalize).filter(Boolean);
  if (fields.length) {
    const hit = fields.find(f => title.includes(f) || f.split(' ').every(w => title.includes(w)));
    const bodyHit = fields.find(f => text.includes(f));
    if (hit) { score += 25; reasons.push(`Title matches "${hit}"`); }
    else if (bodyHit) { score += 8; reasons.push(`Description mentions "${bodyHit}"`); }
    else { score -= 25; reasons.push('Title is outside your target fields'); }
  }

  // Excluded keywords
  for (const ex of (criteria.excludeKeywords || []).map(normalize).filter(Boolean)) {
    if (title.includes(ex)) skip.push(`Excluded keyword "${ex}" in title`);
  }

  // Seniority
  if (criteria.seniority && criteria.seniority !== 'any' && SENIOR_TITLE.test(job.title || '')) {
    const allowed = normalize(criteria.seniority);
    if (!/senior|lead|manager/.test(allowed)) {
      score -= 20; reasons.push('Title looks more senior than you asked for');
    }
  }

  // Skills overlap
  const skills = (profile.skills || []).map(normalize).filter(s => s.length > 2);
  const matched = skills.filter(s => text.includes(s));
  if (matched.length) {
    score += Math.min(15, matched.length * 3);
    reasons.push(`Skills mentioned: ${matched.slice(0, 5).join(', ')}`);
  }

  // Location
  const remote = isRemote(job);
  const inUAE = isUAE(job.location);
  const loc = criteria.locations || {};
  const allowUAE = loc.uae !== false;
  const allowRemoteAbroad = loc.remoteAbroad !== false;
  const emirates = (loc.emirates || []).map(normalize);
  if (inUAE && !remote) {
    if (!allowUAE) skip.push('UAE on-site roles are turned off');
    else if (emirates.length && !emirates.some(e => normalize(job.location).includes(e))) {
      skip.push(`Location ${job.location} is not in your emirates (${emirates.join(', ')})`);
    } else reasons.push(`In the UAE (${job.location})`);
  } else if (remote) {
    if (!inUAE && !allowRemoteAbroad) skip.push('Remote roles abroad are turned off');
    else reasons.push(inUAE ? 'Remote, UAE-based' : `Remote (${job.location || 'abroad'})`);
    if (/(must|only).{0,30}(reside|resident|based|located) in (the )?(us|usa|united states|uk|eu|europe|canada)/i.test(job.description || '')) {
      skip.push('Remote role is limited to residents of another country');
    }
  } else if (job.location) {
    skip.push(`Location ${job.location} is outside the UAE and not remote`);
  }

  // Salary
  const salary = parseSalary(job.salary, criteria.fxToAED);
  const minAED = Number(criteria.minSalaryAED) || 0;
  if (salary) {
    if (minAED && salary.maxAED < minAED) skip.push(`Salary tops out at ~${salary.maxAED} AED/month, below your ${minAED} minimum`);
    else if (minAED && salary.minAED >= minAED) { score += 10; reasons.push(`Salary ~${salary.minAED}-${salary.maxAED} AED/month`); }
    else reasons.push(`Salary ~${salary.minAED}-${salary.maxAED} AED/month`);
  } else {
    reasons.push('Salary not disclosed');
  }

  // Experience required vs. profile
  const yrs = Number(profile.yearsExperience) || 0;
  const reqMatch = (job.description || '').match(/(\d{1,2})\s*\+?\s*(?:-|to)?\s*(\d{1,2})?\s*\+?\s*years?/i);
  if (reqMatch && yrs) {
    const req = parseInt(reqMatch[1], 10);
    if (req > yrs + 2) { score -= 20; reasons.push(`Asks for ${req}+ years; you have ${yrs}`); }
  }

  // Scams and gigs
  if (SCAM_SIGNS.some(r => r.test(job.description || ''))) skip.push('Looks like a scam (asks for fees or similar)');
  if (GIG_SIGNS.some(r => r.test(text))) skip.push('AI-training or data-labelling gig, not a job');

  // External apply
  if (job.applyType === 'external' && criteria.skipExternal !== false) {
    score -= 10; reasons.push('Applies on an external company site');
  }

  score = Math.max(0, Math.min(100, score));
  const verdict = skip.length ? 'skip' : score >= 65 ? 'apply' : 'review';
  return { score: skip.length ? Math.min(score, 30) : score, verdict, reasons: [...skip, ...reasons], salary };
}
