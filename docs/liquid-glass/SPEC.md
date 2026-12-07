# Easel in Liquid Glass — the spec

For the two engineers who restyle `extension-only/pages/dashboard.css` and `extension-only/pages/todo.css`, and for the reviewer who holds the result to §11.

**What this is.** A redesign of material, shape, depth and motion. Nothing on any page is moved, renamed or removed; no text changes; no element id, role, aria attribute or tab order changes. No HTML file and no script changes at all (§7).

**What it was proven on.** Every recipe here was built in the lab next to this file and looked at in Chrome for Testing 153, light and dark (§12). Where a statement was not verified in a browser, it says *inferred*.

**How to use it.** Paste `foundation.css` at the top of both stylesheets (§3). Then go through §5 (dashboard.css) or §6 (todo.css) top to bottom: every selector group of today's file has an entry. "As lab" means: copy the rule from `lab/glass.css` (dashboard) or `lab/settings.css` (todo.css) as written; those files use Easel's own selectors.

---

## 0. Amendments after the review (round 2)

These replace what the sections below say where the two differ. The stylesheets in the repo and `foundation.css` are the reference; `lab/glass.css` and `lab/settings.css` were not rebuilt for them.

1. **The glass is brighter and lets more through.** Every filtered glass now uses a filter that keeps white white and only lifts black (`contrast(70%)` followed by a `brightness()` that undoes its darkening), instead of `contrast(60%)`, which turned white into grey. Tints are lower (regular .44 light / .38 dark, was .6 / .55; thick .8 / .76, was .86; bar .66, was .78), rims and the top sheen are brighter, the capsule's shadow is deeper, and thick glass has a short sheen of its own (`--glass-thick-sheen`, the top 72px only, where the title is). Values: the token block in §3.
2. **Legibility is held against what Easel can actually put behind a glass**, not against a solid field of the text colour, which nothing on any page is. The rig (`lab/legibility.html`) now has the real worst cases: 34px bold title lines, dense 28px bold words, a solid accent field, and a 40px bar in the inverse colour (the ChatGPT button). Measured floors (`lab/shots/legibility-measured.txt`): regular 4.65 light / 4.66 dark; thick 4.54 / 4.56; bar 4.98 / 4.60. `--text` on regular glass still holds over a solid field of the inverse colour (4.81 / 5.03): primary labels are safe over anything. On the real pages the capsule measures 10.48 / 6.82 (light, `--text` / `--on-glass-2`) and 8.78 / 5.67 (dark). `--on-glass-2` in dark is `#d1d1d6`.
3. **The scrim is blurred again**: `dialog::backdrop` (both files) has `backdrop-filter: var(--scrim-filter)` (`blur(8px)`), so the panel is the only thing that can be read. It is the one whole-window filter; it is static (the page under a dialog does not move), never animated, and `none` under reduced transparency, forced colours and without backdrop-filter. §9's "the backdrop is not filtered" no longer holds; the counts are in point 7.
4. **The scroll edge ends at the capsule's lower edge.** `.bar::before` is `inset: 0` (the bar's own 60px) with `mask-image: linear-gradient(#000 0, #000 14%, transparent 88%)`: content dissolves behind and above the capsule and is at full strength below it.
5. **The bar steps back while a dialog is open**: `.bar { transition: opacity var(--t-fast) ease; }` and `:root:has(dialog[open]) .bar { opacity: 0; }`.
6. **One markup change after all**: the two sheet dialogs carry `tabindex="-1"` (`assignment-panel.js`, `dashboard.js`), because a dialog that scrolls is otherwise a tab stop in Chrome. §7's "none" is amended by this one attribute.
7. **Filtered surfaces now** (counted on the real pages): top of the dashboard 0; scrolled 1; with a toast 2; assignment sheet open 3 (head, foot, scrim; the capsule is hidden), 4 with a toast in it; Add item 2 (panel, scrim); tour 1; Settings 0, with its dialog 2.
8. **Forced colours and more contrast draw one line per edge.** The foundation's control rules are its last section (7). Under more contrast the inset rims are off (the outer ring of each shadow token is the edge). In forced colours the sheet's bars add only the line that parts them from the body, controls on the capsule have no line of their own, filled tiles get one, tinted buttons lose their glow, and the scrim is a plain 60% dim.
9. Smaller: disabled buttons do not answer hover; the ChatGPT button has no tint shade; the count on the selected tab uses `--on-glass-2`; focus rings on the capsule and on tabs sit at offset 0; the lens and thumbs have a clearer edge (`--thumb-shadow`); the dark glyph tile is lighter; the tinted button's glow in dark is halved; with a finger a tab is 38px high (capsule 52) and the toast in a sheet sits 12px above the 68px foot; the sheet head carries the sheet's top rim; at 430px and below the capsule's right end is inset as far as its left.

10. **Final polish (round 3).** These replace points 4 and 9 above where they differ.
    - *Capsule ends.* On the capsule everything is 36px high and both ends are 36px circles 4px in, so both are concentric (22 − 4 = 18): the logo's disc grows from 28 to 36 (`.scrolled .glyph`, `.scrolled .brand { margin-left: 0 }`), the tab track gives up its padding and a tab is 36px high (`.scrolled .tabs { padding: 0 }`, `.scrolled .tabs button { min-height: 36px }`; 34 at 360px, 44 with a finger), and the last control keeps a faint disc (`.scrolled .pill .btn.icon:last-child`, `--on-glass-hover`). The 7px right inset at 430px and below is gone again.
    - *Selection.* New tokens: `--track` (light `rgba(118,118,128,.1)`, none in dark), laid into the tab track at the top of the page as an inset shadow layer so it can fade; `--lens` is solid white in light; `--lens-on-glass` (light `rgba(0,0,0,.075)`, dark as `--lens`) is the selection on the capsule, where a white lens on nearly white glass could not read: there it is a shade, not a light. Under more contrast it is `rgba(118,118,128,.28)`, in forced colours `Highlight`. The segmented control was already this idea (white thumb on a `--fill` track) and is unchanged.
    - *Dark capsule shadow.* `--capsule-shadow` in dark is `0 0 0 .5px rgba(255,255,255,.1), 0 1px 3px rgba(0,0,0,.3), 0 3px 8px rgba(0,0,0,.22)` (was a 32px blur at 60%), so nothing below the capsule is dimmed.
    - *Scroll edge.* `.bar::before` is `inset: 0 0 -10px 0` with `mask-image: linear-gradient(#000 0, #000 8px, rgba(0,0,0,.45) calc(100% - 18px), transparent)`: 45% left at the capsule's lower edge, nothing 10px below it.
    - *Forced colours.* Controls on the capsule take `border-color: Canvas` (a forced border colour cannot be transparent).

---

## 1. Principles

1. **Two layers.** The *content layer* is what the student came to read: lists, cards, grade tiles, prose, forms. It is solid, calm, and stays exactly as legible as today. The *control layer* floats above it: the bar, the toast, the bars of a sheet, small panels that take the whole attention. Only the control layer is glass.
2. **Glass has to earn its blur.** A surface gets `backdrop-filter` only if content can pass behind it. A control that rests on the page (a chip, a bar button before you scroll, the Settings header button) is *clear glass*: translucent fill, rim and shadow, no filter. It looks identical over the ambient field and costs nothing.
3. **No glass on glass.** What lies on a glass surface is a fill, a lens or plain marks, never a second blurred surface. When the bar turns into the capsule, the controls inside it give up their own glass.
4. **Large surfaces are opaque.** The bigger the surface and the more it holds to read, the less it may let through. The assignment sheet and the chat panel are solid, with a glass edge and glass bars; only small panels (alert, Add item, tour card) are thick glass. This overrules the starting position "sheets and chat are glass": the arithmetic in §2.3 shows a translucent reading surface cannot hold 4.5:1 for Easel's green, red and link colours on its tiles.
5. **One tinted action per context.** Colour goes into the background of exactly one control per surface (Ask Easel in the bar, Open in Canvas in a sheet head, Add / Erase / Next in a panel, Send in the chat). A second emphasis is colour in the *words* (`.btn.tint`), never a second coloured background. Words and symbols on regular glass are monochrome.
6. **Shapes nest.** A shape inside another shares its centre: inner radius = outer radius − the gap. Capsules inside capsules; the scale in §3 for everything else.
7. **Motion is physical and short.** Things that slide use a spring that overshoots by 1.5% and settles; things that are pressed go in fast and come back on that spring. Nothing animates blur. Every animation ends within 500 ms.
8. **The reader's settings win.** Less transparency, more contrast, less motion and forced colours each have a designed answer (§4.4), made in the tokens so no component can forget it.

---

## 2. The three open questions, settled

### 2.1 Real refraction or pure CSS glass? → Pure CSS. Refraction is dropped.

