# SRM Moda — Design System

**Direction:** contemporary editorial fashion retail. One brand, one grid, one accent. Everything below is implemented in
`app/srm-skin.css`; the tokens are the single source of truth and no component should carry a raw colour or font stack.

---

## 1. Atmosphere

An ivory page, charcoal type, and photography doing the talking. Spacious, quiet, unhurried — closer to a printed lookbook than a
marketplace. There is exactly one accent colour, and it is reserved for things you can act on (a button, a price that has been reduced,
the current filter). Structure is drawn with hairlines, not shadows or borders.

| Axis | Setting | Value |
|---|---|---|
| Density | Gallery-airy | 2 / 10 |
| Variance | Offset asymmetric | 7 / 10 |
| Motion | Fluid, restrained | 5 / 10 |

---

## 2. Colour

Every colour is a token on `:root`. No component declares a literal.

| Token | Value | Role |
|---|---|---|
| `--sf-paper` | `#FAF8F3` | Page canvas. Warm ivory. |
| `--sf-paper-2` | `#F1ECE2` | Recessed canvas: image wells, inset strips. |
| `--sf-card` | `#FFFDF8` | Raised surface: forms, slips, panels. Never pure white. |
| `--sf-ink` | `#16130F` | Primary type, ink plates, primary buttons. Off-black, never `#000`. |
| `--sf-ink-2` | `#4E463C` | Body copy, descriptions. |
| `--sf-ink-3` | `#7A7166` | Meta, labels, captions. Lowest text tone on paper. |
| `--sf-taupe` | `#9A8A76` | Secondary rules and quiet marks. Ties to the gold emblem. |
| `--sf-line` | `rgba(22,19,15,.13)` | Structural hairline. |
| `--sf-line-soft` | `rgba(22,19,15,.07)` | Tertiary divider inside a block. |
| `--sf-accent` | `#A8431F` | **The only accent.** Buttons on hover, sale price, active filter, focus ring. |
| `--sf-accent-soft` | `#F5E2D9` | Accent wash behind a small mark. |
| `--sf-positive` | `#34623F` | In stock, delivered. |
| `--sf-negative` | `#A33A2B` | Errors, sold out. |
| `--sf-footer-ink` | `#E8E1D6` | Type on an ink plate. |
| `--sf-footer-muted` | `#B3A99A` | Secondary type on an ink plate. |

**Why terracotta and not taupe as the accent.** The brief suggests muted taupe. The emblem is a gold gradient
(`#E6CFA6 → #A47F4D`); a bronze accent sits too close to that metal and both lose definition. Terracotta `#A8431F` is far enough from
the gold to read as a decided colour, and it clears AA on paper at 6.4:1. Taupe is kept for structure (`--sf-taupe`), which is the
quieter job the brief is actually asking for.

**Banned:** pure `#000`, pure `#FFF` as a page or card fill, purple/blue gradients, neon glows, more than one accent.

---

## 3. Typography

| Role | Face | Variable | Use |
|---|---|---|---|
| Display | Instrument Serif | `--font-display` | Page titles, section heads, product name on detail, closing band. |
| Body / UI | Outfit | `--font-body` | Everything else, including every label and caption. |
| Figures | UI monospace | `--font-mono` | Prices, counts, order numbers, tabular. |

### Scale

| Token | Size | Leading | Tracking | Use |
|---|---|---|---|---|
| `--sf-display-xl` | `clamp(44px, 7vw, 104px)` | 0.90 | `-0.03em` | Collection and page titles |
| `--sf-display-lg` | `clamp(32px, 4.6vw, 64px)` | 0.98 | `-0.025em` | Section heads, closing band |
| `--sf-display-md` | `clamp(30px, 3.4vw, 46px)` | 1.02 | `-0.018em` | Sub-section heads |
| `--sf-body` | `15px` | 1.60 | 0 | Paragraphs, product names |
| `--sf-small` | `13px` | 1.55 | 0 | Meta rows, buttons |
| `--sf-label` | `12px` | 1.50 | 0 | Labels, captions, table heads |

**Rules**

- Tracking is size-specific: display type tightens, body sits at `0`. Never one value for all sizes.
- Labels are the body face, one step smaller, sentence case, **untracked**. No small caps, no uppercase, no `letter-spacing` on a label.
- Figures are tabular everywhere a number can change, so prices and counts never jitter.
- `text-wrap: balance` on every display head.
- No italics inside a roman heading.

