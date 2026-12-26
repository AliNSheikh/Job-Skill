# Job Apply Assistant: a custom GPT with a Chrome autofill extension

A ChatGPT custom GPT that helps you apply to jobs on **LinkedIn, Indeed and NaukriGulf**.

- **First launch:**
  - It reads your CV and suggests the job titles that fit.
  - It walks you through connecting the Chrome extension and signing in to each site.
  - It interviews you about your criteria: salary, locations, remote work, level, notice period and so on.
- **Every day:**
  - It gives you search links for each site.
  - It reviews the jobs you capture and approves the good ones.
  - It shows the approved jobs as cards.
- **Applying:** you open a job, click the site's Apply button and press **Alt+Shift+F**. The extension fills every question it has a saved answer for. You check the form and press **Submit**.
- **Learning:** questions it can't answer are collected across jobs and asked once in the GPT. Your answers are saved, so the same question is answered automatically next time, however it's worded.

> **Why you still press Submit:** LinkedIn, Indeed and NaukriGulf don't let outside apps submit applications for job seekers. Fully automated applying is against their terms, and LinkedIn restricts accounts for it. This project keeps a human click at the end. It also never sees your passwords: you sign in to the sites yourself in Chrome.

```
ChatGPT (custom GPT) ──Actions──▶  Backend API  ◀──── Chrome extension ────▶ LinkedIn / Indeed / NaukriGulf
  CV analysis, interview,          profile, criteria,    capture jobs, autofill,
  job review, questions            answers, job queue    detect "applied"
```

## Repository layout

| Path | What it is |
|---|---|
| `server/` | Node.js backend (no framework). Stores your profile, criteria, saved answers and job queue. Scores jobs and matches questions to saved answers. |
| `server/openapi.yaml` | The Actions schema for the GPT. It's also served at `/openapi.yaml` with your server URL filled in. |
| `extension/` | Chrome extension (Manifest V3). Load it unpacked. |
| `gpt/instructions.md` | Paste into the GPT's **Instructions** box. |
| `gpt/playbook.md` | Upload as a **Knowledge** file. |
| `gpt/conversation-starters.md` | Conversation starters for the GPT. |

## Setup

### 1. Deploy the backend

You need a public **HTTPS** URL, because GPT Actions only call HTTPS servers. Pick one:

**A. Vercel + Neon Postgres (free tiers)**
1. Create a free Postgres database at [neon.tech](https://neon.tech) and copy its connection string.
2. Import this GitHub repo in Vercel and set **Root Directory** to `server`.
3. Add these environment variables:
   - `API_KEY`: a long random string. To make one, run `openssl rand -hex 32`.
   - `DATABASE_URL`: the Neon connection string.
4. Deploy. Check `https://YOUR-APP.vercel.app/api/health`.

**B. Any VPS, Render or Railway (Docker)**
```bash
cd server
docker build -t job-apply-gpt .
docker run -d -p 8787:8787 -e API_KEY=change-me -v $PWD/data:/app/data job-apply-gpt
```
Put HTTPS in front of it (Caddy, Cloudflare Tunnel or the host's own). Without `DATABASE_URL`, data is kept in `data/db.json`. Keep that folder on a persistent volume.

**C. Local, for trying it out**
```bash
cd server && npm install && API_KEY=dev-key npm start
```
To give ChatGPT a temporary HTTPS URL, expose it with `cloudflared tunnel --url http://localhost:8787`.

### 2. Create the custom GPT

1. In ChatGPT, open **Explore GPTs → Create → Configure**.
2. Set the **Name** to Job Apply Assistant.
3. **Instructions:** paste `gpt/instructions.md`.
4. **Knowledge:** upload `gpt/playbook.md`.
5. **Conversation starters:** copy them from `gpt/conversation-starters.md`.
6. **Capabilities:** turn on *Code Interpreter & Data Analysis* so it can read PDF and DOCX CVs.
7. **Actions:**
   1. Click **Create new action → Import from URL** and enter `https://YOUR-SERVER/openapi.yaml`.
   2. Set **Authentication** to *API Key*, **Auth Type** to *Bearer*, and paste your `API_KEY`.
   3. Add a privacy policy URL. Any page explaining that the data is stored on your server is enough.
8. Save it. Keep it set to **Only me** unless you add multi-user auth (see Limits).

### 3. Install the extension

1. Open `chrome://extensions` and turn on **Developer mode**.
2. Click **Load unpacked** and choose the `extension/` folder.
3. On the Settings page, enter the server URL and the same `API_KEY`, then click **Save and test**.
4. Sign in to LinkedIn, Indeed and NaukriGulf in that Chrome, and open each site once. The GPT will see that you're connected.

### 4. Use it

Open the GPT and say **"Set me up – here's my CV."**

## How answers are matched

`server/src/matching.js` reduces every question to a key:
- **Known categories:** e.g. `expected_salary`, `notice_period`, `visa_status`, `current_salary`, `start_immediately`, `based_in_uae`, `english`, `arabic`.
- **Years of experience:** `years_total` for total experience. Domain-specific questions get their own key, e.g. `years_in:estate_real`, so your total years never answer "years in real estate".
- **Everything else:** normalized text, with a strict fuzzy match.

"What are your salary expectations?" and "Desired monthly pay?" both reuse your saved expected salary. For radio buttons and dropdowns, the extension picks the option that best fits the saved answer. Contact fields (name, email, phone, address) are never touched, because each site fills them from your profile.

## Job scoring

`server/src/scoring.js`:
- parses salaries (AED, USD, EUR, GBP and more; hourly, monthly or yearly) into AED per month
- checks UAE vs remote-abroad, including "must reside in the US" restrictions
- matches titles to your fields, looks for skills, and checks seniority and required years
- flags fee scams and AI-training gigs

Jobs that fail a hard rule are auto-skipped with a reason. The rest go to the GPT for review.

## API

Protected endpoints need `Authorization: Bearer <API_KEY>`. The full schema is in `server/openapi.yaml`.

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/status` | Onboarding step, counts, extension and sign-in status |
| GET/PUT | `/api/profile` | CV analysis |
| GET/PUT | `/api/criteria` | Search and apply criteria |
| GET/POST | `/api/answers` | Saved answers (POST upserts by meaning) |
| POST | `/api/answers/match` | Which questions are answered and which are unknown |
| GET/POST | `/api/jobs` | Job queue (POST scores and dedupes) |
| GET/PATCH | `/api/jobs/{id}` | One job; change its status |
| POST | `/api/jobs/{id}/questions` | Extension reports a form's questions |
| GET | `/api/pending-questions` | Unknown questions merged across jobs |
| GET | `/api/search-links` | Search URLs per site |
| POST | `/api/extension/ping` | Extension heartbeat and sign-in status |

Run the tests with `cd server && npm test`.

## Limits and next steps

- **One user per deployment.** Each person deploys their own backend and API key. To publish the GPT for many people, you'd need to replace the API key with OAuth (GPT Actions support it) and key every record by user.
- **Site layouts change.** The extension reads each site's pages using CSS selectors in `extension/src/content.js`. If capturing or autofill stops working after a site redesign, update the selectors there.
- **NaukriGulf** often asks for visa status and current salary in a pop-up. Those jobs wait for your answers.
- The extension never presses Next, Review, Submit or Apply. That's deliberate.

## Privacy

Your CV summary, answers and job list are stored only on the server you deploy. Passwords are never collected: you sign in to each site yourself. To delete everything, delete the database (or `data/db.json`).
