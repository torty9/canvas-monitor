# Easel's look: the rules that still bind

The stylesheets are the reference for every value. This page holds what cannot be read off them.

## The shared block

`foundation.css` stands, whole and unchanged, at the top of `extension-only/pages/dashboard.css`
and of `pages/todo.css`: tokens, the ambient field, the focus ring, buttons, the switch, and the
answers to the reader's settings. Change it in all three files at once. A test compares them
byte for byte, so a change made in one stylesheet alone fails.

The style tests also expect:

- The light values stand before the first dark media query and the dark ones after it, under
  their own names, in the tests' spelling (`#fff`, `#000`).
- Exactly one line of `todo.css` starts with `:focus-visible {`. A further focus rule is more
  specific than that.
- No comment contains `url(` or `@import`: the tests search comments too. `todo.css` has no
  `url(`, and `dashboard.css` has it only for drawn SVG data (the select's chevron).

## Design rules

- **Two layers.** What the student came to read (lists, cards, grades, prose, forms) is solid.
  Only what floats above it is glass: the bar, the toast, the bars of a sheet, and small panels
  that take the whole attention.
- **Glass has to earn its blur.** `backdrop-filter` only where content can pass behind. A control
  that rests on the page is clear glass: fill, rim, and shadow, no filter.
- **No glass on glass.** What lies on glass is a fill, a lens, or plain marks.
- **Large surfaces are opaque.** The large sheet and the chat are `--surface`: a translucent
  reading surface cannot hold 4.5:1 for the green, red, and link colours on its tiles.
- **One tinted button per context**, such as Ask Easel in the bar or Send in the chat. A second
  emphasis is colour in the words (`.btn.tint`).
- **No coloured words on regular glass** (the capsule and the toast): `--text`, or `--on-glass-2`
  for secondary words. Links fail on it.
- **Tinted glass is never lightened** under its label: white on `--accent` has little to spare.
- **The ambient field stays faint:** never below luminance 0.76 in light or above 0.03 in dark,
  so text that stands on the page keeps 4.5:1.
- **Shapes nest.** Inner radius = outer radius − the gap. From a 12px gap on, the inner shape
  takes its own step of the radius scale.
- **No SVG filters and no refraction.** Tried, and invisible on a glass that can carry words.

## Text sizes

- **Text is in `rem`**, also in the `font` shorthand, so that it follows the font size a student sets
  in Chrome (Settings, Appearance). 1rem is that size, 16px unless it was changed: 13px is `.8125rem`,
  14px `.875rem`, 15px `.9375rem`, 17px `1.0625rem`, 20px `1.25rem`, 22px `1.375rem`. A test
  refuses a text size in px. `html` gets no font size of its own.
- **Media queries, spaces, radii, and icons stay in px.** At Large and Very large (20px and 24px)
  there is more text in the same window, so what holds text grows with it: `min-height` and never
  `height` where a line can break, and `rem` for a width that text has to fit in or line up with (the
  column of dates, the number of a step).
- **Look at 20px and 24px too**, at 1280, 900, 390, and 320 wide: nothing cut off, nothing over
  something else, and no page wider than its window.

## Rules that keep glass working

- Never put `opacity` below 1, `filter`, `mask`, `clip-path`, `mix-blend-mode`, or `will-change`
  on an ancestor of a glass surface: it then blurs nothing. So do not fade `.tour` itself in,
  and put nothing made of glass inside `#app`.
- A glass element lies over other content (fixed, sticky, or absolute).
- Never animate `backdrop-filter`, `filter`, a blur radius, or `mask`.
- No `contain: paint` and no `content-visibility` on anything with a shadow, or on the row a sheet
  gives the keyboard back to.
- Keep `--t-morph` at .5s or less: the tour measures the bar again 600 ms after a step.
- Press and slide use the `scale` and `translate` properties, so they do not fight a `transform`
  used for placement.

## The reader's settings

Less transparency, more contrast, less motion, and forced colours are each answered in the
foundation, by changing tokens. A component built from tokens needs nothing more. Forced colours
also need a line wherever a surface was told apart by its shadow, and a second sign for every
selected or checked state.