---

## 4. Spacing

A 4px scale, and only these values appear in the skin.

| Token | Value | Use |
|---|---|---|
| `--sf-s1` | 4px | Icon offset, hairline inset |
| `--sf-s2` | 8px | Inline gaps |
| `--sf-s3` | 12px | Label to field |
| `--sf-s4` | 16px | Caption rows |
| `--sf-s5` | 24px | Card padding, block gaps |
| `--sf-s6` | 32px | Section internals |
| `--sf-s7` | 48px | Section separation |
| `--sf-s8` | 64px | Major separation |
| `--sf-page` | `clamp(20px, 5.4vw, 88px)` | Page gutter |

Vertical rhythm: a section is `clamp(36px, 5vw, 64px)` of padding top and bottom, with a hairline above its heading.

---

## 5. Geometry

| Token | Value | Use |
|---|---|---|
| `--sf-radius` | `2px` | Inputs, buttons, image wells — effectively square |
| `--sf-radius-mark` | `999px` | Only true circles: the pointer dot, an avatar |
| `--sf-rule` | `1px` | Every divider |

**No pills.** No card shadows. Elevation is expressed by a hairline or a change of surface tone, never by a drop shadow.

---

## 6. Imagery

| Token | Ratio | Use |
|---|---|---|
| `--sf-aspect-card` | 3 / 4 | Product card plate |
| `--sf-aspect-wide` | 3 / 2 | The wide opener in a collection grid |
| `--sf-aspect-hero` | free, `min(720px, 100svh − 96px)` | Hero plate |
| `--sf-aspect-square` | 1 / 1 | Category thumbnails, colour chips |

- `object-fit: cover` with `object-position: 50% 15%` on apparel, so the collar sits inside the frame.
- Two photographs per product: the second wipes across the first on hover, from the left edge (`clip-path: inset(0 100% 0 0)` →
  `inset(0 0 0 0)`, 620ms). Not painted on touch, not animated under reduced motion.
- Image wells are `--sf-paper-2` so a slow load reads as a plate, not a hole.

---

## 7. Motion

| Token | Value | Use |
|---|---|---|
| `--sf-fast` | 140ms | Press, hover colour |
| `--sf-mid` | 200ms | State changes |
| `--sf-enter` | 420ms | Content entering |
| `--sf-ease` | `cubic-bezier(.22, 1, .36, 1)` | The single curve |

- Transform and opacity only. No `transition: all`.
- Buttons press to `scale(.985)`.
- Scroll reveals are an 8px rise plus a fade, staggered 65ms, once.
- `prefers-reduced-motion` removes movement, keeps opacity.
- Smooth scrolling is Lenis, paused whenever a drawer, sheet or viewer is open.

---

## 8. Breakpoints

| Name | Width | Layout behaviour |
|---|---|---|
| Phone | `< 760px` | Single column, 2-up product grid, bottom nav, hero band stacks |
| Tablet | `760–1100px` | 2-up grids, masthead stacks, closer columns to 2 |
| Desktop | `> 1100px` | 12-column grids, split mastheads, sticky detail panel |

Containers are capped and centred: the gutters grow at 1920, the measure does not.

---

## 9. Components

- **Button** — rectangular, 46px, 1px ink border, sentence case. Primary fills ink; on hover it fills `--sf-accent`. Press: `scale(.985)`.
- **Product card** — plate, then name in `--sf-body` medium, then price in tabular figures; sale price in `--sf-accent`, compare-at struck through in `--sf-ink-3`.
- **Field** — label above in `--sf-label`, 44px input, 1px `--sf-line`, focus ring 2px `--sf-accent` by `outline`.
- **Rule** — a 1px top border on a section head; never a box.
- **Status** — a word, plus colour. Never colour alone.
- **Empty state** — a sentence and one action, in place, no illustration.

---

## 10. Anti-patterns

1. Numbered overlay cards (`01`–`08`) over photography.
2. Three equal cards in a row with ordinal stamps (`01 / DELIVERY`).
3. Step counters on a form that has no steps.
4. Uppercase or tracked labels.
5. Pills on buttons, chips, or badges.
6. More than one accent colour.
7. Drop shadows, gradients, and glows as decoration.
8. Emoji as icons; mixed icon families.
9. Invented numbers, reviews, or client names.
10. Text on a photograph without a solid plate behind it.
