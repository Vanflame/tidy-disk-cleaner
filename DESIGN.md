# Tidy design system

Reference: a dark "Monera" style analytics dashboard. Graphite surfaces, soft
glass panels, a lime primary and a violet data accent. Calm, dense, no loud
chrome. All tokens live in `src/renderer/src/styles.css` (`@theme`).

## Principles

1. **Quiet surfaces, one loud color.** Everything is graphite; lime is reserved
   for the primary action and "good" states, violet for data.
2. **Hierarchy through weight and size, not boxes.** Large light-weight titles
   (300), small muted labels, tabular numbers everywhere.
3. **Every pressable thing answers.** Buttons shrink on press, rows lift on
   hover, state changes are visible within one frame.
4. **Motion is feedback, never decoration.** Under 300ms, `ease-out`, only
   `transform` and `opacity` (the bar chart height is the one exception).
5. **Destructive actions are never the default.** Review lists start with
   nothing selected and delete buttons use the danger style.

## Color

| Token | Value | Use |
| --- | --- | --- |
| `bg` | `#111113` | App background, title bar overlay |
| `panel` | `#17171a` | Panels, with a faint top-left radial highlight |
| `line` | `rgba(255,255,255,.07)` | All 1px borders and row dividers |
| `ink` | `#f3f3f5` | Primary text |
| `soft` | `#c4c4cc` | Secondary text, icons |
| `mute` | `#8a8a95` | Labels, captions, axes |
| `lime` | `#b8e830` | Primary button, "clean/good" pills, selected checkbox |
| `violet` | `#c68cf8` | Charts, focus ring, active nav marker |
| `warn` | `#f4b04b` | Review and reclaimable pills |
| `bad` | `#f0707a` | Large items, danger button |

Pills use a 10% tint of their color for background and a 22% tint for the
border. Contrast of `mute` on `bg` is 5.2:1, above the 4.5:1 minimum.

## Typography

- Family: Inter Variable, falling back to Segoe UI Variable.
- Page title 28px / 300, panel title 22px / 300, tile value 26px / 300 with the
  unit at 14px in `mute`, body 14px / 400, table header 11px uppercase with
  0.12em tracking, captions 11 to 13px.
- `tabular-nums` on every number so columns and counters do not jitter.

## Shape and depth

- Radii: panel 20px, tile 18px, icon chip 11px, input and buttons fully round.
- Panel: 1px `line` border, radial white highlight at the top left, inset 1px
  top highlight, and a deep soft drop shadow. No heavy borders.
- Spacing runs on a 4px base. Panels pad 24px, tiles 16px, page gutter 32px,
  gap between panels 20px. Content max width 1080px, centered.

## Layout

```
+-----------+--------------------------------------------+
| Sidebar   | Header: title ............ drive pill, Rescan|
| 244px     |--------------------------------------------|
| logo      | 4 stat tiles                               |
| nav       | [ bar chart (1fr) ] [ donut (320px) ]      |
|           | Cleanup items table                        |
| reclaim   |                                            |
| card      | (this column scrolls)                      |
+-----------+--------------------------------------------+
```

- Title bar is hidden. Native window controls are drawn by Electron
  (`titleBarOverlay`, 48px, matching `bg`). The header reserves 160px on the
  right so nothing sits under them.
- Draggable regions use `.drag`; every interactive child inside uses `.no-drag`.
- Views: Overview, Safe cleanup (table filtered to safe), Needs review (table
  filtered to review), Activity (log of this session).

## Components

| Component | Notes |
| --- | --- |
| Button `.btn` | 36px tall pill. Variants: `primary` (lime), `ghost`, `danger`. `btn-sm` is 30px. Disabled is 40% opacity. |
| Nav item | 40px row. Active has a 6% white fill and a 3px violet marker on the sidebar edge. |
| Pill | 22px, 11px text. `good`, `warn`, `bad`, `mute`. |
| Chip | 28px segmented filter option, active is a 9% white fill. |
| Scan bar | Full-width panel at the top of Overview, Safe cleanup and Needs review. Left: 56px icon chip (spinner while scanning). Middle: title, 8px lime progress bar, and a one-line status. Right: the 52px primary scan button (`btn-lg`). While scanning the title reads "Scanning N of 18", the percentage is categories finished over total, and the status line names what is still running ("Waiting on X, Y and N more"). The bar width is a minimum of 3% so it never looks stuck at zero. After a scan it shows "Scan complete" and the last scan time. |
| Stat tile | Label, value with muted unit, optional status pill. |
| Bar chart | Eight rounded 18px bars, hovered or tallest bar is a violet gradient with a glow, others are 45% violet fading out. Tooltip sits beside the bar, flipping left for the right half. Dashed gridlines at 25% steps. |
| Donut | 20px stroke, rounded caps with 4px gaps. In use `#3b3b44`, reclaimable lime, free violet. Percentage used in the center. |
| Table row | 56px, 5 columns: item (icon chip and name), type, size, status, action. Hover lifts to a 2.5% white fill. |
| Reveal button | 30px square ghost button with a folder icon. In table rows it opens the category folder, in the review list it selects that exact item in Explorer. Hidden for non-file actions such as hibernation. |
| Review modal | Centered, scales from 0.96, backdrop blur 3px, list scrolls inside a height-capped panel. Checkboxes are custom, lime when selected. |
| Toast | Bottom right, slides up 12px, auto-dismiss after 3.2s. |

## Motion

| Interaction | Duration | Curve |
| --- | --- | --- |
| Button press | 160ms | `cubic-bezier(.23,1,.32,1)`, scale 0.97 |
| Hover color changes | 160 to 180ms | `ease` |
| Row and panel entrance | 260ms, 22ms stagger (max 8 rows) | strong ease-out, 8px rise |
| Modal | 200ms | strong ease-out, scale from 0.96 |
| Toast | 240ms | strong ease-out |
| Bar height, donut arcs | 500 to 700ms | strong ease-out |
| Scanning shimmer | 1.4s loop | linear |

Nothing animates from `scale(0)`. `prefers-reduced-motion` collapses every
animation and transition to 1ms.

## States

- **Scanning:** size cell shows a shimmer bar, status pill reads "Scanning",
  the Rescan button spins its icon. Rows become actionable the moment their own
  result arrives, they do not wait for the whole scan.
- **Empty:** a "Clean" pill and a disabled action.
- **Large (over 1 GB):** red "Large" pill. Other non-empty rows: amber "Reclaimable".
- **Cleaning:** the row button swaps its label for a spinner, other row actions
  lock until it finishes, then a toast reports the freed space.

## Accessibility

- Visible 2px violet focus ring on buttons, nav items, chips and row actions.
- Icon-only buttons carry `aria-label`. The modal has `role="dialog"`.
- Status is never color alone: every pill has text.
- Sizes use binary units labelled GB and MB, matching Windows Explorer.

## Do and don't

- Do reuse `.panel`, `.tile`, `.btn`, `.pill` and `.chip`. Do not hand-roll a new surface.
- Do keep new numbers `tabular-nums`. Do not use em dashes in UI copy.
- Do not add a second accent color. Do not animate layout properties.
- Do not preselect items in a destructive review list.
