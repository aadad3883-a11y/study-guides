# Guides

Each hub card opens a study guide. Finance, AI Agent Mastery, and the reframe guide have an All Guides control; the skill tree has a back link.

## Sub-features

- `guide-open` loads every hub-linked guide with visible content.
- `guide-nav` returns from a guide to a hub that still shows cards.

## How to get to it (user POV)

- Choose a card on the hub.
- Direct-open `finance-guide.html`, `ai-agent-mastery.html`, `ai-skill-tree-2027.html`, or `reframe-guide.html`.
- Choose `← All Guides` or `← All Study Guides` to go back.

## Driving it with Playwright

Preconditions:

- Hub cards are present.
- Finance guide uses `section.sec`, AI Agent Mastery uses `section.step`, skill tree uses `li.skill`, reframe guide uses `article.term`.

- **Open from hub.** Click `a.card[href="./finance-guide.html"]`. URL contains `finance-guide.html` and `section.sec` count is at least 1.
- **Return.** Click `#pwa-all-guides`. Hub `a.card` count is at least 1.
- **Other guides.** Repeat for `ai-agent-mastery.html` (`#pwa-all-guides`), `ai-skill-tree-2027.html` (`a.back`), and `reframe-guide.html` (`#pwa-all-guides`). The reframe guide must show 12 `article.term` cards.
- **Proof.** Screenshots `desktop-<slug>.png` and `mobile-<slug>.png` for each guide.

## Gotchas

- Finance guide shows one section at a time; count `section.sec` in the DOM, not only visible sections.
- Skill tree dark mode follows `prefers-color-scheme` and has no `#theme` button.
