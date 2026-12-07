# Review of the build against SPEC.md §11

Reviewed: `extension-only/pages/dashboard.css` and `todo.css` as they stand in the working tree (uncommitted), on the real extension, in Chrome for Testing 153.

**How.** Three ways, and each finding says which:
- **Driven**: `review-drive.js` (beside `shots.js`, built on its first 279 lines) copies the extension from the working tree, connects the stand-in Canvas, turns AI on, and measures in the live pages over the DevTools protocol: computed styles, box metrics, per-frame samples of transitions, real Tab presses, touch and media emulation, and pixel samples of its own screenshots. Run it as `PART=A,B node review-drive.js review` (parts A to M; about 20 to 100 s each). Results are in `review/results-*.json`, its pictures in `review/`.
- **Pictures**: all 88 in `after/` and the 16 AI states in `after-ai1/`, `after-ai2/`, looked at as contact sheets (`review/sheets/s01.png` … `s17.png`, made by `tools/sheet.js`), with close-ups cut by `tools/crop.js`; `before/` beside them for layout.
- **Read**: the two stylesheets and the scripts that draw the markup.

Nothing in the repo was edited. `npm test` was run once (392 of 392). Every browser was stopped by its PID.

**Verdict in one line:** two must-fix defects, both small; after them this is at the bar. See the end.

---

## 1. §11, item by item

