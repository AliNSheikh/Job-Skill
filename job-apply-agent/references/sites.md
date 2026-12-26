# Site playbooks

General rules:
- Work in one tab per site.
- After each click, wait for the page to settle, and look before you act.
- Sites change their layouts, so go by the visible labels, not exact positions.

## LinkedIn

- **Applied list:** https://www.linkedin.com/jobs-tracker/?stage=applied
- **Search:**
  - Location in the user's country: `https://www.linkedin.com/jobs/search/?keywords={title}&location={Country}&f_AL=true&f_TPR=r86400&sortBy=DD`. Here `f_AL=true` means Easy Apply only and `f_TPR=r86400` means the last 24 hours.
  - Remote anywhere: add `&f_WT=2` and set `location=Worldwide`.
  - Search one title at a time, or join titles with OR.
- **Reading results:** each card shows title, company, location, any salary, and "Applied" if already applied to. Click a card to open its details on the right. Ignore results under "We found more results…": they fall outside the filters.
- **Applying:**
  1. Click **Easy Apply**.
  2. Contact info is pre-filled. Check it and click **Next**.
  3. **Resume:** keep the selected one. If none is selected, pick the most recent. Click **Next**.
  4. **Additional questions:** fill them from the answer bank.
  5. **Review:** untick **Follow {company}**.
  6. Click **Submit application**.
- **Success:** "Your application was sent to {company}". Dismiss the "update your profile" prompt with **Not now**.
- **Leaving without submitting:** click ✕, then choose **Save** to keep the draft. Choose **Discard** if the job is one to skip.

## Indeed

- **Applied list:** https://myjobs.indeed.com/applied
- **Search:**
  - In the user's country, use the country site, e.g. `https://ae.indeed.com/jobs?q={title}&l={Country}&sort=date&fromage=1`.
  - For remote roles, use `https://www.indeed.com/jobs?q={title}&l=Remote&sort=date&fromage=1`.
- **Job page:**
  - Check the pay line. "Pay information not provided" counts as not disclosed.
  - Apply only if the button says **Apply with Indeed** or **Apply now** without "on company site".
- **Applying (smartapply.indeed.com):**
  1. **Location:** keep the pre-filled country and click **Continue**.
  2. **Resume:** keep the saved CV and click **Continue**.
  3. **Employer questions:** fill them from the answer bank, then click **Continue**.
  4. **Review:** make sure "Get email updates…" is **off**.
  5. Click **Submit your application**.
- **Success:** "Your application has been submitted!"
- Indeed sometimes shows a reCAPTCHA. If it asks you to solve something, stop on Indeed and report it.

## NaukriGulf

- **Applied list:** the "Applied Jobs" link on the home page (https://www.naukrigulf.com/mnj/userProfile/whtma).
- **Search:** `https://www.naukrigulf.com/{title-with-dashes}-jobs-in-{country, e.g. uae}?sort=date`. Open each job: the page shows **Experience**, **Monthly Salary**, **Job Location**, **Nationality** and **Gender**.
- **Skip** a job when its Nationality or Gender line excludes the user. Use the profile's nationality if it has one, otherwise skip only clear mismatches.
- **Applying:**
  1. Click **Easy Apply**.
  2. If an "updated profile" pop-up appears, click **Skip And Apply**. This doesn't change the profile.
  3. If a questions pop-up appears (visa status, current salary and so on), fill it from the answer bank and click **Submit & Apply**. If any answer is missing, click **Cancel** and add the job to Pending.
- **Success:** "You have successfully applied to '{title}'".

## Choosing jobs (all sites)

Apply only when **all** of these are true:
- **Title:** fits one of the profile's fields.
- **Level:** reachable. The years it asks for are at most about 2 more than the user has, and it isn't a manager, lead or head-of role unless the profile allows those.
- **Location:** allowed. A remote role abroad must not be limited to residents of another country.
- **Salary:** at or above the minimum when a salary is posted. Convert currencies and periods to monthly in the user's currency. A range qualifies if its top end meets the minimum. An undisclosed salary is OK.
- **Legitimacy:** no fee requests, no "WhatsApp only" contact, and not an AI-training or data-labelling gig.
- **Not already applied to.**
