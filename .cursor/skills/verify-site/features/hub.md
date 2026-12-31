# Hub

The hub is the Study Guides home page: a heading, an offline badge, and one card per guide, including `reframe-guide.html`.

## Sub-features

- `hub-load` renders the Study Guides heading and at least one guide card.
- `hub-links` sends each card to a local guide HTML file that returns HTTP 200.

## How to get to it (user POV)

- Open `/` or `/index.html`.
- Use a guide's All Guides / back control to return here.

## Driving it with Playwright

Preconditions:

- The verification server is healthy at the launched base URL.
- `index.html` still lists guide cards as `a.card`.

- **Open hub.** Go to `/`. The `h1` reads `Study Guides` and `a.card` count is at least 1.
- **Follow cards.** Collect each `a.card` href and open it. Each response is HTTP 200 and the guide is not empty.
- **Proof.** Screenshot `artifacts/verify-site/desktop-hub.png` and `artifacts/verify-site/mobile-hub.png`.

## Gotchas

- Icons are stored as base64 in `assets-src/`. Serving the raw repo 404s `icon-192.png`; the helper must decode them first.
- Zero cards is a failure, even if the heading rendered.