| | Result | How it was checked |
|---|---|---|
| **T1** tests pass unchanged | **pass** | `npm test`: 392 pass, 0 fail. |
| **T2** only the two stylesheets changed | **pass** | `git status --short`: `dashboard.css`, `todo.css` (and the untracked `docs/icon-options/` that was there before). |
| **T3** both tops are the foundation, byte for byte | **pass** today; **must be re-pasted** after F-1 | `tools/review-t3.js`: 311 of 311 non-empty lines identical in both files. Tokens set after it: only `--btn-*` and the scoped `--text-2` (plus one `--text`, harmless). |
| **T4** no new url, import or file | **pass** | counted: 1 / 0 / 0 `url(` in dashboard / todo / syllabus; no import; `will-change` nowhere. |
| **M1** 0 backdrop surfaces at the top, 1 scrolled | **pass** | Driven, part A: computed `backdrop-filter` of every element and pseudo-element, 7 widths × light/dark: none at the top, `div.pill::before` only when scrolled. Settings, Privacy, Syllabus: none at 5 widths × 2 schemes (part J). |
| **M2** no glass in glass | **pass** | Driven: with the sheet open the list is `pill::before`, `sheet-head`, `sheet-foot` (and the toast when raised); Add item: `pill::before`, `dialog.sheet.narrow`; tour: `tour-card`; erase: `#erase-ask`. None is inside another. |
| **M3** one tinted button per context | **pass** | Driven + read. Bar: Ask Easel; sheet: Open in Canvas (Copy prompt is drawn as tint: computed `rgba(0,113,227,.1)` / link colour, see deviations); Add item: Add; tour: Next; chat: Send; first screen: Connect; erase: Erase everything. With AI off the bar has none, and the chat shows only "Turn on AI" (its composer is not drawn; `l-ai-off-chat.png`). |
| **M4** no coloured text on regular glass | **pass** | Driven: toast text and its button `rgb(29,29,31)`; scrolled bar buttons get `color: var(--text)`; counts are folded whenever the tabs are on the capsule. |
| **M5** content is opaque | **pass** | Driven: `.card` and chat `rgb(255,255,255)`, chat `backdrop-filter: none`; large sheet solid. Pictures in both schemes. |
| **M6** ambient field, no grey band | **pass** | Pictures `02`, `03`, `04-classes-scrolled`, `11`, `12`, `13`, both schemes and widths. |
| **S1** concentric examples | **pass** | Driven, part C: capsule 44 with 4px padding; track 36 with 3px; lens 30; glyph 28 at 8/8, circle when scrolled; toast 44, button 32 inset 6/6; `.need .targets` 12px with 4px, `.target` 8px; chat 28px, composer padding 10, field 36 with 18px, Send 36; cards 20px, grade tiles 12px. |
| **S2** bar 60, capsule 44, no height change | **pass** from 361px up | Driven, part A: 60/44 top and scrolled at 1280 to 400. At 360: 52/40, as §5.23 sets. With a coarse pointer: 74/58, six more than the spec says (D-4). |
| **S3** folded button is a 36px circle, icon centred | **pass** | Driven: all four 36.0×36.0 scrolled, icon off centre by 0.0. |
| **L1** nothing under 4.5 | **pass** | Driven, part I, real pixels: the glass in the capsule's padding sampled at every 83px of scroll through To Do, Classes and Updates. Light: luminance 0.556 to 0.891, worst `--text` 9.72, `--on-glass-2` 6.32. Dark: 0.018 to 0.042, 10.49 and 6.78. Ambient extremes on the real page equal the lab's: `#ece2f3` (text-2 4.77, link 4.72) and `#02172d` (link 6.38). The lab tools still pass (the tokens are unchanged). |
| **L2** labels read over a dot, a red date, a big title | **pass** | The same run covers them (every row, heading and class card passes under the capsule in it); close-ups `sheets/s13.png`. |
| **L3** control edges 3:1 | **pass** | Read + pictures: switch, inputs and the off chip keep the `--edge` ring they had before. Not re-measured. |
| **A1** one lens slides; lifts when held; follows the fold | **pass** (slide), lift **not driven** | Driven, part D, every frame: `left` 3 → 40 (60 ms) → 95 (109 ms) → 157 (209 ms) → 167.2 → settles 165.1; overshoot 2.2px of 162 (1.4%). The lift is a `:active` rule, present as in the lab; a held pointer was not simulated. |
| **A2** change done in 500 ms; tour lands on the tabs | **pass** | Driven: pill 1040 → 479px, glass opacity 0 → 1, settled at 489 ms; heights constant. Tour step 2: hole equals the tabs' box ±6px (`d-tour-step2.png`). |
| **A3** press goes in at once, comes back with a small overshoot | **not verified by capture** | The rules are the lab's (read). A press was not sampled frame by frame. |
| **A4** nothing animates a filter | **pass** | Driven: no rule in either sheet has `filter` or `all` in a transition, no keyframes touch one. |
| **R1** reduced transparency | **pass** | Driven, part M: no filtered surface at all (capsule, sheet bars), ambient `none`, capsule `rgb(236,236,238)`. Pictures `*.reduced-transparency.png`. |
| **R2** more contrast | **pass** | Driven: capsule opaque white with a 1px `#48484a` edge, cards the same, `--text-2` `#48484a`. Pictures `*.contrast-more.png`. |
| **R3** reduced motion | **pass** | Driven, part E: lens at its end at the first sample (55 ms), bar settled at 13 ms. |
| **R4** forced colours | **fail in Settings**, pass on the dashboard | Driven, part K. Settings: every `.btn` computes `border: 0`, the switch keeps its authored green (F-1). Dashboard: correct, thanks to the engineer's repeat of the rules. |
| **R5** focus ring everywhere, tab order as today | **fail** | Rings: present on every stop (2px `--focus`, offset 2) on the capsule (`sheets/s17.png`), in the sheet, in Settings. Nothing in the sheet is ever hidden under a bar, also with all three parts open (17 stops, part L). **But the sheet itself is now a tab stop** (D-1). |
| **W1** widths | **pass** | Driven, part A and J: 1280, 900, 760, 560, 430, 400, 360 × top/scrolled × light/dark, To Do and Classes: horizontal overflow 0, nothing past the window, no two bar items touching (smallest gap 1px at 360, as specified). Settings, Privacy, Syllabus the same at 5 widths. Pictures `review/w-*.png`. |
| **W2** touch | **pass** | Driven, part H, touch emulation (`pointer: coarse` confirmed): no control under 44px in both directions on the dashboard, in the sheet, in Settings, at 1280 and 390; capsule radius still full. |
| **P1, P2, P3** performance | **not verifiable here** | Headless Chrome on an M5 paces frames whatever the page does. Needs a real, slow machine or a throttled DevTools session, as §11 P3 describes. The structure the budget rests on is verified (M1, A4, no `will-change`, no filtered backdrop). |

