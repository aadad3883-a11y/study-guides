# Study Guides verification map

This directory is the maintained source for verifying Study Guides. Read this index, then the matching feature file.

## Baseline preconditions

- Launch with `node .cursor/skills/verify-site/verify-site.mjs` from the repo root.
- The helper serves a decoded copy at `http://127.0.0.1:<free-port>/`.
- Run doctor via `node .cursor/skills/verify-site/verify-site.mjs doctor` when a drive looks off.
- Never drive an instance that was not started by this verification run.
- Calendar checks use `?month=1` so January 2027 is the starting month.

## Driving conventions

- Prefer IDs and roles already in the pages: `a.card`, `#theme`, `#pwa-all-guides`, `a.back`, `#next`, `#prev`, `button.day[data-date]`.
- Treat helper commands as literal.
- Restore nothing in the product; the helper uses a disposable staged site.
- Keep proof artifacts in `artifacts/verify-site/`.

## Proof and skip reporting

- Capture the click and the resulting URL or `data-theme` / month title, plus a screenshot.
- Report an unreachable path with the selector used and the unmet precondition.
- Do not treat a skipped guide as verified because another guide loaded.

## Feature entry contract

Each feature file uses exactly four H2 sections: `Sub-features`, `How to get to it (user POV)`, `Driving it with Playwright`, and `Gotchas`.

## Features

- [Hub](./hub.md) covers the Study Guides card grid and outbound guide links.
- [Guides](./guides.md) covers each linked guide page and returning to the hub.
- [Reframe](./reframe.md) covers the expert-vocabulary reframe guide: 12 term cards, theme toggle, and hub link.
- [Theme](./theme.md) covers light and dark rendering on the finance guide.
- [Calendar](./calendar.md) covers `/my-calendar-2027/` month view and month navigation.
