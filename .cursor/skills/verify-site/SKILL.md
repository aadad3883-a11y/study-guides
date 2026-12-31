---
name: verify-site
description: Use when changing Study Guides pages, the calendar app, the service worker, or any other site file and you need to prove the local PWA still works before calling the work done.
---

# Verify Study Guides

Drive the real static PWA locally: serve a decoded copy, open it in headless Chrome, exercise hub, guides, theme, and calendar, then check cache bumps and secrets. Do not claim a site change is done without a passing run.

## Launch

From the repo root:

```bash
npm install
node .cursor/skills/verify-site/verify-site.mjs
```

The helper stages a temp site under `.cursor/skills/verify-site/.run/site` (PNG icons decoded from `assets-src/*.b64`, matching the Pages build), starts `python3 -m http.server` on a free `127.0.0.1` port, writes the pid to `.cursor/skills/verify-site/.run/server.pid`, and tears that server down when the run ends. Ready means `GET /index.html` returns 200.

Two runs must not share a port; the helper picks a free port. Never drive a server this run did not start.

## Doctor

```bash
node .cursor/skills/verify-site/verify-site.mjs doctor
```

Read-only: pid still alive, hub and `/my-calendar-2027/` return HTTP 200. Run this first whenever a drive looks wrong. Doctor still launches and then cleans up its own server.

## Drive

The default command is the full proof. It:

1. Visits `/`, every `a.card` guide linked from the hub, and `/my-calendar-2027/?month=1` at 1920 and 390 widths.
2. Fails on HTTP >= 400, console errors, page errors, broken same-origin links, zero hub cards, zero guide sections/steps/skills, or zero calendar days.
3. Clicks hub → finance guide → `#theme` (both `data-theme` values and body background must change) → `#pwa-all-guides`, then the other guides back to the hub, then calendar `#next` / `#prev`.
4. Writes screenshots to `artifacts/verify-site/`.
5. If any content file changed versus `origin/main` (override with `VERIFY_BASE`), requires `sw.js` `CACHE` (`study-guides-vN`) to change too. Calendar file changes also require a `my-calendar-2027/sw.js` bump.
6. Scans changed files for secret-like strings and reports only `file:line`.

Feature recipes: [features/README.md](features/README.md).

## Evidence

Proof is a `RESULT: PASS` line, exit code 0, and screenshots still present under `artifacts/verify-site/` after cleanup. Exercise the user path (clicks and navigation), not internal setters. Empty or 0-item pages fail.

## Cleanup

The helper kills only the pid it wrote, then deletes the staged site. It never deletes `artifacts/verify-site/`. If a run is interrupted: `kill "$(cat .cursor/skills/verify-site/.run/server.pid)"` and remove `.cursor/skills/verify-site/.run/`.

## Helpers

`.cursor/skills/verify-site/verify-site.mjs` is the only harness. Full run: `node .cursor/skills/verify-site/verify-site.mjs`. Doctor: add `doctor`.