§10 step 6, the scrolling sheet (driven, parts F, G, L):
- long assignment: dialog `display: block`, `overflow-y: auto`, content 991 in 776; head sticky at the top, foot sticky at the bottom, body not a scroller; **pass**
- a sheet that fits (window 1300 high): 840 high for 840 of content, foot flush with its end, not a scroller, not a tab stop; **pass**
- focus on opening: the title, at 52px, below nothing; **pass**
- Tab to controls near the foot: scrolled into view above it every time; **pass**
- toast inside: sticky, centred, 12px above the foot, adds nothing to the scroll height (991 before and after), also when scrolled to the end; **pass** (with a finger it sits 4px above the foot: D-3)
- Add item: thick glass, head static and not glass, focus in the first field, Add the one tinted button; **pass**
- **the dialog is a tab stop: fail (D-1)**

---

## 2. The three things the builders asked about

### 2.1 The foundation's forced-colours order: a real bug, mine

The foundation put `.btn { border: 1px solid ButtonText }` and the switch's system colours in its section 2, before its own `.btn { … border: 0 }` and `.switch .track { … }` in sections 5 and 6. Same weight, so the later ones win. Measured on Settings in forced colours: `.top .btn` and every card button `border: 0px none`; the switch track `rgb(36, 138, 61)` instead of `Highlight`.

Fixed in `liquid-glass/foundation.css` (the copy the files were built from is kept as `review/foundation.before-review.css`): those seven rules are now the foundation's last section, "7. Forced colours: buttons and the switch". Verified by running the real extension with the corrected foundation swapped into a throwaway copy (`FOUNDATION=… PART=M`): Settings buttons `1px solid`, switch `Highlight` with a `HighlightText` thumb; dashboard unchanged. `tools/check-foundation.js` passes. Two smaller corrections ride along (F-2, F-3). What to re-paste is under F-1.

### 2.2 The deviations: all accepted

| Deviation | Ruling |
|---|---|
| `.sheet-actions .btn.primary` (Copy prompt) drawn as tint | **Accept.** It is what M3 asks for; the markup could not say it. |
| Forced-colours borders on `.empty`, `.point`, `.setup`, the inputs, `details.disclose`, `.need .targets` | **Accept.** The spec's list was too short; add the tiles of D-6 too. |
| 44px for `.pill .btn`, `.sheet-head .btn.icon`, `.chat-form .send`, `.top .btn`, `dialog .actions .btn`, `.toast button` under a coarse pointer | **Accept.** Measured: nothing is under 44 now. One consequence to trim: D-4. |
| `.skip` parked at `top: -100px` | **Accept.** The capsule shadow reaches 44px; −60 left it in view. |
| Hover edge on `.pick` cards | **Accept.** It is §4.3's rule for a card that is a button. |

### 2.3 "Scrolled, but no `scrolled` class": harness timing, not the stylesheet

- Not reproduced in 68 tries on the new stylesheet (part B and B2): 30 scrolls on one page (waits of 30 and 250 ms), 8 after a fresh navigation as `shots.js` does it, and 30 more at 390 with phone emulation, with no settling time at all, and with `render()` or `load(true)` called in the same turn as the scroll. Every time: `scrollY` 400, class present.
- In every one of the first 30 the page's own `scroll` listener received exactly one event per `scrollTo`, `document.scrollingElement` was the root, and the tab was `visible`.
- Nothing in the new stylesheet changes what scrolls: `html` and `body` have no overflow, height or position rule; the only new scroll container is an open `dialog.sheet`, and a dialog's scrolling never reaches the window's handler. The class is set in one place (`onScroll`), from `window.scrollY` alone, so a missing class needs a scroll without a scroll event, which no style can cause.
- The last full run (`after/`) recorded no such note.

So: make the script wait for what it wants instead of sleeping, in `shots.js` screen 03: replace the `scrollTo(400)` + check with `await page.eval('(window.scrollTo(0, 400), 1)'); await page.until("document.documentElement.classList.contains('scrolled')", 25); await sleep(SETTLE);`.

---

## 3. Defects

Counts: **2 must fix** (1 dashboard, 1 foundation) · **4 should fix** (2 dashboard, 2 foundation) · **4 polish** (3 dashboard, 1 both files).

### 3.1 dashboard.css

