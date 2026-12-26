// Matches application questions to saved answers.
// A question is reduced to a "key": a known category (e.g. expected_salary)
// or, for anything else, its normalized text. Keys must match exactly, with a
// fuzzy fallback only inside the same category family, so an answer never
// leaks into a different question (total years != years in real estate).

const STOP = new Set(('a an the of in on at to for and or your you do are is what how many much ' +
  'have has please kindly current currently with this that per any be will would can could').split(' '));

export function normalizeText(q) {
  return String(q || '')
    .toLowerCase()
    .replace(/\*|\(required\)|required/g, ' ')
    .replace(/[^a-z0-9\u0600-\u06ff+ ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function tokens(q) {
  return normalizeText(q).split(' ').filter(w => w && !STOP.has(w));
}

// Order matters: more specific rules first.
const RULES = [
  { key: 'current_salary', re: /(current|present|last|existing).{0,25}(salary|ctc|package|pay|compensation)|salary.{0,15}(current|present|now)/ },
  { key: 'expected_salary', re: /(expect|desired|expected|asking|salary expectation|salary requirement|target).{0,25}(salary|pay|compensation|ctc|package|rate)|salary.{0,20}(expect|looking for|require)|how much.{0,30}(salary|pay)/ },
  { key: 'salary_range_ok', re: /(comfortable|okay|ok|agree|accept).{0,40}(salary|pay|range|compensation)/ },
  { key: 'notice_period', re: /notice period|how soon.{0,20}(join|start)|when can you (join|start)|availability to (join|start)/ },
  { key: 'start_immediately', re: /(start|join).{0,15}(immediately|asap|right away)|immediate (joiner|joining|start)/ },
  { key: 'start_within_30_days', re: /(start|join).{0,25}(30 days|one month|1 month|within a month)/ },
  { key: 'visa_status', re: /visa (status|type)|residency status|what visa|type of visa|work permit status/ },
  { key: 'visa_sponsorship', re: /(require|need).{0,25}(visa )?sponsor|sponsorship/ },
  { key: 'work_authorization', re: /(legally )?(authori[sz]ed|eligible|right) to work/ },
  { key: 'nationality', re: /nationality|citizenship|which country are you (from|a citizen)/ },
  { key: 'driving_license', re: /driv(ing|er'?s?) licen[cs]e|uae licen[cs]e|own (a )?car/ },
  { key: 'based_in_uae', re: /(based|located|living|reside|residing).{0,15}(in )?(the )?(uae|dubai|emirates)|currently (in|living in) (the )?(uae|dubai)/ },
  { key: 'commute', re: /commut|relocat|willing to (travel|move)/ },
  { key: 'work_onsite', re: /(work|working).{0,20}(on.?site|from (the|our) office|in.?office|full.?time from)/ },
  { key: 'gender', re: /\bgender\b|\bsex\b/ },
  { key: 'age', re: /\bage\b|date of birth|\bdob\b/ },
  { key: 'education', re: /(bachelor|degree|diploma|master|education|qualification)/ },
  { key: 'english', re: /english/ },
  { key: 'arabic', re: /arabic/ },
  { key: 'linkedin_url', re: /linkedin (profile|url)/ },
  { key: 'portfolio_url', re: /portfolio|website url|work samples/ },
];

// "How many years of X experience" — domain-specific, keyed by domain.
const YEARS_RE = /(how many )?years?( of)?( professional| relevant| total| work)?( experience)?( do you have)?( with| in| using| as| managing| handling| of)?\s*(.*)/;

export function classify(question) {
  const n = normalizeText(question);
  if (/\byears?\b/.test(n) && /experience|worked|managing|using|handling/.test(n)) {
    const m = n.match(YEARS_RE);
    let domain = (m && m[7]) || '';
    domain = domain
      .replace(/\b(experience|do you have|currently|have|you|professional|relevant|work|in total)\b/g, ' ')
      .replace(/\s+/g, ' ').trim();
    const generic = !domain || /^(total|overall|work|professional|relevant|experience)$/.test(domain);
    return { key: generic ? 'years_total' : `years_in:${tokens(domain).sort().join('_')}`, family: 'years', normalized: n };
  }
  for (const r of RULES) if (r.re.test(n)) return { key: r.key, family: r.key, normalized: n };
  return { key: `q:${tokens(n).join('_')}`, family: 'free', normalized: n };
}

function jaccard(a, b) {
  const A = new Set(a), B = new Set(b);
  if (!A.size || !B.size) return 0;
  let inter = 0;
  for (const x of A) if (B.has(x)) inter++;
  return inter / (A.size + B.size - inter);
}

/**
 * answers: [{ key, question, answer, updatedAt }]
 * Returns { matched: [{question, answer, key, savedQuestion}], unknown: [{question, key, options}] }
 */
export function matchQuestions(questions, answers) {
  const byKey = new Map(answers.map(a => [a.key, a]));
  const matched = [];
  const unknown = [];
  for (const item of questions) {
    const q = typeof item === 'string' ? { question: item } : item;
    const c = classify(q.question);
    let hit = byKey.get(c.key);
    if (!hit && c.family === 'free') {
      const qt = tokens(q.question);
      let best = null, bestScore = 0;
      for (const a of answers) {
        if (!a.key.startsWith('q:')) continue;
        const s = jaccard(qt, tokens(a.question));
        if (s > bestScore) { best = a; bestScore = s; }
      }
      if (best && bestScore >= 0.75) hit = best;
    }
    if (hit) matched.push({ question: q.question, answer: hit.answer, key: c.key, savedQuestion: hit.question, options: q.options });
    else unknown.push({ question: q.question, key: c.key, options: q.options || null });
  }
  return { matched, unknown };
}

/** Picks the option that best fits an answer, for radios and selects. */
export function pickOption(answer, options) {
  if (!options || !options.length) return null;
  const a = normalizeText(answer);
  const yes = /^(yes|y|true|ok|sure|i am|i do|i can|i have)\b/.test(a);
  const no = /^(no|n|false|not|i am not|i do not|i can not|i cannot)\b/.test(a);
  const exact = options.find(o => normalizeText(o) === a);
  if (exact) return exact;
  if (yes) return options.find(o => /^yes\b/i.test(o.trim())) || null;
  if (no) return options.find(o => /^no\b/i.test(o.trim())) || null;
  const contains = options.find(o => normalizeText(o).includes(a) || a.includes(normalizeText(o)));
  if (contains) return contains;
  const at = tokens(answer);
  let best = null, bestScore = 0;
  for (const o of options) {
    const s = jaccard(at, tokens(o));
    if (s > bestScore) { best = o; bestScore = s; }
  }
  return bestScore >= 0.5 ? best : null;
}
