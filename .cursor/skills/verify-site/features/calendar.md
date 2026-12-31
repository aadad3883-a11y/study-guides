# Calendar

`/my-calendar-2027/` is a 2027 Malaysia month calendar with previous/next month controls.

## Sub-features

- `calendar-load` renders day buttons for the visible month.
- `calendar-nav` moves to the next and previous month and keeps days on screen.

## How to get to it (user POV)

- Open `/my-calendar-2027/`.
- Choose `下一个月` (`#next`) or `上一个月` (`#prev`).

## Driving it with Playwright

Preconditions:

- `data.json` loads.
- Start at `?month=1` so January is showing even if localStorage has another month.

- **Open January.** Go to `/my-calendar-2027/?month=1`. Wait for `button.day[data-date]`. Count is at least 1. `#monthTitle` contains `一月`.
- **Next month.** Click `#next`. Title changes and day count stays at least 1. Screenshot `calendar-next-month.png`.
- **Previous month.** Click `#prev`. Title returns to January.
- **Proof.** Desktop and mobile calendar screenshots plus the next-month shot.

## Gotchas

- `#prev` is disabled in January and `#next` is disabled in December; start at month 1 and go forward first.
- A failed `data.json` fetch writes an error row and zero day buttons; that is a failure.
- Day cells are `button.day[data-date]`; empty leading/trailing cells are `div.day.empty` and do not count.