**D-1 · must fix · the sheet is a tab stop, with a ring around the whole sheet**
- Shows: `review/l-dialog-is-a-stop.png` (`sheets/s14.png`, top left). Tab order measured: … Mark done → (browser) → **`dialog.sheet`, outline solid 2px** → Open in Canvas. With today's stylesheet in the same run (`OLDCSS=1 PART=F`): … Mark done → (browser) → Open in Canvas.
- Why: the dialog is now the scroll container, and Chrome makes a scroll container reachable by Tab. It does not happen when the sheet fits without scrolling (part G).
- This breaks the owner's rule that the order of focusable elements does not change, so it is a must.
- **Fix A (recommended; one attribute, outside the stylesheets, so it needs the owner's yes):** in `assignment-panel.js` line 353 and `dashboard.js` line 1143, give the dialog `tabindex: '-1'`:
  `h('dialog', { class: 'sheet', tabindex: '-1', 'aria-labelledby': titleId }, …` and `h('dialog', { class: 'sheet narrow', tabindex: '-1', 'aria-labelledby': 'add-title' })`.
  Verified by setting the attribute in the live page (`TABFIX=1 PART=F`): the order is today's again; opening focus, scrolling and the toast are unaffected. Run `npm test` after it.
- **Fix B (stylesheet only; gives up the glass bars):** the sheet goes back to today's structure. Replace in dashboard.css:
  ```css
  dialog.sheet[open] { display: flex; flex-direction: column; overflow: hidden; animation: sheet-in var(--t-sheet) var(--spring); }
  .sheet-head { display: flex; align-items: flex-start; gap: 16px; padding: 20px 20px 16px 24px; border-bottom: 1px solid var(--sep); flex: none; }
  .sheet-body { padding: 20px 24px 24px; overflow-y: auto; overscroll-behavior: contain; }
  .sheet-foot { flex: none; display: flex; flex-wrap: wrap; justify-content: flex-end; align-items: center; gap: 8px; padding: 12px 20px; border-top: 1px solid var(--sep); }
  .sheet .toast { position: absolute; bottom: 72px; }
  ```
  and delete: `scroll-padding`, `scrollbar-width`, `scrollbar-color` on the dialog; `position`, `top`/`bottom`, `z-index`, `background`, both `backdrop-filter` lines and `box-shadow` on `.sheet-head` and `.sheet-foot`; the `.sheet.narrow .sheet-head` override except its `padding-bottom`; `@keyframes toast-in-sheet` and the rest of the `.sheet .toast` rule; `.sheet-head, .sheet-foot` from the forced-colours border list. Not built or tested by me.

**D-2 · should fix · on the capsule, a focused button's ring touches the capsule's edge; a focused tab's ring runs over its neighbour**
- Shows: `sheets/s17.png`, lower pair (ring 36 + 2·2 + 2·2 = 44 = the capsule's height) and upper pair (the ring around Classes crosses the To Do lens).
- Fix, after the `.pill .btn:active` rule:
  ```css
  .tabs button:focus-visible, .scrolled .pill .btn:focus-visible { outline-offset: 0; }
  ```

**D-3 · should fix · with a finger, the toast in a sheet sits 4px above the foot and adds 12px of scrolling**
- Measured (part L, touch, 390): toast 56 high, foot 68, gap 4 (it is 12 with a mouse); its `margin-top: -44px` no longer equals its height.
- Fix, inside `@media (pointer: coarse)`:
  ```css
  .sheet .toast { bottom: 80px; margin-top: -56px; }
  ```

**D-4 · polish · with a finger the capsule is 58px, not the 52 the spec gives**
- Measured (part H): bar 74, capsule 58: 44px tabs inside a track with 3px of padding.
- Fix, inside `@media (pointer: coarse)`, after the 44px list (a tab stays at least 44 wide, so W2 holds):
  ```css
  .tabs button { min-height: 38px; }
  ```

**D-5 · polish · the dark sheet has lost its top highlight**
- Shows: `after/06-sheet.dark.1280.png`: one hairline (`#303132`), then flat `#1d1d1e`; the sticky head covers the sheet's own inset rim. Add item and the chat still have theirs.
- Fix, replacing the `box-shadow` of `.sheet-head`:
  ```css
  .sheet-head { box-shadow: var(--sheet-rim), 0 .5px 0 var(--sep); border-radius: var(--r-xl) var(--r-xl) 0 0; }
  ```
  and add `border-radius: 0;` to the existing `.sheet.narrow .sheet-head` override (it already sets `box-shadow: none`).

**D-6 · polish · in forced colours the filled tiles have no edge, so a sheet's facts float**
- Shows: `after/06-sheet.light.1280.forced-colors.png` (Due / Points / Submit as / Status with nothing around them; the same for the syllabus passage and the callout).
- Fix, in the forced-colours block:
  ```css
  .fact, .found, .gtile, .files, .callout, .banner { border: 1px solid CanvasText; }
  ```

### 3.2 todo.css

No defect of its own. Its one failure (R4) is the foundation's and goes away with F-1; nothing else needs to change in the file. Optional, with D-7 below.

### 3.3 foundation.css (already corrected in `liquid-glass/foundation.css`; re-paste into both files)

**F-1 · must fix · forced colours: buttons have no line, the switch keeps its own colours** (§2.1)
- Re-paste: in **both** stylesheets, replace everything from the first line down to and including the line `.switch input:disabled + .track { opacity: .45; }` with the whole of the corrected `foundation.css` (keep each file's own indent habit; T3 compares trimmed lines).
- Then, in dashboard.css only, delete from its forced-colours block the comment that begins "The foundation's own answers, said again here" (line 1069) and the seven rules under it (`.btn` … `.switch input:checked + .track::after`): the foundation says them once now, in the right place.
- Check: `node tools/review-t3.js` (both tops identical), `npm test`, and `PART=M node review-drive.js review`, which should then report `1px solid` for Settings' buttons.

**F-2 · should fix · a switched-off button still answers the pointer**
- Read: `.btn:hover` and `.btn:active` also match a disabled button, so it darkens under the pointer; and `.btn.primary:disabled { --btn-bg-hover: var(--accent) }` outweighs `.btn.gpt`, so a busy "Continue with ChatGPT" turns blue on hover. Not photographed (it needs a hover on a disabled control); it follows from the cascade.
- In the corrected foundation: that rule is gone, and after `.btn:disabled` stands
  `.btn:disabled:hover, .btn:disabled:active { background-color: var(--btn-bg); }`.

**F-3 · should fix · "Continue with ChatGPT" carries the tinted button's shade**
- Read: the button is `btn primary big gpt`; `.btn.primary`'s `background-image` (a 14% darkening downwards) stays on it, which greys the lower half of the white dark-mode button.
- In the corrected foundation: `.btn.gpt` ends with `background-image: none;`.

**D-7 · polish · both files · the page behind a dialog shows through sharply in forced colours, and a little busily in light**
- Shows: `06-sheet.light.1280.forced-colors.png` (no dim at all: a forced background keeps its alpha and loses its colour) and `06-sheet.light.1280.png` (letters of headings beside the sheet, now unblurred).
- Fix for forced colours, in each file's forced-colours block: `dialog::backdrop { forced-color-adjust: none; background: rgba(0, 0, 0, .6); }` (dashboard.css: `dialog.sheet::backdrop`).
- The light case is taste, not a defect: if wanted, `--backdrop: rgba(0, 0, 0, .4)` in the light token block, then re-take the two legibility pictures and re-run `tools/measure.js` (thick glass was measured behind 32%).

---

## 4. As the owner of the design

Looked for: anything flat that should not be, clipped rims or shadows, dark or 390 weaker than light 1280, recipes that landed wrong on the real markup.

- **The bar and capsule** are the lab's, on the real page, at every width (`sheets/s01`, `s04`, `s05`, `s13`). Rims are whole; nothing is clipped; the lens sits right with and without counts.
- **Dark is not the weaker scheme.** The capsule, the toast and the thick dialogs read better in dark than in light (`s13`, `s09`). The one thing dark lost is D-5.
- **390** holds: three round controls and the tab track at the top, one capsule when scrolled, the sheet with a wrapped head and a full-width Mark done (`s04` to `s06`). Chips passing right under the capsule are only partly dissolved there; acceptable, the capsule is nearly as wide as the window.
- **The real markup** differed from the lab in three places and the build handled each: Copy prompt (tint), the disclosures in the sheet, the AI states of Settings (`s12`). The command box with a nine-line command keeps a 6px Copy button in a 12px box, as specified.
- **Layout did not move**: `before/02` and `after/02` put every heading and row at the same place (`s15`).
- Nothing in `after/` shows a flat control-layer element, a cut shadow, or a second coloured background.

## 5. Still unverifiable, and why

- **Performance (P1 to P3)**: headless on an M5; needs the slowest real machine at hand.
- **Chrome 120 to 124**: only 153 is installed. The lens falls back to a static highlight there by `@supports`; the rest was checked against shipping versions, not run.
- **Classic scrollbars** in the scrolling sheet (Windows, ChromeOS): the test browser has overlay scrollbars only. The build set `scrollbar-width: thin` as the spec suggested; unseen.
- **Held and pressed states** (A1's lift, A3): rules present, not captured in motion.
- **The disabled-hover behaviour of F-2**: derived from the cascade, not photographed.

## 6. Verdict

The build is faithful: every number I specified and could measure is what the real pages compute, legibility holds on real pixels, the reader's settings are answered, and no width breaks. The two must-fix items are one attribute (or a retreat to today's sheet structure) and a reordering inside my own foundation. With D-1 and F-1 done, and D-2, D-3, F-2, F-3 while the files are open, this is at the bar I set. Before a release I would still want ten minutes on a slow laptop with the frame overlay on, because that is the one promise in the spec nobody has seen kept.

---

# Round 2: fixes applied, and the material raised

Done by me in `extension-only/pages/dashboard.css` and `todo.css` (uncommitted, nothing staged); scripts and HTML untouched. `npm test`: 392 of 392. Full matrix of the real extension: `after2/` (88 pictures, nothing skipped, no notes). The foundation is the single source: every token change was made in `liquid-glass/foundation.css` and pasted by `tools/paste-foundation.js`; `tools/review-t3.js` reports 325 of 325 lines identical in both files. `SPEC.md` has a new §0 that lists what changed and carries the new token block.

## What changed

**foundation.css** (both files)
- F-1, F-2, F-3 of the review: forced-colours control rules last; disabled buttons inert on hover; the ChatGPT button without the tint shade. Forced colours also drops the tinted button's glow.
- Regular glass: tint .6 → .44 (dark .55 → .38, cooler: `rgba(62,62,70)`), filter `contrast(60%)` → `saturate(190%) contrast(70%) brightness(114%)` (dark `saturate(200%) contrast(70%) brightness(60%)`), brighter rim and sheen, deeper capsule shadow. The share of what is behind that passes roughly doubles (24% → 39% light, 14% → 26% dark), and white stays white instead of turning #ebebeb.
- Thick glass: .86 → .8 (dark .76) with `contrast(70%) brightness(150%)` (dark 65%), plus `--glass-thick-sheen` over the top 72px. Panels read near-white with the page's colour in them (was rgb 236–240).
- Bar glass: .78 → .66 with the same white-keeping filter.
- New `--scrim-filter: blur(8px)`; off under reduced transparency, forced colours and without backdrop-filter.
- `--on-glass-2` dark `#c7c7cc` → `#d1d1d6`; `--thumb-shadow` with a clearer edge; dark `--tint-shadow` glow .34 → .18; under more contrast the inset rims are off, so each edge is one line.

**dashboard.css**
- D-2 to D-7 of the review, and the repeated forced-colours block removed.
- Scroll edge: the bar's own height, gone by the capsule's lower edge (`mask-image: linear-gradient(#000 0, #000 14%, transparent 88%)`).
- `:root:has(dialog[open]) .bar { opacity: 0; }` with a short fade.
- `dialog.sheet::backdrop` blurred; Add item and the tour card carry the thick sheen.
- Count on the selected tab in `--on-glass-2`; lighter glyph tile in dark; capsule's right end inset to match its left at 430px and below.
- Forced colours: bars add one line each, capsule controls none, tiles one, scrim a plain dim.

**todo.css**
- `dialog::backdrop` blurred; the dialog carries the thick sheen; forced-colours scrim.

**shots.js**: screen 03 waits for the `scrolled` class instead of sleeping.

## Measured after the change

| | Light | Dark | Where |
|---|---|---|---|
| Regular glass, floor over real fields (`--on-glass-2`) | 4.65 | 4.66 | lab rig, `legibility-measured.txt` |
| Regular glass, `--text` over a solid inverse field (the limit) | 4.81 | 5.03 | same |
| Thick glass, floor (page under the blurred scrim; text-2, link, red) | 4.54 | 4.56 | same |
| Bar glass, floor (a sheet's own content) | 4.98 | 4.60 | same |
| Capsule on the real pages, every 83px through three views: `--text` / `--on-glass-2` | 10.48 / 6.82 | 8.78 / 5.67 | `review-drive.js` part I |
| Page text on the ambient field (unchanged) | 4.72 | 6.38 | same |

The worst case changed, and why that is sound: round 1 held every pairing against a solid field of the text colour. No page has one. What can be behind the capsule or a toast is blurred text (34px bold at most), a class-colour dot, an accent button; behind a dialog, the same under a 32% dim and now an 8px blur. The rig has those as fields, plus a solid accent field and a 40px bar in the inverse colour, and all secondary text holds 4.5 over them. Primary text is still held to the old limit and passes it.

Filtered surfaces (computed on the real pages, part N): top 0 · scrolled 1 · with toast 2 · assignment sheet 3 (head, foot, scrim) or 4 with a toast · Add item 2 · tour 1 · Settings 0, its dialog 2. The scrim is the one whole-window surface; it is static and never animated.

Re-checked: tab order in the sheet with the real `tabindex` (no dialog stop; bar back at opacity 1 after closing); W1 at all seven widths in both schemes (0 overflow, nothing touching, 14 of 14 rows clean); R1 (no filter, ambient off), R2 (one 1px edge), R3 unchanged rules, R4 (Settings buttons `1px solid`, switch `Highlight`).

Not re-checked in round 2: the per-frame motion samples (the rules did not change), and performance, which now includes a static full-window 8px blur while a dialog is open; it shipped that way before the redesign, but it still wants the slow-laptop check.

## Side by side (round 1 left, round 2 right)

`review/sidebyside-capsule.png` · `review/sidebyside-toast.png` · `review/sidebyside-dialog.png` · `review/sidebyside-dialog-dark.png` · `review/sidebyside-sheet.png` · `review/sidebyside-390.png`

## Rulings on FRESH-EYES.md

13 fixed (one in part), 7 rejected.

| Finding | Ruling | What was done, or why not |
|---|---|---|
| M1 no backdrop blur | **Fixed** | `--scrim-filter: blur(8px)` on `::backdrop`, both files. |
| M2 scroll edge leaves half-faded controls | **Fixed** | The edge ends at the capsule's lower edge; below it content is at full strength (`sidebyside-390.png`). Not by adding a blur band: one more filtered surface for the same result. |
| M3 capsule above the sheet | **Fixed** | The bar fades out while a dialog is open. |
| S1 thick glass flat grey | **Fixed** | White-keeping filter, lighter tint, sheen (`sidebyside-dialog.png`). |
| S2 capsule end insets uneven | **Fixed at 430px and below; rejected at 1280** | Narrow: the Ask circle is now inset 7px like the lens. Wide: the logo is a disc at 8px, the gear a bare mark whose 36px hover circle sits at 4px; moving it in would break the circle's fit. |
| S3 forced colours: bars double the sheet's edge | **Fixed** | One line each, top or bottom only. |
| S4 forced colours: circles crammed in the capsule | **Fixed** | Controls on the capsule have a transparent border there. |
| S5 more contrast: edge thinner beside the bars | **Fixed** | Inset rims off under more contrast; the outer ring is the edge everywhere. |
| S6 count on the selected tab 3.3:1 in dark | **Fixed** | `--on-glass-2` on the lens. |
| S7 lens barely differs from the track in light | **Fixed by the lens's edge, not by darkening the track** | `--thumb-shadow` has a clearer hairline and drop. A grey track was tried on paper: unselected labels and the blue count on it fall to 4.2 to 4.4 over the tinted ambient field. |
| S8 forced colours: tinted buttons keep their glow | **Fixed** | `box-shadow: none` in the foundation's forced rule. |
| S9 foot hairline doubles with a block edge; smudge in the foot | **Rejected** | The smudge is content seen through the bar, which is the point of it. The coinciding edge depends on where the content happens to end; padding would only move it to another length. |
| P1 toast at 390 sits in a card, grey | **Fixed in look, rejected in place** | The toast is brighter glass now (`sidebyside-toast.png`). Its place (28px up, centred) is the product's, and the brief is not to move things. |
| P2 chat composer close to the corner | **Rejected** | It is concentric on purpose: a 36px field and Send (radius 18) 10px inside a 28px corner. More padding would break the one rule the shapes follow. |
| P3 Add loses its blue on the capsule | **Rejected** | By design and approved: link colour does not hold 4.5 on regular glass, and the capsule has one coloured control. |
| P4 "Calculated by Easel" wraps at 390 | **Rejected for this job** | It was so before; it is layout, not material. Worth its own small fix later (`.gtile .k { align-items: flex-start }`). |
| P5 fields are rounded rectangles beside capsule buttons | **Rejected** | Deliberate: a field is a well with a 12px corner and an edge ring, a button a capsule; multi-line fields cannot be capsules, and one field shape is better than two. |
| P6 dark glow under tinted buttons | **Fixed** | Glow .34 → .18, tighter. |
| P7 dark capsule logo washed out | **Fixed** | Lighter tile and a stronger hairline in dark. |
| P8 tour card overlaps the next row at 390 | **Rejected** | The script places the card; it did so before, and scripts are out of scope. The brighter card makes it read as a card above the row now. |

The two capture notes are about the screenshot script's states, not the design; not acted on.

---

# Round 3: five details

Applied in `dashboard.css` (tokens through `foundation.css`, pasted into both files: 332 of 332 lines identical); `npm test` 392 of 392; matrix in `after3/` (88 pictures, nothing skipped, no notes). Values are in SPEC.md §0, point 10.

| | Change | Measured |
|---|---|---|
| 1 Capsule ends | On the capsule everything is 36px high and both ends are 36px circles 4px in: the logo disc grows 28 → 36, the tab track gives up its padding so the lens is 36px, the last control keeps a faint disc. The 430px right inset of round 2 is undone. | Logo disc 36×36 at 4/4 (was 28 at 8/8); lens 36 high, 0 from its track, 4 from the capsule; right circle 36 at 4. `review/round3-closeups.png`, `round3-390-capsule.png` |
| 2 Selection | Top of the page: solid white lens on a track one step deeper (`--track`). On the capsule: the lens is a shade (`--lens-on-glass`), since white on near-white glass cannot read. Segmented control unchanged: it already was a white thumb on a filled track. | Seen in `round3-closeups.png` (rows 1 to 3); not sampled as numbers: my two sample points landed on the same surface. |
| 3 Dark capsule shadow | `0 12px 32px` at 60% → `0 1px 3px` at 30% plus `0 3px 8px` at 22%. | Switch knob under the capsule at 390, dark: brightest pixel 210 → 255. |
| 4 Scroll edge tail | 45% left at the capsule's lower edge, gone 10px below it. | `04-classes-scrolled.light.1280.png`: the line under the capsule is softened, the next line is at full strength; 390 chips and switch still full. |
| 5 Forced colours | Controls on the capsule take `border-color: Canvas`. Round 2's `transparent` did nothing: a forced border colour is replaced by the system's. | `03-todo-scrolled.light.1280.forced-colors.png`: bare marks, one outline. |

**The screenshot flake, found.** Round 2's "wait for the class" made every scrolled picture fail (7 of 7) while the same check passed 38 of 38 in my own driver. The difference was one line: my driver turns on focus emulation. A headless tab that does not count as focused is not always given its scroll events. `shots.js` now calls `Emulation.setFocusEmulationEnabled` when it opens its tab; with it, 03 passed in all four modes and the full run has no notes. It was never the stylesheet.

**Still to change, seen in `after3/`:**
- At 390 a chip that has scrolled level with the capsule shows faintly in the margin beside it (`round3-390-capsule.png`, left of the capsule). The edge is 45 to 100% there, so it is a ghost, not a control, but it is not clean.
- In light mode the capsule's long shadow greys the switch knob just under it a little (the same effect as item 3, much weaker). Shortening the light shadow would cost the capsule some lift; worth an eye on a real screen before deciding.