What was tested (`lab/refraction.html`, served with Easel's exact Content-Security-Policy by `tools/serve.js`):

| Question | Finding | Evidence |
|---|---|---|
| Does `backdrop-filter: url(#id)` work from an external stylesheet under `style-src 'self'`? | **Yes.** A fragment-only url in an external sheet resolves against the page; CSP does not interfere. | `lab/shots/refraction-01-csp.png`, cases 1 and 2 |
| Does `feDisplacementMap` work as a backdrop filter? | **Yes**, with one trap: an `feImage` given `x/y/width/height` in percent draws *nothing* inside a backdrop filter (it does inside `filter`). Leave the attributes off. | `lab/shots/mapdebug.png` (row a, right half empty) |
| Does it survive resizing? | **Yes, without script**, if the displacement map is an SVG with no `viewBox` and percentages inside: it lays itself out at the element's size, bands stay a fixed width. | `lab/shots/refraction-02-resized.png`, case 6 |
| Can it be done with no `<svg>` in the page and no test relaxed, as `url("data:image/svg+xml,…#f")`? | **Half.** A whole filter document in a data url works for filters that need no image (blur: case 3). With an `feImage` inside, the filter silently does nothing (case 4). | `lab/shots/refraction-01-csp.png`, cases 3 and 4 |
| Is it worth it on Easel's capsule? | **No.** A filter that frosts the middle and bends the outer 7px was applied to the real capsule with a 34px bold title passing under its rim. The picture differs from the pure CSS capsule in 0.196% of pixels, by at most 7 of 255 levels. | `lab/shots/capsule-rim-lens-title.png` vs `capsule-css-only-title.png`, compared by `tools/diff.js` |

Why it cannot show: to guarantee 4.5:1 over anything, regular glass passes only about a quarter of the detail behind it (60% tint × 60% contrast), and the scroll edge has already faded what approaches the capsule. Refraction would only become visible on a glass too clear to carry labels, which Easel has no place for (it has no media to float controls over). So: **no SVG filter, no inline `<svg>`, no `url(` beyond today's one data-url chevron, and no test needs relaxing.** Edge lensing is not reserved for small elements either; the specular rim (§4, `--glass-rim`) does that job in three inset shadows.

### 2.2 What sits behind the glass? → A fixed ambient field, and a scroll edge made of the same field.

- `body::before`, fixed, behind everything: four very soft radial washes (`--ambient`) over `--bg`. Light: blue top left, lilac top right, teal bottom, a breath of orange bottom left. Dark: the same places as glows on black. `lab/shots/dash-01-top-light.png`, `dash-03-top-dark.png`, `settings-light.png`.
- It is static: one composited layer, never repainted, no `background-attachment: fixed`.
- **It may not hurt the text that stands on the page.** Measured in the page margins of the two dashboard pictures by `tools/ambient.js`: in light the most tinted point is #ece2f3 (luminance 0.787; `--text-2` 4.77, `--link` 4.72, `--orange` 4.77, `--red` 4.99); in dark it is #02172d (luminance 0.008; `--link` 6.38, `--red` 6.40, `--text-2` 7.02). The limits to hold if `--ambient` is ever changed: never below luminance 0.76 in light, never above 0.03 in dark; re-take the pictures and re-run that script.
- **The scroll edge** under the bar is the same field drawn a second time (`.bar::before`, `background: var(--ambient), var(--bg)`), masked from opaque at the top to nothing at 96px. Because the gradients are written in `vw`/`vh` from the window's corner, the copy matches the original exactly, so content does not fade to grey: it dissolves into the backdrop. No blur, one static layer. `lab/shots/dash-02-scrolled-light.png` (the row passing under the capsule).

### 2.3 Legibility → guaranteed by arithmetic for the bar and toast, measured for the rest.

Method: `tools/contrast.js` computes what each glass becomes over a solid field of any colour (blur changes nothing for a solid field, so a solid field of the darkest or lightest token is the worst case). `tools/measure.js` then reads the real pixels of `lab/shots/legibility-light.png` / `-dark.png` and reports the worst contrast per text colour; the two agree to within one level (#b4b4b5 computed and measured for light regular glass over a solid `--text` field). Full table: `lab/shots/legibility-measured.txt`.

| Glass | Behind it | Lowest measured contrast | Rule that follows |
|---|---|---|---|
| Regular, light | solid white … solid `--text` … solid black | `--text` 7.50, `--on-glass-2` 4.88 | Secondary words on regular glass use `--on-glass-2`, set by scoping `--text-2` on the surface. |
| Regular, dark | solid black … solid `--text` … solid white | `--text` 8.66, `--on-glass-2` 5.60 | same |
| Regular, both | any | `--link` fails (2.87 light, 3.32 dark over the worst field) | **No link-coloured text on regular glass.** Labels on the capsule and the toast are `--text`. |
| Thick, light | the page under the scrim, incl. solid `--text`, accent, black | `--text-2` 4.62, `--link` 4.57, `--red` 4.83 | Thick glass carries the ordinary text tokens. |
| Thick, dark | same, incl. solid white | `--text-2` 5.80, `--link` 5.27, `--red` 5.29 | same |
| Bar (sheet head/foot), light | a sheet's own content: body text, 28px bold words, fill tiles | `--text-2` 5.16 | Ordinary tokens. (Over a solid accent block 4.52; none exists in a sheet body.) |
| Bar, dark | same | `--text-2` 5.34 | same |
| Clear, light/dark | the page and the ambient field only | `--text-2` 5.46 / 5.10, `--link` 5.41 / 4.64 | Clear glass may carry `--link` (Add item in the bar at the top of the page). |
| Tinted | — | white on `--accent` 4.70; the gradient only darkens downwards | Nothing may lighten the tint under its label (no white sheen on tinted glass). |

Why sheets are not glass (principle 4): a `--fill` tile on a sheet that lets even 10% through ends near luminance 0.79 in light mode; Easel's `--green` needs 0.83 for 4.5:1 (it holds 4.67 on today's white). The same margin is already at its limit in dark. A reading surface is therefore `--surface`, opaque.

Control edges (3:1): the switch track and every input keep their `--edge` ring; a chip that is off keeps its 1px `--edge` outline; the selected stat tile and picker card keep the 2px `--accent` ring.

Not guaranteed by arithmetic, only by measurement over Easel's own content: the focus ring (`--focus` on light regular glass is 4.0:1 over the usual #ebebeb, but would drop below 3:1 if a solid black field sat behind the capsule; no such field exists on the page).

---

## 3. The foundation: tokens, backdrop, focus, buttons, switch

`foundation.css` is pasted **whole and unchanged** at the top of both stylesheets, replacing in each: the `:root` block, the dark `:root` block, the `:focus-visible` rule(s), every `.btn…` rule, `@keyframes spin`, every `.switch…` rule, and the `prefers-reduced-motion` block. dashboard.css keeps its two-space indent or drops it; the tests accept both. `tools/check-foundation.js` runs the conditions of the repo's style tests against it and passes.

What the tests pin, and how the block respects it (do not reorder):
- The ten light and nine dark values the Settings test reads are written first in each block, in the test's own spelling (`#fff`, `#000`). The test takes the *first* `--name:` it finds before / after the first dark media query, so **no rule above the token block, and no token whose name is another's name plus a prefix written with two hyphens**.
- Exactly one line may start with `:focus-visible {` in todo.css: it is the foundation's. Any further focus rule in todo.css must be more specific (`.field input:focus-visible`) or indented inside a media block. The dark focus colour is `--focus` now; delete `@media (prefers-color-scheme: dark) { :focus-visible { outline-color: #409cff; } }` and the same pattern for `.switch`.
- No comment may contain the three characters u-r-l followed by a bracket, or the word that starts an import rule: the tests search comments too.

Tokens **removed** (delete their uses): `--glass-surface`, `--seg-thumb` (now `--lens-solid`, same values), `--toast`, `--on-toast`, `--toast-link`.
Tokens **changed in value**: `--r-m` 10→12px, `--r-l` 16→20px, `--r-xl` 22→28px; `--thumb-shadow`, `--capsule-shadow`, `--pop-shadow` (deeper, see block); dark `--card-shadow` gains a 4% inner top line. Everything else that existed keeps its value.
Tokens **added**: all `--glass-*`, `--clear-*`, `--lens*`, `--on-glass-*`, `--tint-*`, `--ambient`, `--dim`, `--control-shadow`, `--sheet-rim`, `--r-xs`, `--r-full`, `--sp-*`, `--fs-*`, `--ease-exit`, `--spring`, `--spring-bouncy`, `--t-*`, `--z-*`.

**Radius scale and the concentric rule.** `--r-xs` 6 (inline code, a button inside a 12px box) · `--r-s` 8 (small tiles, a row inside a 12px box) · `--r-m` 12 (inputs, tiles, wells) · `--r-l` 20 (cards, lists, banners, disclosures) · `--r-xl` 28 (sheets, panels, the first-run card) · `--r-full` (every control and every bar). Inner = outer − gap while the gap is under 12px; from 12px on, the inner shape takes its own step of the scale. Worked examples that must hold: capsule 44 high (r 22) → padding 4 → tab track and bar buttons 36 high (r 18) → padding 3 → lens 30 high (r 15). Toast 44 (r 22) → 6 → its button 32 (r 16). `.need .targets` r 12 → padding 4 → `.target` r 8. `.cmd` r 12 → padding 6 → its button r 6. Chat panel r 28 → composer padding 10 → field and Send r 18. Glyph: 28px circle 8px inside the capsule's end (22 − 8 = 14).

**Type and space.** The `--fs-*` and `--sp-*` tokens name what Easel already uses; existing literal sizes and gaps that equal a token may stay as literals. No size outside the scale, no spacing off the 4px grid except the hairline values already in the files (1, 2, 3, 6, 10, 14, 18px paddings that exist today stay).

**Layers.** `--z-bar` 10, `--z-chat` 30, `--z-toast` 60, `--z-tour` 100, `--z-skip` 200; replace the literals. Dialogs are in the top layer.

```css
/* ===== Easel · Liquid Glass foundation =====
   Pasted, whole and unchanged, at the top of dashboard.css and of todo.css (see SPEC.md §3). It holds what the
   two files must agree on: the tokens, the ambient backdrop, the focus ring, the button family, the switch, and
   the answers to the reader's own settings (less transparency, more contrast, less motion, forced colours, no
   backdrop-filter). Everything else in either file is built from these tokens.
   Nothing here loads anything: it names no other file, no image and no font. */

/* ----- 1. Tokens ----- */
:root {
  color-scheme: light dark;

  /* Content layer: page, surfaces, text. (The values the tests pin come first and are written exactly so.) */
  --bg: #f5f5f7;
  --surface: #fff;
  --text: #1d1d1f;
  --text-2: #636366;
  --text-3: #8e8e93;
  --edge: #86868b;
  --accent: #0071e3;
  --link: #0062c4;
  --red: #c40013;
  --orange: #a34900;
  --switch-on: #248a3d;
  --green: #1f7a35;
  --purple: #8944ab;
  --accent-hover: #0068d6;
  --on-accent: #fff;
  --focus: var(--accent);
  --fill: rgba(118, 118, 128, .12);
  --fill-strong: rgba(118, 118, 128, .2);
  --hover: rgba(0, 0, 0, .035);
  --sep: rgba(60, 60, 67, .13);
  --accent-soft: rgba(0, 113, 227, .1);
  --red-soft: rgba(255, 59, 48, .1);
  --orange-soft: rgba(255, 149, 0, .14);
  --green-soft: rgba(52, 199, 89, .16);
  --purple-soft: rgba(175, 82, 222, .12);
  --backdrop: rgba(0, 0, 0, .32);
  --dim: rgba(0, 0, 0, .5);

  /* The ambient field behind everything. Sizes and places are in viewport units, so any box whose top left
     corner is the window's (the scroll edge under the bar) draws exactly the same field. */
  --ambient:
    radial-gradient(70vw 60vh at 12vw -8vh, rgba(64, 156, 255, .16), transparent 70%),
    radial-gradient(60vw 55vh at 94vw 2vh, rgba(175, 82, 222, .11), transparent 70%),
    radial-gradient(80vw 60vh at 62vw 108vh, rgba(48, 176, 199, .1), transparent 70%),
    radial-gradient(50vw 50vh at -4vw 82vh, rgba(255, 149, 0, .06), transparent 70%);

  /* Regular glass: the floating navigation layer (the capsule, the toast, the bars of a sheet). */
  /* The filter keeps white white and lifts black (contrast 70%, then brightness back up), so the glass is never
     duller than what is behind it; the tint is the least that keeps --text at 4.5:1 over a solid black field. */
  --glass-bg: rgba(255, 255, 255, .44);
  --glass-filter: blur(24px) saturate(190%) contrast(70%) brightness(114%);
  --glass-sheen: linear-gradient(180deg, rgba(255, 255, 255, .6), rgba(255, 255, 255, 0) 50%);
  --glass-rim: inset 0 1px 0 #fff, inset 0 0 0 .5px rgba(255, 255, 255, .8), inset 0 -1px 0 rgba(0, 0, 0, .06);
  --glass-solid: #f2f2f4;
  /* Thick glass: small panels that take the whole attention (alert, add-item sheet, tour card). */
  --glass-thick-bg: rgba(255, 255, 255, .8);
  --glass-thick-filter: blur(40px) saturate(190%) contrast(70%) brightness(150%);
  --glass-thick-sheen: linear-gradient(180deg, rgba(255, 255, 255, .55), rgba(255, 255, 255, 0) 72px);
  --glass-thick-solid: #fbfbfc;
  /* Bar glass: the head and foot of a reading sheet. The sheet's own surface, thinned, so what is read slides under it. */
  --glass-bar-bg: rgba(255, 255, 255, .66);
  --glass-bar-filter: blur(20px) saturate(190%) contrast(70%) brightness(118%);
  /* The scrim behind a dialog: dimmed and softly blurred, so the panel is the only thing that can be read. Never animated. */
  --scrim-filter: blur(8px);
  /* Clear glass: a control resting on the page, nothing sharp behind it, so no backdrop-filter at all. */
  --clear-bg: rgba(255, 255, 255, .55);
  --clear-bg-hover: rgba(255, 255, 255, .78);
  --clear-bg-active: rgba(255, 255, 255, .95);
  --clear-solid: #fbfbfd;
  /* The selection lens (tabs) and every sliding thumb: a thin bright layer on the glass, not glass again. */
  --lens: #fff;
  /* On the capsule, which is nearly white itself, the selection is a shade, not a light; and the tabs' track at the
     top of the page is a breath deeper than the glass controls beside it, so the white lens reads on it. */
  --lens-on-glass: rgba(0, 0, 0, .075);
  --track: rgba(118, 118, 128, .1);
  --lens-live: rgba(255, 255, 255, .6);
  --lens-solid: #fff;
  /* A plain control lying on glass (an icon button in the capsule): its hover and pressed fills. */
  --on-glass-hover: rgba(0, 0, 0, .06);
  --on-glass-active: rgba(0, 0, 0, .1);
  /* Secondary words on glass: a step stronger than --text-2, which is tuned for white. */
  --on-glass-2: #3c3c43;
  /* Tinted glass: the one primary action of a context. Colour under the words is never lighter than --accent. */
  --tint-shade: linear-gradient(180deg, rgba(0, 0, 0, 0), rgba(0, 0, 0, .14));
  --tint-rim: inset 0 1px 0 rgba(255, 255, 255, .38), inset 0 0 0 .5px rgba(255, 255, 255, .2), inset 0 -1px 0 rgba(0, 0, 0, .14);
  --tint-shadow: 0 1px 2px rgba(0, 60, 140, .28), 0 4px 12px rgba(0, 113, 227, .26);

  /* Elevation. 1 a card at rest · 2 a glass control or a thumb · 3 the floating capsule and toast · 4 sheets and panels. */
  --card-shadow: 0 0 0 .5px rgba(0, 0, 0, .05), 0 1px 2px rgba(0, 0, 0, .04), 0 6px 20px rgba(0, 0, 0, .04);
  --control-shadow: 0 0 0 .5px rgba(0, 0, 0, .07), 0 1px 2px rgba(0, 0, 0, .05), 0 3px 10px rgba(0, 0, 0, .05);
  --thumb-shadow: 0 0 0 .5px rgba(0, 0, 0, .1), 0 1px 2px rgba(0, 0, 0, .12), 0 3px 8px rgba(0, 0, 0, .09);
  --capsule-shadow: 0 0 0 .5px rgba(0, 0, 0, .08), 0 2px 5px rgba(0, 0, 0, .07), 0 14px 36px rgba(0, 0, 0, .17);
  --pop-shadow: 0 0 0 .5px rgba(0, 0, 0, .1), 0 8px 24px rgba(0, 0, 0, .1), 0 24px 64px rgba(0, 0, 0, .22);
  --sheet-rim: inset 0 1px 0 #fff, inset 0 0 0 .5px rgba(255, 255, 255, .7);

  /* Shape. Inner radius = outer radius − the gap between the two edges; when that gap is 12px or more, the
     inner shape takes the next step down this scale instead. A capsule (--r-full) is concentric in any capsule. */
  --r-xs: 6px;
  --r-s: 8px;
  --r-m: 12px;
  --r-l: 20px;
  --r-xl: 28px;
  --r-full: 999px;

  /* Space: a 4px grid. */
  --sp-1: 4px;
  --sp-2: 8px;
  --sp-3: 12px;
  --sp-4: 16px;
  --sp-5: 20px;
  --sp-6: 24px;
  --sp-8: 32px;

  /* Type: the sizes Easel already uses, named. Nothing outside this scale. */
  --fs-display: 34px;
  --fs-display-s: 28px;
  --fs-title: 22px;
  --fs-headline: 17px;
  --fs-body: 15px;
  --fs-callout: 14px;
  --fs-footnote: 13px;
  --fs-caption: 12px;
  --font: -apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
  --mono: ui-monospace, SFMono-Regular, "SF Mono", Menlo, monospace;

  /* Motion. --ease settles without overshoot; the springs carry a little past and come back (1.5% and 7%),
     so their durations are longer than they feel: the first 40% of the time does 95% of the travel. */
  --ease: cubic-bezier(.2, .8, .2, 1);
  --ease-exit: cubic-bezier(.4, 0, 1, 1);
  --spring: linear(0, .048 4%, .159 8%, .44 16%, .631 22%, .78 28%, .884 34%, .95 40%, .996 48%, 1.012 56%, 1.014 64%, 1.006 80%, 1);
  --spring-bouncy: linear(0, .071 4%, .234 8%, .526 14%, .702 18%, .844 22%, .947 26%, 1.014 30%, 1.052 34%, 1.067 40%, 1.05 50%, 1.011 62%, .996 76%, 1);
  --t-press: .1s;
  --t-fast: .18s;
  --t: .3s;
  --t-slide: .5s;
  --t-morph: .5s;
  --t-sheet: .45s;

  /* Layers. A <dialog> lives in the browser's top layer, above all of these. */
  --z-bar: 10;
  --z-chat: 30;
  --z-toast: 60;
  --z-tour: 100;
  --z-skip: 200;
}
@media (prefers-color-scheme: dark) {
  :root {
    --bg: #000;
    --surface: #1c1c1e;
    --text: #f5f5f7;
    --text-2: #a1a1a6;
    --text-3: #6e6e73;
    --edge: #7c7c80;
    /* The accent stays the light one: white words on the brighter dark-mode blue are too faint to read. */
    --link: #409cff;
    --red: #ff6961;
    --orange: #ff9f0a;
    --switch-on: #248a3d;
    --green: #30d158;
    --purple: #da8fff;
    --focus: #409cff;
    --fill: rgba(118, 118, 128, .24);
    --fill-strong: rgba(118, 118, 128, .36);
    --hover: rgba(255, 255, 255, .05);
    --sep: rgba(84, 84, 88, .6);
    --accent-soft: rgba(10, 132, 255, .2);
    --red-soft: rgba(255, 69, 58, .16);
    --orange-soft: rgba(255, 159, 10, .16);
    --green-soft: rgba(48, 209, 88, .18);
    --purple-soft: rgba(191, 90, 242, .18);
    --backdrop: rgba(0, 0, 0, .55);
    --dim: rgba(0, 0, 0, .62);
    --ambient:
      radial-gradient(70vw 60vh at 12vw -8vh, rgba(10, 132, 255, .22), transparent 70%),
      radial-gradient(60vw 55vh at 94vw 2vh, rgba(191, 90, 242, .16), transparent 70%),
      radial-gradient(80vw 60vh at 62vw 108vh, rgba(64, 200, 224, .1), transparent 70%),
      radial-gradient(50vw 50vh at -4vw 82vh, rgba(255, 159, 10, .05), transparent 70%);
    --glass-bg: rgba(62, 62, 70, .38);
    --glass-filter: blur(24px) saturate(200%) contrast(70%) brightness(60%);
    --glass-sheen: linear-gradient(180deg, rgba(255, 255, 255, .1), rgba(255, 255, 255, 0) 50%);
    --glass-rim: inset 0 1px 0 rgba(255, 255, 255, .32), inset 0 0 0 .5px rgba(255, 255, 255, .16), inset 0 -1px 0 rgba(0, 0, 0, .3);
    --glass-solid: #2c2c2e;
    --glass-thick-bg: rgba(46, 46, 52, .76);
    --glass-thick-filter: blur(40px) saturate(190%) contrast(70%) brightness(65%);
    --glass-thick-sheen: linear-gradient(180deg, rgba(255, 255, 255, .07), rgba(255, 255, 255, 0) 72px);
    --glass-thick-solid: #2a2a2d;
    --glass-bar-bg: rgba(28, 28, 30, .66);
    --glass-bar-filter: blur(20px) saturate(190%) contrast(70%) brightness(80%);
    --clear-bg: rgba(255, 255, 255, .1);
    --clear-bg-hover: rgba(255, 255, 255, .16);
    --clear-bg-active: rgba(255, 255, 255, .24);
    --clear-solid: #1c1c1e;
    --lens: rgba(255, 255, 255, .17);
    --lens-on-glass: rgba(255, 255, 255, .17);
    --track: rgba(255, 255, 255, 0);
    --lens-live: rgba(255, 255, 255, .26);
    --lens-solid: #636366;
    --on-glass-hover: rgba(255, 255, 255, .1);
    --on-glass-active: rgba(255, 255, 255, .16);
    --on-glass-2: #d1d1d6;
    --tint-shadow: 0 1px 2px rgba(0, 0, 0, .45), 0 3px 10px rgba(0, 113, 227, .18);
    --card-shadow: 0 0 0 .5px rgba(255, 255, 255, .08), inset 0 1px 0 rgba(255, 255, 255, .04);
    --control-shadow: 0 0 0 .5px rgba(255, 255, 255, .06), 0 1px 2px rgba(0, 0, 0, .4);
    --thumb-shadow: 0 1px 3px rgba(0, 0, 0, .35);
    /* Short and light: on black a long shadow shows only where it falls on something bright, and dims it. */
    --capsule-shadow: 0 0 0 .5px rgba(255, 255, 255, .1), 0 1px 3px rgba(0, 0, 0, .3), 0 3px 8px rgba(0, 0, 0, .22);
    --pop-shadow: 0 0 0 .5px rgba(255, 255, 255, .12), 0 24px 64px rgba(0, 0, 0, .7);
    --sheet-rim: inset 0 1px 0 rgba(255, 255, 255, .2), inset 0 0 0 .5px rgba(255, 255, 255, .1);
  }
}

/* ----- 2. The reader's own settings, answered once, in the tokens -----
   Every surface is built from the tokens above, so changing them here changes every surface. */

/* Less transparency: glass turns into solid surfaces. The shapes, rims and shadows stay. */
@media (prefers-reduced-transparency: reduce) {
  :root {
    --ambient: none;
    --glass-bg: var(--glass-solid); --glass-filter: none; --glass-sheen: none;
    --glass-thick-bg: var(--glass-thick-solid); --glass-thick-filter: none; --glass-thick-sheen: none;
    --glass-bar-bg: var(--surface); --glass-bar-filter: none; --scrim-filter: none;
    --clear-bg: var(--clear-solid); --clear-bg-hover: var(--clear-solid); --clear-bg-active: var(--clear-solid);
    --lens: var(--lens-solid); --lens-live: var(--lens-solid);
  }
}
/* A browser without backdrop-filter gets the same solid surfaces (none that runs Easel lacks it; this is the floor). */
@supports not (backdrop-filter: blur(1px)) {
  :root {
    --glass-bg: var(--glass-solid); --glass-filter: none; --glass-sheen: none;
    --glass-thick-bg: var(--glass-thick-solid); --glass-thick-filter: none; --glass-thick-sheen: none;
    --glass-bar-bg: var(--surface); --glass-bar-filter: none; --scrim-filter: none;
  }
}
/* More contrast: solid surfaces, a drawn edge on everything that floats or is pressed, stronger secondary words. */
@media (prefers-contrast: more) {
  :root {
    --ambient: none;
    --text-2: #48484a; --text-3: #636366; --edge: #48484a; --sep: rgba(0, 0, 0, .4); --on-glass-2: #1d1d1f;
    --glass-bg: #fff; --glass-filter: none; --glass-sheen: none;
    --glass-thick-bg: #fff; --glass-thick-filter: none; --glass-thick-sheen: none; --glass-bar-bg: var(--surface); --glass-bar-filter: none;
    --clear-bg: #fff; --clear-bg-hover: #f2f2f4; --clear-bg-active: #e5e5ea;
    --lens: #fff; --lens-live: #fff; --lens-on-glass: rgba(118, 118, 128, .28); --track: rgba(118, 118, 128, 0);
    /* One line per edge: the outer one, from the shadow tokens. The inset rims would double it, and bars would cover them. */
    --glass-rim: inset 0 0 0 0 transparent, inset 0 0 0 0 transparent, inset 0 0 0 0 transparent; --sheet-rim: inset 0 0 0 0 transparent; --tint-rim: inset 0 0 0 1px #003d82;
    --card-shadow: 0 0 0 1px var(--edge); --control-shadow: 0 0 0 1px var(--edge); --thumb-shadow: 0 0 0 1px var(--edge);
    --capsule-shadow: 0 0 0 1px var(--edge), 0 12px 32px rgba(0, 0, 0, .14); --pop-shadow: 0 0 0 1px var(--edge), 0 24px 64px rgba(0, 0, 0, .22);
    --fill: rgba(118, 118, 128, .16); --fill-strong: rgba(118, 118, 128, .28);
  }
}
@media (prefers-contrast: more) and (prefers-color-scheme: dark) {
  :root {
    --text-2: #c7c7cc; --text-3: #a1a1a6; --edge: #aeaeb2; --sep: rgba(255, 255, 255, .4); --on-glass-2: #f5f5f7;
    --glass-bg: #000; --glass-thick-bg: #000; --clear-bg: #000; --clear-bg-hover: #1c1c1e; --clear-bg-active: #2c2c2e;
    --lens: #3a3a3c; --lens-live: #3a3a3c; --lens-on-glass: #3a3a3c; --tint-rim: inset 0 0 0 1px #9cc8ff;
    --capsule-shadow: 0 0 0 1px var(--edge); --pop-shadow: 0 0 0 1px var(--edge);
  }
}
/* Less motion: nothing slides, springs or scales; states change at once. */
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after { animation-duration: .01ms !important; animation-iteration-count: 1 !important; transition-duration: .01ms !important; scale: none !important; }
}
/* Forced colours: the system paints; Easel only makes sure every edge and every state is drawn with a line.
   The tokens are answered here; the lines for buttons and the switch are in section 7, after the rules they correct. */
@media (forced-colors: active) {
  :root {
    --ambient: none; --glass-filter: none; --glass-thick-filter: none; --glass-bar-filter: none; --scrim-filter: none; --glass-sheen: none; --glass-thick-sheen: none;
    /* A forced background keeps the alpha it was given, so every glass is made solid here. */
    --glass-bg: Canvas; --glass-thick-bg: Canvas; --glass-bar-bg: Canvas; --clear-bg: Canvas; --clear-bg-hover: Canvas; --clear-bg-active: Canvas;
    --lens: Highlight; --lens-live: Highlight; --lens-solid: Highlight; --lens-on-glass: Highlight;
  }
}

/* ----- 3. The ambient backdrop -----
   One fixed layer under the whole page, so glass has colour to carry. It never moves and never repaints. */
body::before {
  content: ""; position: fixed; inset: 0; z-index: -1; pointer-events: none;
  background: var(--ambient);
}

/* ----- 4. Focus: one ring, for every control ----- */
:focus-visible { outline: 2px solid var(--focus); outline-offset: 2px; }

/* ----- 5. Buttons -----
   In the content layer a button is a filled capsule (no glass: it lies on a card). The bar and the page header
   turn theirs into glass by setting --btn-bg and --btn-shadow (see "glass control" in SPEC.md). */
.btn {
  --btn-bg: var(--fill); --btn-bg-hover: var(--fill-strong); --btn-bg-active: var(--fill-strong); --btn-shadow: 0 0 0 0 transparent;
  display: inline-flex; align-items: center; justify-content: center; gap: 6px; font: inherit; font-size: 13px; font-weight: 600;
  color: var(--text); background-color: var(--btn-bg); border: 0; border-radius: var(--r-full); min-height: 32px; padding: 0 14px;
  box-shadow: var(--btn-shadow); cursor: pointer; white-space: nowrap; text-decoration: none; -webkit-tap-highlight-color: transparent;
  transition: background-color var(--t-fast), box-shadow var(--t-fast), opacity var(--t-fast), scale var(--t-slide) var(--spring);
}
.btn:hover { background-color: var(--btn-bg-hover); text-decoration: none; }
/* Pressed: goes in fast, comes back on the spring. */
.btn:active { background-color: var(--btn-bg-active); scale: .96; transition-duration: var(--t-press); }
.btn:disabled { opacity: .45; cursor: default; scale: none; }
/* A button that is switched off answers neither the pointer nor a press, whatever kind it is. */
.btn:disabled:hover, .btn:disabled:active { background-color: var(--btn-bg); }
/* Tinted glass: one per context. */
.btn.primary {
  --btn-bg: var(--accent); --btn-bg-hover: var(--accent-hover); --btn-bg-active: var(--accent-hover); --btn-shadow: var(--tint-rim), var(--tint-shadow);
  color: var(--on-accent); background-image: var(--tint-shade);
}
/* A second emphasis: colour in the words, never in a second background. */
.btn.tint { color: var(--link); --btn-bg: var(--accent-soft); --btn-bg-hover: var(--accent-soft); --btn-bg-active: var(--accent-soft); }
.btn.small { min-height: 28px; padding: 0 11px; }
.btn.big { min-height: 40px; padding: 0 20px; font-size: 15px; }
.btn.icon { width: 32px; padding: 0; }
.btn.icon .ic { width: 16px; height: 16px; }
.btn.busy .ic { animation: spin .9s linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }
/* "Continue with ChatGPT", in ChatGPT's own black and white: a brand mark, so it is solid, not tinted glass. */
.btn.gpt { --btn-bg: #000; --btn-bg-hover: #000; --btn-bg-active: #000; --btn-shadow: inset 0 1px 0 rgba(255, 255, 255, .22), 0 1px 2px rgba(0, 0, 0, .2), 0 4px 12px rgba(0, 0, 0, .16); color: #fff; background-image: none; }
@media (prefers-color-scheme: dark) { .btn.gpt { --btn-bg: #fff; --btn-bg-hover: #fff; --btn-bg-active: #fff; --btn-shadow: inset 0 -1px 0 rgba(0, 0, 0, .12), 0 1px 2px rgba(0, 0, 0, .4); color: #000; } }

/* ----- 6. Switch -----
   A filled track in the content layer; the thumb is the one bright moving part, and it stretches while pressed. */
.switch { display: inline-flex; align-items: center; cursor: pointer; user-select: none; min-height: 30px; -webkit-tap-highlight-color: transparent; }
.switch input { position: absolute; opacity: 0; width: 1px; height: 1px; }
/* Off, the track is a faint grey on a near-white card: the ring is what shows where the switch is. */
.switch .track {
  position: relative; width: 40px; height: 22px; border-radius: var(--r-full); background: var(--fill-strong); flex: none;
  box-shadow: inset 0 0 0 1.5px var(--edge); transition: background-color var(--t), box-shadow var(--t);
}
.switch .track::after {
  content: ""; position: absolute; top: 2px; left: 2px; width: 24px; height: 18px; border-radius: var(--r-full); background: #fff;
  box-shadow: 0 0 0 .5px rgba(0, 0, 0, .06), 0 1px 3px rgba(0, 0, 0, .25), inset 0 -1px 0 rgba(0, 0, 0, .04);
  transition: translate var(--t-slide) var(--spring), width var(--t-fast) var(--ease);
}
.switch input:checked + .track { background: var(--switch-on); box-shadow: inset 0 0 0 1.5px transparent; }
.switch input:checked + .track::after { translate: 12px 0; }
.switch:active input:not(:disabled) + .track::after { width: 28px; }
.switch:active input:not(:disabled):checked + .track::after { translate: 8px 0; }
.switch input:focus-visible + .track { outline: 2px solid var(--focus); outline-offset: 2px; }
.switch input:disabled + .track { opacity: .45; }

/* ----- 7. Forced colours: buttons and the switch -----
   Last in the foundation, because these rules have the same weight as the ones above and must come after them. */
@media (forced-colors: active) {
  .btn { border: 1px solid ButtonText; }
  .btn.primary { background: Highlight; color: HighlightText; border-color: Highlight; box-shadow: none; forced-color-adjust: none; }
  .btn:disabled { border-color: GrayText; color: GrayText; opacity: 1; }
  .switch .track { forced-color-adjust: none; background: Canvas; border: 1px solid ButtonText; box-shadow: none; }
  .switch .track::after { top: 1px; left: 1px; background: ButtonText; box-shadow: none; }
  .switch input:checked + .track { background: Highlight; border-color: Highlight; box-shadow: none; }
  .switch input:checked + .track::after { background: HighlightText; }
}
```

---

## 4. Recipes

Each recipe is a handful of declarations because the tokens carry the material. Apply them to the selectors named in §5/§6; do not invent utility classes (the markup does not change).

### 4.1 Surfaces

```css
/* R1 · Regular glass, on the element. For a surface that appears and disappears as a whole: .toast */
background: var(--glass-sheen), var(--glass-bg);
-webkit-backdrop-filter: var(--glass-filter); backdrop-filter: var(--glass-filter);
box-shadow: var(--glass-rim), var(--capsule-shadow);
--text-2: var(--on-glass-2);            /* every secondary word inside follows */

/* R1b · Regular glass that fades in and out: the capsule. The glass is a layer of its own (::before), so its
   opacity can change while the blur never does. The host carries the outer shadow, the layer the rim. */
.host { position: relative; isolation: isolate; box-shadow: 0 0 0 0 transparent; transition: box-shadow var(--t) ease; }
.host::before {
  content: ""; position: absolute; inset: 0; z-index: -1; border-radius: inherit; pointer-events: none;
  background: var(--glass-sheen), var(--glass-bg);
  -webkit-backdrop-filter: var(--glass-filter); backdrop-filter: var(--glass-filter);
  box-shadow: var(--glass-rim);
  opacity: 0; visibility: hidden; transition: opacity var(--t) ease, visibility 0s linear var(--t);
}
.on .host { box-shadow: var(--capsule-shadow); --text-2: var(--on-glass-2); }
.on .host::before { opacity: 1; visibility: visible; transition-delay: 0s; }
/* visibility: hidden is what makes the layer free while it is not shown (verified: no backdrop surface at the top of the page). */

/* R2 · Thick glass: dialog (todo.css), dialog.sheet.narrow, .tour-card */
background: var(--glass-thick-bg);
-webkit-backdrop-filter: var(--glass-thick-filter); backdrop-filter: var(--glass-thick-filter);
box-shadow: var(--sheet-rim), var(--pop-shadow);
border-radius: var(--r-xl);

/* R3 · Bar glass: .sheet-head and .sheet-foot of the large sheet. No rim: it is part of the sheet, edge to edge. */
position: sticky; top: 0; /* or bottom: 0 */ z-index: 2;
background: var(--glass-bar-bg);
-webkit-backdrop-filter: var(--glass-bar-filter); backdrop-filter: var(--glass-bar-filter);
box-shadow: 0 .5px 0 var(--sep);        /* foot: 0 -.5px 0 var(--sep) */

/* R4 · Solid sheet: dialog.sheet (large), .chat. A place to read. */
background: var(--surface);
box-shadow: var(--sheet-rim), var(--pop-shadow);
border-radius: var(--r-xl);

/* R5 · Content card: .list .card .stat .empty .point .setup, and .pick in todo.css. Unchanged in kind. */
background: var(--surface); border-radius: var(--r-l); box-shadow: var(--card-shadow);

/* R6 · Scroll edge: .bar::before. The page's own backdrop again, faded out downwards. */
content: ""; position: absolute; left: 0; right: 0; top: 0; height: 96px; pointer-events: none;
background: var(--ambient), var(--bg);
-webkit-mask-image: linear-gradient(#000 0, #000 24px, transparent); mask-image: linear-gradient(#000 0, #000 24px, transparent);
opacity: 0; transition: opacity var(--t) ease;       /* 1 when scrolled */
```

Rules that keep glass working (each one was a real failure mode in the lab or is a documented Chrome behaviour):
- **Never put `opacity` below 1, `filter`, `mask`, `clip-path`, `mix-blend-mode` or `will-change` for any of these on an ancestor of a glass surface.** That ancestor becomes the root of what the glass can see, and it blurs nothing. In particular: do not fade `.tour` in (animate `.tour-card`), do not give `.bar` or `.pill` a backdrop-filter or a mask of their own, and nothing glass ever goes inside `#app` (its `.enter` animation fades it).
- A glass element is always `position` fixed, sticky or absolute over other content. If it is in normal flow on the page, it is clear glass (R7), not R1.
- Glass text colours: `--text` always; `--text-2` only through the scoped `--on-glass-2` on R1; never `--link`, `--red`, `--orange`, `--green` on R1.

### 4.2 Controls

```css
/* R7 · Glass control (clear glass): a control resting on the page. Bar buttons and tab track at the top of the
   page, .chip, .top .btn. For a .btn it is four custom properties: */
--btn-bg: var(--clear-bg); --btn-bg-hover: var(--clear-bg-hover); --btn-bg-active: var(--clear-bg-active);
--btn-shadow: var(--glass-rim), var(--control-shadow);
/* for anything else (.chip, .tabs): */
background-color: var(--clear-bg); box-shadow: var(--glass-rim), var(--control-shadow); border-radius: var(--r-full);

/* R8 · Plain control on glass: buttons inside the capsule, the toast's button. Marks on the glass, a fill only on hover/press. */
--btn-bg: transparent; --btn-bg-hover: var(--on-glass-hover); --btn-bg-active: var(--on-glass-active);
--btn-shadow: 0 0 0 0 transparent, 0 0 0 0 transparent, 0 0 0 0 transparent, 0 0 0 0 transparent, 0 0 0 0 transparent, 0 0 0 0 transparent;
color: var(--text);
/* six empty shadows, so the six of R7 (three rim, three shadow) fade out pairwise instead of jumping */

/* R9 · Tinted glass: .btn.primary (foundation). Solid --accent, a shade that only darkens downwards, a bright
   top rim, a soft blue shadow. Never translucent, never with a white sheen: white on --accent is 4.70:1. */

/* R10 · Content button: .btn as it comes (foundation). A grey filled capsule; for anything lying on a card or a sheet. */

/* R11 · Lens / thumb: the tab selection, .seg-thumb, the switch thumb. A thin bright layer, not glass. */
background: var(--lens);  /* on glass or a glass track */   /* var(--lens-solid) on a filled track (.seg) */
box-shadow: var(--thumb-shadow); border-radius: var(--r-full);
transition: <position> var(--t-slide) var(--spring), scale var(--t-fast) var(--ease), background-color var(--t-fast);
/* held down, it lifts: */ scale: 1.06 1.14; background: var(--lens-live);   /* .seg-thumb: scale 1.03 1.1 only */

/* R12 · Input (well): every text field and select. Unchanged in kind: the ring is its edge (3:1). */
background: var(--fill); border: 0; border-radius: var(--r-m); box-shadow: inset 0 0 0 1px var(--edge);
/* focus: */ outline: 2px solid var(--focus); outline-offset: 0;
```

### 4.3 States, for every control

| State | Content button (R10) | Glass control (R7) | Plain on glass (R8) | Tinted (R9) | Chip | Card that is a button (`.stat`, `.pick` in todo) |
|---|---|---|---|---|---|---|
| Rest | `--fill` | `--clear-bg`, rim, `--control-shadow` | transparent | `--accent` + shade, `--tint-rim`, `--tint-shadow` | as R7 | `--surface`, `--card-shadow` |
| Hover | `--fill-strong` | `--clear-bg-hover` | `--on-glass-hover` | `--accent-hover` | `--clear-bg-hover` | adds `inset 0 0 0 1px var(--sep)` |
| Pressed | same + `scale: .96` | `--clear-bg-active` + `scale: .96` | `--on-glass-active` + `scale: .96` | `--accent-hover` + `scale: .96` | `scale: .95` | `scale: .97` (`.pick`: .98) |
| Focus | the one ring: 2px `--focus`, offset 2px (inputs: offset 0; `button.check`: −4px; `.row .link`: −3px, radius `--r-m`) | | | | | |
| Disabled | `opacity: .45`, no scale, `cursor: default` | same | same | same, hover colour pinned to `--accent` | — | `cursor: default`, no hover, no scale |
| Selected | — | — | — | — | on: glass · off: transparent, 1px `--edge`, `--text-2`, hollow swatch | `--card-shadow`, `inset 0 0 0 2px var(--accent)`, a wash of `--accent-soft` (as `background-image`, so the surface stays opaque) |

Press timing is the same everywhere: `transition-duration: var(--t-press)` on `:active` (in fast), the element's own `scale var(--t-slide) var(--spring)` on release (back on the spring). Use the `scale` and `translate` properties, not `transform`, for press and slide: they do not fight a `transform` used for placement.

### 4.4 The reader's settings

All four are answered in the foundation by changing tokens; a component built only from tokens needs nothing more. What each file adds itself is listed here.

| Setting | What happens (foundation) | What each file must add |
|---|---|---|
| `prefers-reduced-transparency: reduce` | ambient off; every glass becomes its `*-solid` colour; filters `none`; rims and shadows stay. `lab/shots/fallback-reduced-transparency-light.png`, `-dark.png` | nothing |
| `@supports not (backdrop-filter: blur(1px))` | the three filtered glasses become solid | nothing |
| `prefers-contrast: more` | ambient off; all glass opaque white/black; every rim and shadow token becomes a 1px `--edge` line; `--text-2`, `--edge`, `--sep` strengthened. `fallback-contrast-more-light.png`, `-dark.png` | nothing |
| `prefers-reduced-motion: reduce` | all durations ~0, `scale: none` | nothing; do not add motion that is not a transition or animation |
| `forced-colors: active` | (the control rules are the foundation's last section, after the rules they correct: review, F-1) glass tokens become `Canvas` (a forced background keeps its alpha, so translucent glass would stay see-through: seen in the lab); buttons and switch get lines and `Highlight` states. `fallback-forced-colors.png`, `-sheet.png` | The block at the end of `lab/glass.css` (dashboard) and of `lab/settings.css` (todo.css), as lab: a 1px `CanvasText` border on every surface that was defined by a shadow; `Highlight`/`HighlightText` for the tab lens, the seg thumb, a checked circle, a selected tile; `forced-color-adjust: none` on course-colour dots; the scroll edge off. **This also fixes a bug that is live today:** in forced colours every row's circle shows a check mark, because its `color: transparent` is overridden. |

---

## 5. dashboard.css, top to bottom

Line numbers are today's file. "Unchanged" means: keep every declaration, only swap a literal for its token where §3 names one.

### 5.1 Tokens and base (lines 1–103)
- **1–81 `:root`, dark `:root`** → the foundation. The line `:root {` and the dark media query the tests look for are in it.
- **83–97 `*`, `html`, `body`, headings, links** unchanged. `body` keeps `background: var(--bg)`; the ambient field is the foundation's `body::before`. Do not give `body` a `transform`, `filter` or `overflow` other than visible.
- **98 `:focus-visible`** → delete; the foundation's is the one.
- **99–100 `.skip`** `z-index: var(--z-skip)`. It is a `.btn` that appears over the bar: `--btn-bg: var(--surface); --btn-bg-hover: var(--surface); --btn-bg-active: var(--surface); --btn-shadow: var(--capsule-shadow);`.
- **101–103 `[hidden]`, `.ic`, `.sr`** unchanged.

### 5.2 Top bar (105–154) — all as lab
The one place where the layout numbers change, so here they are in full.

- **`.bar`** `z-index: var(--z-bar)`; padding `8px 12px` stays. New `.bar::before` = R6, shown by `.scrolled .bar::before { opacity: 1; }`.
- **`.pill`** `padding: 4px` (was `6px 8px`), `position: relative; isolation: isolate`, radius `--r-full`, `gap: 6px`. Background and backdrop-filter leave the element; the glass is `.pill::before` = R1b, switched by `.scrolled`. `transition: flex-grow var(--t-morph) var(--ease), box-shadow var(--t) ease`. `.scrolled .pill { flex-grow: 0; box-shadow: var(--capsule-shadow); --text-2: var(--on-glass-2); }`. The bar is 60px high in both states and the capsule 44px, as today.
  - **At the top of the page** the pill is invisible and every control in it is its own glass control on the page (zero backdrop-filters: verified).
  - **Scrolled** the pill is the one glass; the controls inside become plain (R8) and the tab track loses its fill. Cross-fade only: nothing changes size vertically.
- **`.brand`** `margin: 0 6px 0 4px`. **`.glyph`** unchanged (28px, the brand's dark tile, `--r-s` → circle when scrolled) with `transition: border-radius var(--t-morph) var(--ease)`; dark mode adds a hairline so it holds against dark glass: `box-shadow: 0 0 0 .5px rgba(255,255,255,.22), inset 0 .5px 0 rgba(255,255,255,.35)`.
- **`.wordmark`, `.fold`, `.fold.after`, `.fold.n`, `.scrolled .fold`** unchanged; durations become `var(--t-morph)` / `var(--t-fast)`. `--t-morph` must stay ≤ .5s: the tour re-measures the bar 600 ms after a step.
- **`.tabs`** the track: `position: relative; padding: 3px; gap: 2px; border-radius: var(--r-full)` + R7; `.scrolled .tabs` transparent with six empty shadows (as lab).
- **`.tabs button`** `position: relative; z-index: 1; min-height: 30px; padding: 0 13px; border-radius: var(--r-full)`; colours and weights unchanged (500 `--text-2` → 600 `--text` when selected). The selected tab's own `background: var(--fill)` goes.
- **The lens.** Without anchor positioning (Chrome 120–124): the selected button itself is the lens, `background: var(--lens); box-shadow: var(--thumb-shadow)`, no slide: today's behaviour with the new look. Inside `@supports (anchor-name: --tab)` (Chrome 125+): the selected button gets `anchor-name: --tab` and no background; `.tabs::before` is the lens (R11), positioned with `position-anchor: --tab; left: anchor(left); right: anchor(right); top: anchor(top); bottom: anchor(bottom)` and `transition: left var(--t-slide) var(--spring), right var(--t-slide) var(--spring), …`. Verified in Chrome 153: 3px → 90px after 90 ms → 157px settled when Updates is chosen; it also follows the tabs as their counts fold. `.tabs:active::before` lifts (R11). No script, no extra element.
- **`.tabs .n`, `.n.new`, `.n:empty`** unchanged. `.n.new` is link-coloured: allowed, because counts are folded away whenever the tabs are on regular glass (scrolled, or any width ≤ 760px) and the track at the top is clear glass.
- **`.pill .rule`** unchanged; scrolled margin `0 2px 0 -2px`.
- **`.sync`, `.sync .fold`, `.scrolled .sync`, `.dot`, `.dot.stale`, `.dot.bad`** unchanged. At the top the words stand on the page in `--text-2`; scrolled only the dot is left.
- **`.pill .btn`** `min-width: 36px; min-height: 36px; padding: 0 15px; gap: 0` (the 6px between icon and label is the fold's own `margin-left`, so a folded button is a true 36px circle; today's is 38px wide with its icon 3px off centre). `.pill .btn:not(.primary)` = R7. `.pill .btn.icon { width: 36px; padding: 0 }`. `.scrolled .pill .btn { padding: 0 10px }`, `.scrolled .pill .btn:not(.primary)` = R8. Transition list and the `:active` durations as lab.
  - **Refresh, Settings**: glass circles at the top, plain marks on the capsule.
  - **Add item** (`.btn.tint`): glass with the label in `--link` at the top (colour in the words); a plain `--text` plus on the capsule (R8 sets `color: var(--text)`).
  - **Ask Easel** (`.btn.primary`): tinted glass in both states, the one coloured background of the bar. When AI is off the script removes `primary` and it becomes an ordinary bar control: nothing to do.
  - **`.btn.busy .ic`** spins as today.

### 5.3 Segmented control (156–167) — as lab
Track: `--fill`, `padding: 2px`, `--r-full` (was `--r-m`). `.seg-thumb`: `--lens-solid`, `--r-full`, `--thumb-shadow`, `transition: transform var(--t-slide) var(--spring), scale var(--t-fast) var(--ease)`; `.seg:active .seg-thumb { scale: 1.03 1.1; }`. Buttons `--r-full`, everything else unchanged. `--n` and `--i` still arrive through `el.style`.

### 5.4 Buttons (169–186)
Delete `.btn` … `@keyframes spin`: the foundation has them. **`.linkish`** unchanged.

### 5.5 Page (188–192)
`.wrap` padding-top 20 → **28px** (760px and below: 12 → **20px**), so nothing on the page is under a bar control before the capsule has formed. `.hero` margin-top 18 → **10px**, so the greeting stays where it is. `#app:focus`, `#app.enter`, `@keyframes view-in` unchanged (`var(--t)`).

### 5.6 Banners (194–205)
Unchanged: soft colour, `--r-l`, no glass (they are content). `.banner .btn`: `--btn-bg: var(--surface); --btn-bg-hover: var(--surface); --btn-bg-active: var(--surface); --btn-shadow: var(--control-shadow); color: var(--text)`. `lab/shots/dash-05-lens-pressed-banner.png`.

### 5.7 Hero (207–212)
Type only; unchanged but for the margin in 5.5. It stands on the ambient field: `--text-2` holds 4.77 at the field's most tinted point.

### 5.8 Stat tiles (214–230) — as lab
R5 with `--r-l`. Press: `scale: .97` on the spring (was `transform: scale(.98)`). `.stat.on`: ring as today plus `background-image: linear-gradient(var(--accent-soft), var(--accent-soft))`. `.n`, `.l`, `.alert`, `.ec`, `.zero`, `.filters .only` unchanged.

### 5.9 Filters, chips, switch (232–252) — as lab
- **`.chip`** = R7, `--r-full`; hover `--clear-bg-hover`; press `scale: .95`. `.chip .sw` unchanged. **`.chip.off`** unchanged (transparent, 1px `--edge`, `--text-2`, hollow swatch): on is raised glass, off is a flat outline, and the swatch says it a second way.
- **`.spacer`** unchanged.
- **`.switch`** from the foundation; the file adds only `.switch { gap: 9px; font-size: 13px; color: var(--text-2); }`. New geometry: track 40×22 (was 36×22), thumb a 24×18 capsule that travels 12px on the spring and stretches to 28px while held. Track ring and `--switch-on` unchanged.

### 5.10 Section heads (254–268)
`section`, `h2`, `.count`, `h2.danger`, `.head`, `.end`, `.hint`, the spacing rules, `h3`, `.sub`, `.tag`, `.page-title`, `.page-sub`: unchanged.

### 5.11 Grouped lists and rows (270–327) — as lab
- **`.list`** R5, `--r-l`. **`.row`**, separators, **`.row:hover`** (`--hover`), **`.lead`**, **`.cdot`**, **`.tick`**, **`.tick.canvas`** unchanged.
- **`button.check`**: ring, hover wash, filled when on: unchanged. Motion: `scale` on `--spring-bouncy` (the one place for the 7% spring: a done mark may be a little pleased), `:active { scale: .86 }`.
- **`.row .link`**, focus (`outline-offset: -3px; border-radius: var(--r-m)`), **`.main`, `.title`, `.meta`, `.note`** unchanged.
- **`.badge`**, `.ec`, `.done`, `.new`: unchanged, `--r-full`.
- **`.when`**, `.t`, `.r`, `.soon`, `.late`, **`.chev`**, **`.row.done`**, **`.row.muted`**, **`.row .side`**, **`.plain`**, **`.logrow`**: unchanged.

### 5.12 Empty states, disclosures (329–341)
`.empty` R5 `--r-l`; `.orb`, `.orb.neutral`, `b`/`h1`, `.btn` unchanged. `details.more`, `summary`, the chevron turn: unchanged (`var(--t-fast) var(--ease)`).

### 5.13 Toast (343–351) — as lab
R1, a capsule: `min-height: 44px; padding: 6px 6px 6px 18px; border-radius: var(--r-full); color: var(--text); font-weight: 500; z-index: var(--z-toast)`. Placement moves from `transform` to `translate: -50% 0`. Its button is R8 with a resting fill: `background: var(--on-glass-hover)`, hover `--on-glass-active`, `color: var(--text)`, 32px high, `--r-full` (it was link-coloured text; link colour fails on regular glass, §2.3). Entrance: `toast-in var(--t-slide) var(--spring)` from `opacity: 0; translate: -50% 12px; scale: .96`. `lab/shots/toast-light.png`, `toast-dark.png`.

### 5.14 First run and tour (353–374)
- **`.points`, `.point`** R5 `--r-l`; `.orb`, `b`, `span` unchanged.
- **`.tour`** `z-index: var(--z-tour)`; never animate it (§4.1).
- **`.tour-hole`** radius `calc(var(--r-l) + 6px)` (the list's 20 plus the 6px it stands off), `box-shadow: 0 0 0 1px rgba(255,255,255,.45), 0 0 0 200vmax var(--dim)`; its four transitions unchanged (`var(--t) var(--ease)`).
- **`.tour-card`** R2; padding 20px; its `top`/`left` transitions unchanged. `h2`, `p`, `.tour-foot`, `.count`, `.btn`, `.linkish` unchanged: Next is the tinted one, Back a content button, Skip a link (thick glass carries `--link`). `lab/shots/tour-light.png`, `tour-dark.png`.

### 5.15 Footer (375–384)
Unchanged.

### 5.16 Class cards (386–456)
- **`.cards`** unchanged. **`.card`** R5, `--r-l`, padding 18px. `.code`, `.name` unchanged.
- **`.grades`**, **`.gtile`** (`--fill`, `--r-m`), `.gtile.calc` (`--accent-soft`), `.k`, `.n`, `.g`, `.sk-line`: unchanged.
- **`.verdict`**, `.same`, `.differs`: unchanged.
- **`details.calc`**, **`.calc-rows`** and its cells: unchanged.
- **`.targets`**, **`.target`** (`--r-s`; pressed `--accent-soft`; hover `--hover`), `.out`, `.l`, `.c`, `.r`: unchanged.
- **`.need`**, `.other`, its input = R12 with `--r-s` (it is 30px high inside a line of text), `.answer`: unchanged.
- **`.pick`** (the grade pill in the sentence): a content control, `--fill` → `--fill-strong` on hover, `--r-full`; add the press (`scale: .96`). Chevron unchanged.
- **`.need .targets`** `--r-m` box with `padding: 4px` and the 1px `--sep` ring: unchanged (concentric with `.target` now: 12 − 4 = 8).
- **`.fine`**, `.need-rows .row-btn`, **`.cap`**, **`ul.weights`**, `.gap`, **`.links`**, **`.syl`**, `summary`, **`.keylines`**: unchanged.

### 5.17 Setup and the first screen (458–472, 711–742)
- **`.setup`** R5 with `--r-xl` (28) and its 28px padding; **`.setup.first`** 32px padding. `h1`, `h2`, `.lede`, `ol`, `li`, the step numbers: unchanged.
- **`code`** `border-radius: var(--r-xs)` (was `--r-s`; the same 6px todo.css has).
- **`.status`**, **`.pulse`**, `@keyframes pulse`: unchanged.
- **`.unconnected .brand`, `.unconnected .wordmark`**: unchanged. With nothing else in it the bar is the glyph and the name on the page; when scrolled they sit in a short capsule.
- **`.setup .connect`**: the input = R12, 44px high, `--r-m`; the button (`.btn primary` once an address can be sent) 44px, `--r-full`: the tinted action of the first screen.
- `.form-error`, `.help`, `.promise`, `details.more` in setup, **`.setup .found`** (`--accent-soft`, `--r-l`), `.setup.first ~ .points`, **`.chat-plan`**, the 560px block: unchanged.

### 5.18 Skeletons (474–480)
Unchanged: `--fill`, `--r-l` / `--r-m`, the same pulse. No shimmer: a skeleton is content waiting, not a control.

### 5.19 Sheets (482–521) — as lab
- **`dialog.sheet`** (the large one) = R4. `overflow: hidden` on the closed state stays.
- **`dialog.sheet[open]`** changes from a flex column to **`display: block; overflow-y: auto; overscroll-behavior: contain; scroll-padding: 96px 0 76px;`**: the dialog itself scrolls, so its content can pass under its bars. `.sheet-body` loses `overflow-y` and `overscroll-behavior`. Add `scrollbar-width: thin; scrollbar-color: var(--fill-strong) transparent` to the dialog (*inferred*: classic scrollbars on Windows and ChromeOS run the dialog's full height; not seen in the lab, which has overlay scrollbars).
- **`dialog.sheet::backdrop`** `background: var(--backdrop)`, **no blur** (a full-window blur is the single most expensive thing in today's file, and the dim alone carries the depth).
- **Entrance** `sheet-in var(--t-sheet) var(--spring)` from `opacity: 0; translate: 0 16px; scale: .97`; `fade-in var(--t-fast) ease-out`.
- **`.sheet-head`** = R3 at `top: 0` (padding unchanged). `.spacer`, `h2`, `h2:focus` unchanged; `.open` 36px, unchanged (the sheet's tinted action); the close button `width: 36px; min-height: 36px`.
- **`.sheet-body`** padding unchanged; `h3` unchanged.
- **`.sheet-actions`** unchanged (content buttons).
- **`.sheet-foot`** = R3 at `bottom: 0`; its buttons unchanged (36px content buttons; the `.form-error` note in it is red on bar glass: holds, §2.3).
- **`dialog.sheet.narrow`** (Add item) = R2 as a whole; its head is not a bar: `.sheet.narrow .sheet-head { position: static; background: none; backdrop-filter: none; box-shadow: none; padding-bottom: 4px; }`. `lab/shots/narrow-light.png`, `narrow-dark.png`.
- **`.sheet .toast`**: the dialog scrolls now, so `position: absolute` would scroll away. As lab: `position: sticky; left: auto; bottom: 72px; translate: none; width: fit-content; max-width: calc(100% - 32px); margin: -44px auto 0; animation-name: toast-in-sheet;` (the negative margin is its own height, so it takes no room). `lab/shots/sheet-02-scrolled-toast-light.png`.
- **`.sheet-status`**, **`textarea.prompt`** (R12, `--r-m`, mono), **`.files`** (`--fill`, `--r-m`) and its rows, **`details.checks`**: unchanged.

### 5.20 Assignment sheet parts (523–593)
All content on a solid sheet: unchanged, with the new radii through the tokens. `.facts`, `.fact` (`--r-m`), `.k`, `.v`, `.late`, `.ok`, `.s`, `.facts-more`; `.whatif`, `.wi-in` and its input (R12, `--r-m`, 36px), `.unit`, `.wi-out`, `.wi-rows` and cells, `.wi-note`; `.todo`, `.todo-summary`, `.plain-text`; `.found-list`, `.found` (`--r-m`), `.found-src`, `.found-quote`, `.found-links`; `ol.steps`; `.callout` (`--r-m`); `.ai-note`; `.sk-line`; `details.disclose` (`--r-l`, 1px `--sep` ring, hover `--hover`), `.more-parts`, its `summary`, `.orb`, `.ttl`, `.sub`, `.inner`; `.note.ai`.

### 5.21 Forms (595–612) — as lab
`.form`, `.two`, `.field`, `label`, `.help` unchanged. `input`, `select` = R12 (`--r-m`, 40px); the select's data-url chevron stays exactly as it is (it is the file's one allowed url). Focus rule unchanged. `.form-error`, `.form-actions` and its 36px buttons unchanged.

### 5.22 Chat (614–650) — as lab
- **`.chat`** = R4; `z-index: var(--z-chat)`; entrance `chat-in var(--t-sheet) var(--spring)` from `opacity: 0; translate: 0 12px; scale: .94` (origin bottom right, as today). No backdrop-filter: it is a place to read, and it stays open while the page scrolls under it.
- **`.chat-head`** padding `14px 14px 12px 20px`, hairline below; `.t`, `.s` unchanged; New chat and Close are content buttons.
- **`.chat-log`** padding `16px 20px`; `.msg`, `.msg.bot` and its lists, `.status`, `.err`, `.chat-empty` unchanged. **`.msg.user`**: solid `--accent`, radius `18px 18px 6px 18px`.
- **`.chat-suggest button`** unchanged (`--accent-soft`, `--r-m`), press `scale: .98` on the spring.
- **`.chat-form`** `padding: 10px`. The field: R12 with `min-height: 36px; padding: 7px 14px; border-radius: 18px`. **`.send`**: `width: 36px; min-height: 36px`, the chat's tinted action; while an answer is written the script removes `primary` and it is a content button with the stop icon.
- **`.chat-plan`** unchanged. `lab/shots/chat-light.png`, `chat-dark.png`.

### 5.23 Width and pointer (652–709, 738–742) — as lab
- **≤ 900px** unchanged (sync words fold; the footer says when Canvas was read).
- **≤ 760px** unchanged, with `.pill .btn { padding: 0 10px }` and `.wrap { padding: 20px 16px 120px }`.
- **≤ 560px** unchanged, plus `.chat { box-shadow: none }` (it fills the window, radius 0). The sheet head still wraps (`flex-wrap`, Open in Canvas on its own line) and stays a sticky bar: `lab/shots/narrow-360-sheet.png`.
- **≤ 430px** `.bar { padding: 8px }`, `.pill { gap: 4px }`, `.scrolled .pill { gap: 2px }`, brand, sync and Settings hidden as today, `.tabs button { padding: 0 10px }`. `lab/shots/narrow-430-top.png`.
- **≤ 400px** the row grid: unchanged.
- **≤ 360px** `.bar { padding: 6px 4px }`, `.pill { gap: 1px; padding: 3px }`, `.tabs { gap: 0; padding: 2px }`, `.tabs button { padding: 0 6px; font-size: 12px }`, `.pill .btn { min-width: 34px; min-height: 34px; padding: 0 9px }`, `.pill .btn.icon { width: 34px }`; the sheet-foot rule unchanged. Fits with 20px to spare: `lab/shots/narrow-360-scrolled.png`, `narrow-360-top-dark.png`.
- **`pointer: coarse`** today's list, plus `.toast button`; `.btn.icon, .pill .btn.icon, .sheet-head .btn.icon, .chat-form .send { width: 44px }`, `.pill .btn { min-width: 44px }`. The capsule grows to 52px; shapes stay capsules.
- **`prefers-reduced-motion`** → delete; the foundation's is the one.
- Add at the end: the `forced-colors` block, as lab.

---

## 6. todo.css, top to bottom (Settings, Privacy, the saved syllabus)

These pages have nothing that floats over content, so they hold **no backdrop-filter at all** except an open dialog. Reference: `lab/settings.css`; pictures `lab/shots/settings-light.png`, `settings-dark.png`, `settings-dialog-light.png`, `settings-dialog-dark.png`.

- **1–5 the header comment** stays, reworded: the tokens and basic controls are now the foundation, the same in both files.
- **6–57 `:root`, dark** → the foundation.
- **59–74 base, links** unchanged. `body::before` (ambient) comes with the foundation.
- **75–78 focus** → the foundation's single rule; delete the dark override.
- **79–80 `[hidden]`, `.sr`** unchanged.
- **83–87 `.top`, `.brand`, `.brand img`, `.spacer`, `main`**: unchanged layout; the header stays in the page (not sticky). `.brand img` radius 7px (concentric with nothing; it is the app icon at 24px). **`.top .btn`** (Back to dashboard) = R7, `min-height: 36px; padding: 0 16px`: the page's one control-layer element, the same glass as the dashboard's bar buttons at the top.
- **90–98 type**: `h1`, `h2`, `h3`, `.eyebrow`, `.sub`, `.lede`, `.fine` unchanged. `code` `border-radius: var(--r-xs)`.
- **101–120 buttons** → the foundation (`.btn`, `.primary`, `.big`, `.gpt`). Keep `.linkish`, `.linkish:hover`, `p .linkish`, `.actions`. **`.btn.gpt`** stays solid black (white in dark): it is ChatGPT's mark, not Easel's primary, so it is not tinted glass; it gets a top rim and a soft shadow so it sits in the same world. Where it stands beside a `.btn.primary`, the blue one is still the only *tinted* action.
- **123–135 switch** → the foundation; keep `.switch { flex: none; }`. Delete the dark focus override.
- **138–150 inputs** `.form`, `.field`, `label`, `.help` unchanged; `.field input` = R12; placeholder, focus, `.form-error`, `:empty` unchanged.
- **153–171 cards and rows** `section`, `section > h2` unchanged. `.card` R5 (`--r-l`, 20px padding). `.card + .card`, `.card > * + *`, `.card p`, `b`, `.set`, `.set-text`, `.set-name`, `.set-note`, the hairline between two settings, `.why`, `.status-line`, `.pulse`: unchanged.
- **174–182 `details.more`** unchanged (the drawn chevron stays drawn; `var(--t-fast) var(--ease)`).
- **185–190 picker** `.picker` unchanged. **`.pick`** R5 (`--r-l`, on the page beside the cards); selected exactly as a selected stat tile: `box-shadow: var(--card-shadow), inset 0 0 0 2px var(--accent); background-image: linear-gradient(var(--accent-soft), var(--accent-soft))`; press `scale: .98` on the spring unless disabled. `.pick-name`, `.pick-how` unchanged.
- **192–196 `.checks`** unchanged.
- **198–207 `ol.steps`** unchanged.
- **208–210 `.cmd`** `--fill`, `--r-m`, padding `6px 6px 6px 14px`; `code` inside unchanged; **`.cmd .btn`** `border-radius: var(--r-xs)` (12 − 6), `--btn-bg` and both state colours `var(--surface)`, `--btn-shadow: var(--control-shadow)`.
- **213–223 dialog** = R2, padding 24px. Entrance and backdrop as the dashboard's sheets (`sheet-in var(--t-sheet) var(--spring)`; `::backdrop` dim only, no blur). `h2`, `p`, `.actions` unchanged; its buttons 36px, `padding: 0 18px`, 14px.
- **226–230 `.prose`** unchanged. Privacy is a page of reading on the ambient field with no card: `--text-2` (the date) holds at least 4.77 there.
- **232–245 media** 560px and coarse unchanged; reduced motion → the foundation. Keep the `@media (pointer: coarse)` block in this file: the test looks for it. Add the `forced-colors` block, as lab.
- **syllabus.css**: no change. Its three rules use tokens that keep their values, and the test's two conditions (72ch, pre-wrap, no font) are untouched.

---

## 7. Markup and script changes

**None.** `dashboard.html`, `settings.html`, `privacy.html`, `syllabus.html`, `dashboard.js`, `assignment-panel.js` and the four page scripts stay byte for byte. In particular:
- the sliding lens is `.tabs::before`, tied to the selected tab by CSS anchor positioning: no element, no measuring script;
- bar items are not regrouped (it would change the tab order; each is its own glass control instead);
- there is no inline `<svg>`;
- the toast in a sheet works with the element the script already appends to `dialog[open]`.

Things the scripts do that the CSS relies on, so they must stay as they are: `scrolled` on the root past 40px (off again under 12px); `aria-selected` on the tabs; `primary` toggled on `#ask` and `.send`; `--n`, `--i`, `--c` set through `el.style`; the toast appended as the last child of an open dialog; the tour re-placing its hole 80 and 600 ms after a step.

Outside the pages: the five store screenshots (`store/screenshots.js`) show the old look and want re-taking once this ships. That is the owner's call, not part of this job.

---

## 8. Motion

| What | Property | Duration | Easing |
|---|---|---|---|
| Hover, colour, fill changes | `background-color`, `color`, `box-shadow` | `--t-fast` .18s | ease |
| Press in | `scale` | `--t-press` .1s | ease |
| Press out | `scale` | `--t-slide` .5s | `--spring` |
| Tab lens, seg thumb, switch thumb | `left`/`right`, `transform`, `translate` | `--t-slide` .5s | `--spring` |
| Check circle | `scale` | `--t-slide` .5s | `--spring-bouncy` |
| Bar ↔ capsule: width, labels folding, glyph | `flex-grow`, `max-width`, `margin`, `padding`, `border-radius` | `--t-morph` .5s | `--ease` |
| Bar ↔ capsule: the glass, the controls' own glass, the scroll edge | `opacity`, `background-color`, `box-shadow` | `--t` .3s | ease |
| Sheet, dialog, chat in | `opacity`, `translate`, `scale` (keyframes) | `--t-sheet` .45s | `--spring` |
| Scrim in | `opacity` | `--t-fast` | ease-out |
| Toast in | `opacity`, `translate`, `scale` | `--t-slide` | `--spring` |
| View change (`#app.enter`), tour hole and card | as today | `--t` .3s | `--ease` |
| Spinner, pulse, skeleton | as today | as today | as today |

There are no exit animations (the scripts remove elements at once); `--ease-exit` is defined for the day one is wanted. A spring's duration is longer than it feels: 95% of the travel is done in the first 40%.

**Never animate:** `backdrop-filter`, `filter`, a blur radius, `mask`, the size of a blurred shadow on a surface larger than a button. The only properties that change on a filtered surface are `opacity`, `translate`, `scale` and, for the capsule, its width during the 500 ms morph.

---

## 9. Performance budget

- **Backdrop-filter surfaces on screen:** 0 at the top of the dashboard and on every todo.css page; 1 when scrolled (the capsule); at most **4** in the worst case (capsule + sheet head + sheet foot + a toast in the sheet). Counted in the lab from computed styles: `[]` at the top, `["pill::before"]` scrolled.
- **Filtered area:** never more than about a quarter of the window. The largest single surface is the 460px dialog. `::backdrop` is not filtered. Nothing full-width is filtered (the scroll edge is a mask over a gradient, not a blur).
- **Static layers that must stay static:** `body::before` and `.bar::before`. No `background-attachment: fixed`, no animation on either beyond the edge's opacity.
- **`will-change`:** none, anywhere. It is not needed for opacity/translate/scale transitions this short, and on an ancestor of glass it breaks the glass (§4.1).
- **Containment:** none added. `.list` keeps `overflow: hidden`; do not add `contain: paint` or `content-visibility` to anything that carries a shadow or holds the row a sheet returns focus to.
- **Shadows:** at most three layers, and the wide ones (`--pop-shadow`, `--capsule-shadow`) only on surfaces that do not resize while visible, except the capsule's 500 ms morph.
- **What gives way first, if a slow machine drops frames** (in this order, each one line): `--glass-bar-filter: none` (sheet bars become the solid surface); `--glass-filter` blur 24 → 16px; `--glass-thick-filter: none`. The design holds at every step, because legibility comes from the tints, not the blur.

Not verified: the cost on a student's laptop. The lab machine is an Apple M5, and headless Chrome there paces frames at a fixed rate whatever the page does, so frame times from it say nothing. See §11, P3.

---

## 10. Build order

Both engineers start with step 1; steps 2–7 are dashboard.css, step 8 is todo.css, and neither waits for the other.

1. Paste the foundation; delete what it replaces (§3). Run `npm test`. Both files now have the ambient field, the new radii through the tokens, the new buttons and switch; nothing else has moved. Look at every page once.
2. dashboard.css: the bar (§5.2) and `.wrap`/`.hero` (§5.5). Check the two states, the morph, the lens, 430 and 360px.
3. Segmented control, stat tiles, chips (§5.3, 5.8, 5.9).
4. Lists, check circle, cards, setup, skeletons (§5.11–5.18): mostly tokens.
5. Toast and tour (§5.13, 5.14).
6. Sheets (§5.19–5.21): the one structural change (the dialog scrolls). Check: a long assignment scrolls under both bars; a short one is as tall as its content with the foot at its end; the title takes focus on opening without the head covering it; Tab to a control under the foot scrolls it into view; a toast inside the sheet; the Add item sheet.
7. Chat (§5.22), then width, pointer and forced colours (§5.23).
8. todo.css (§6): header button, picker, command box, dialog, forced colours.
9. Each: the checklist in §11, in light and dark.

---

## 11. Acceptance checklist

**Tests and constraints**
- T1 `npm test` passes, unchanged. No test was edited.
- T2 `git diff --stat` shows `dashboard.css` and `todo.css` only.
- T3 The top of both files, down to the end of the foundation's switch rules, is byte-identical to `foundation.css` (ignoring dashboard.css's indent). No token is defined anywhere else with another value, except the scoped `--text-2: var(--on-glass-2)` on regular glass and `--btn-*` on controls.
- T4 No `url(` in todo.css or syllabus.css; exactly one in dashboard.css (the select chevron). No `@import`. No new file.

**Material**
- M1 At the top of the dashboard, DevTools shows no element with a computed `backdrop-filter` other than `none` that is visible. Scrolled: exactly one (`.pill::before`).
- M2 Nothing glass contains something glass (inspect: capsule, toast, tour card, both dialogs, sheet bars).
- M3 Each of these has exactly one tinted button, and it is the named one: bar (Ask Easel), large sheet (Open in Canvas), Add item (Add), tour (Next/Done), chat (Send), first screen (Connect), a Settings dialog (its confirming action).
- M4 No link-, red-, orange- or green-coloured text on the capsule or the toast.
- M5 Lists, cards, grade tiles, the large sheet's body and the chat are opaque `--surface` in both schemes.
- M6 The ambient field is visible behind the page in light and dark, does not move when scrolling, and content dissolves into it under the bar with no grey band.

**Shape**
- S1 Every worked example of §3's concentric rule measures as stated (DevTools box model).
- S2 The bar is 60px high and the capsule 44px in both states; nothing in the bar changes height between them.
- S3 A folded bar button is a 36×36 circle with its icon centred.

**Legibility**
- L1 `node tools/contrast.js`, `node tools/measure.js` and `node tools/ambient.js` (after re-taking their pictures) report no value under 4.5; the one line of `contrast.js` that does is `--link` on regular glass, which M4 forbids.
- L2 With a class colour dot, a red "3 days ago" and a 34px title each scrolled under the capsule: every label on it reads cleanly, in light and dark.
- L3 Switch off-state, every input and an off chip show an edge of at least 3:1 against what is around them.

**Motion**
- A1 Choosing a tab slides one lens between the two (Chrome 125+); holding a tab lifts it; with `scrolled` the lens stays aligned while labels fold.
- A2 The bar-to-capsule change is finished 500 ms after crossing 40px, and the tour's hole lands on the tabs (run the tour, step 2).
- A3 A pressed button, chip, tile and circle go in at once and come back with a small overshoot. Nothing bounces more than once.
- A4 In DevTools' animation panel no animation lists `backdrop-filter` or `filter`.

**The reader's settings** (DevTools → Rendering → emulate)
- R1 Reduced transparency: no blur anywhere, every surface solid, layout unchanged.
- R2 More contrast: every floating surface and control has a drawn 1px edge; secondary text is visibly stronger.
- R3 Reduced motion: every state change is immediate; the lens jumps.
- R4 Forced colours: the selected tab, a checked circle versus an unchecked one, a switch on versus off, a selected stat tile and a selected picker card are each told apart; the toast is opaque.
- R5 Keyboard: the focus ring is visible on every control, including on the capsule and in a sheet under its bars; tab order is today's.

**Width and pointer**
- W1 At 1280, 900, 760, 560, 430, 400 and 360px, top and scrolled, light and dark: nothing overflows the window, nothing in the bar touches.
- W2 Touch emulation: every control is at least 44px in one direction; the capsule is still a capsule.

**Performance**
- P1 Scrolling the To Do list on the development machine holds the display's rate with the capsule formed.
- P2 Scrolling a long assignment sheet does the same.
- P3 The same two on the slowest machine at hand, or with DevTools' CPU throttle at 4× and the frame rendering overlay on: no run of frames over 16 ms that is not there with reduced transparency emulated. If there is, apply §9's steps in order and say which.

---

## 12. The lab

Everything is in the folder this file is in. Nothing was written inside the repository.

| File | What it is |
|---|---|
| `foundation.css` | the paste-ready block (§3) |
| `lab/glass.html`, `glass.css`, `glass.js` | the dashboard, restyled, with Easel's selectors. States by address: `?s=scrolled,sheet,narrow,toast,tour,chat,banner,classes,updates,lens,rimlens` and `?y=`, `?sy=` |
| `lab/settings.html`, `settings.css`, `settings.js` | Settings, restyled (`?s=dialog`) |
| `lab/legibility.html`, `legibility.css` | each glass over solid fields and dense words, for measuring |
| `lab/refraction.html`, `.css`, `.js`; `lab/mapdebug.html`, `.css` | the refraction experiments (§2.1) |
| `lab/shots/` | every picture named in this spec, and `legibility-measured.txt` |
| `tools/serve.js` | static server that sends Easel's Content-Security-Policy |
| `tools/shot.js` + `plan-*.json` | screenshots over the DevTools protocol (light/dark and the emulated settings); stops its browser by PID |
| `tools/contrast.js`, `measure.js`, `ambient.js`, `png.js`, `diff.js` | the arithmetic, the pixel measurements of glass and of the ambient field, a picture comparison |
| `tools/check-foundation.js` | the repo's style-test conditions, run against `foundation.css` |
| `tools/spring.js`, `make-refraction.js`, `make-mapdebug.js`, `make-lens.js` | generators for the easings and the experiment pages |

To look again: `node tools/serve.js . 8765` from this folder, then `node tools/shot.js tools/plan-final.json` (and stop the server by the PID in `tools/serve.pid`).

**Verified in Chrome for Testing 153:** every picture; the legibility numbers; the anchor-positioned lens and its transition; zero / one backdrop surface; the CSP behaviour of `url(#…)`; the sticky sheet bars and the toast in a scrolling dialog; reduced transparency, more contrast and forced colours by emulation; widths 430 and 360.

**Inferred, not verified:** behaviour on Chrome 120–124 (features used were checked against their shipping versions: `linear()` 113, `scale`/`translate` 104, `prefers-reduced-transparency` 118, unprefixed `mask-image` 120 with the prefixed twin written beside it; anchor positioning is 125 and sits behind `@supports` with today's static highlight as the fallback); classic (non-overlay) scrollbars in the scrolling dialog; performance on a slow machine; `pointer: coarse` sizes (computed, not photographed); how the springs *feel* (the lab takes stills: the values come from a damped-spring calculation, `tools/spring.js`, and want an eye on a real screen).

---

## 13. Open points for the owner

1. **No constraint needs relaxing.** The offer to allow fragment-only urls is not needed (§2.1).
2. **The sheet now scrolls as a whole** (§5.19). It is CSS only and was exercised in the lab, but it is the one change in this spec that alters behaviour rather than appearance; it gets the most careful review (§10, step 6).
3. **The toast is no longer dark.** It is light glass in light mode and dark glass in dark. If the inverted toast was valued as a signal, say so before step 5; a solid inverted toast is one rule.
4. **Add item in the bar loses its blue background** (blue words on glass instead), so that Ask Easel is the bar's only coloured control. Everywhere else `.btn.tint` looks as it does today.
5. **The switch is 4px wider** with a capsule thumb, in every place it appears.
6. **Store screenshots** will be out of date (§7).
