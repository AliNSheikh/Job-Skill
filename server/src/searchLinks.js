// Builds search URLs for each job site from the user's criteria.
// The user opens them in Chrome, and the extension captures the results.

const enc = encodeURIComponent;

export function buildSearchLinks(criteria = {}, profile = {}) {
  const fields = (criteria.fields && criteria.fields.length ? criteria.fields : profile.targetRoles || ['digital marketing']).slice(0, 8);
  const loc = criteria.locations || {};
  const links = [];
  const recency = criteria.postedWithinDays || 1;
  const tpr = `r${Math.round(recency * 86400)}`;

  for (const f of fields) {
    if (loc.uae !== false) {
      links.push({ platform: 'LinkedIn', query: f, scope: 'UAE', url: `https://www.linkedin.com/jobs/search/?keywords=${enc(f)}&location=${enc('United Arab Emirates')}&f_AL=true&f_TPR=${tpr}&sortBy=DD` });
      links.push({ platform: 'Indeed', query: f, scope: 'UAE', url: `https://ae.indeed.com/jobs?q=${enc(f)}&l=${enc('United Arab Emirates')}&sort=date&fromage=${Math.max(1, Math.ceil(recency))}` });
      const slug = f.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
      links.push({ platform: 'NaukriGulf', query: f, scope: 'UAE', url: `https://www.naukrigulf.com/${slug}-jobs-in-uae?sort=date` });
    }
    if (loc.remoteAbroad !== false) {
      links.push({ platform: 'LinkedIn', query: f, scope: 'Remote (worldwide)', url: `https://www.linkedin.com/jobs/search/?keywords=${enc(f)}&location=Worldwide&f_WT=2&f_AL=true&f_TPR=${tpr}&sortBy=DD` });
      links.push({ platform: 'Indeed', query: f, scope: 'Remote', url: `https://www.indeed.com/jobs?q=${enc(f)}&l=Remote&sort=date&fromage=${Math.max(1, Math.ceil(recency))}` });
    }
  }
  return links;
}
