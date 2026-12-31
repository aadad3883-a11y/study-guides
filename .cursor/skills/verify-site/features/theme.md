# Theme

The finance guide lets a reader switch light and dark themes with the top-bar button.

## Sub-features

- `theme-toggle` flips `html[data-theme]` between `light` and `dark`.
- `theme-render` changes the body background so both modes actually paint.

## How to get to it (user POV)

- Open the finance guide from the hub.
- Choose the `#theme` button (`🌙 Dark` / `☀ Light`).

## Driving it with Playwright

Preconditions:

- Finance guide is open.
- `#theme` is present.

- **Read start theme.** Record `html` `data-theme` and `body` background.
- **Toggle once.** Click `#theme`. `data-theme` and background both change. Screenshot `theme-<mode>.png`.
- **Toggle back.** Click `#theme` again. Both values restore. Screenshot the restored mode.
- **Proof.** Both screenshots exist and the two backgrounds differ.

## Gotchas

- The button label changes with the theme; click `#theme`, not the label text.
- AI Agent Mastery also has `#theme`; this recipe uses the finance guide because the hub task names it.
