# Reframe guide

`reframe-guide.html` is the expert-vocabulary guide “Your bot team, in expert words”: 12 ranked term cards, neighbouring fields, blind spots, and a rewritten description.

## Sub-features

- `reframe-open` loads the guide from the hub with 12 non-empty term cards.
- `reframe-theme` toggles light and dark with `#theme` and changes the body background.
- `reframe-hub` returns to the hub through the All Guides / back control.

## How to get to it (user POV)

- Choose the hub card that opens `./reframe-guide.html`.
- Direct-open `reframe-guide.html`.
- Choose `#theme` to switch charcoal dark mode and light mode.
- Choose `← All Guides` (`#pwa-all-guides`) or `← All Study Guides` (`a.back`) to return to the hub.

## Driving it with Playwright

Preconditions:

- Hub cards include `a.card[href="./reframe-guide.html"]`.
- Term cards use `article.term` and each card has visible text.

- **Open from hub.** Click `a.card[href="./reframe-guide.html"]`. URL contains `reframe-guide.html`. `article.term` count is exactly 12. Each card’s text length is at least 20.
- **Theme.** Record `html` `data-theme` and `body` background. Click `#theme`. Both values change. Click again and both restore.
- **Return.** Click `#pwa-all-guides` or `a.back`. Hub `a.card` count is at least 1.
- **Proof.** Screenshots `desktop-reframe-guide.png` and `mobile-reframe-guide.png`, plus theme shots of the reframe guide.

## Gotchas

- Zero term cards, or fewer than 12, is a failure even if the heading rendered.
- Dark mode uses the charcoal palette (`#18191B` background, `#E0BC78` accent). The toggle is `#theme`, not the button label.
- External example links are expected; same-origin links must still resolve, including the hub link.
