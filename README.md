# Job Apply Agent: a ChatGPT (and Claude) skill

A skill that **takes control of a browser** to apply to jobs for you on **LinkedIn, Indeed and NaukriGulf**. It needs no API keys, server or extension.

- **First use:**
  - It asks for your CV, analyses it and suggests the roles that fit.
  - It opens each site and asks you to sign in. You type your password in the browser's secure box, and it never sees it.
  - It asks a few short rounds of questions: roles, locations, remote work, minimum and expected salary, notice period, visa status and so on.
- **Each run:**
  - It searches each site and checks every job against your criteria.
  - It opens Easy Apply, fills every step and submits.
  - It reports the applications as a grid of cards.
- **Learning:** questions it can't answer truthfully, such as visa status or current salary, are collected and asked once at the end. Your answers are saved to your **job profile**, the waiting jobs are applied to, and the same questions are answered automatically next time.

## Install in ChatGPT

You need a paid ChatGPT plan with **ChatGPT Work** and its cloud browser. Signing in to websites in the cloud browser is available on Plus and Pro.

1. Download `job-apply-agent.zip` from this repo (click it, then **Download raw file**), or zip the `job-apply-agent/` folder yourself. The folder name must stay `job-apply-agent`.
2. In ChatGPT, open **Plugins → Skills → Add → Upload from your computer** and choose the zip.
3. Start a **Work** task and type: `@job-apply-agent set me up`. Attach your CV.

Tip: create a **Project** called "Job search" and keep your `job-profile.md` in it, so every run has it.

## Install in Claude

Upload the same zip under **Settings → Capabilities → Skills**. Claude uses Claude in Chrome as the browser.

## Use

| You say | It does |
|---|---|
| `@job-apply-agent set me up` + CV | CV analysis, site sign-ins, criteria interview, then gives you `job-profile.md` |
| `@job-apply-agent apply` + profile | One full run on all three sites, reported as cards |
| `1: Employment visa, 2: 6000 AED` | Saves the answers, updates your profile and applies to the jobs that were waiting |
| "Change my minimum salary to 6,000" | Updates the profile |

## How it stays safe
- It never types passwords: you sign in through the browser's secure sign-in.
- It never invents facts about you. Unknown questions wait for your answer.
- It uses only Easy Apply flows and respects a per-site daily limit (default 10).
- It skips scams, fee requests and AI-training gigs.
- It unticks "follow company" and job-alert boxes.

> Automated applying may go against these sites' terms, and heavy use can get an account restricted. Keep the daily limit modest and check the reports.

## Files

```
job-apply-agent/
  SKILL.md                  main instructions
  references/onboarding.md  CV analysis and criteria interview
  references/sites.md       how to search and apply on each site
  references/answers.md     answering questions and collecting unknown ones
  templates/job-profile.md  your profile, criteria and answer bank
```

The earlier API, extension and custom GPT version is on the `api-version` branch.
