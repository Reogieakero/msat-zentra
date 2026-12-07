# Zentra — Design System & Layout Reference

> Single source of truth for the visual language, layout rules and shared UI
> patterns of the Zentra frontend. Read this before writing any UI.
> Code truth lives in `frontend/src/app/globals.css` (tokens), each
> `*.module.css` (layout), and `frontend/src/components/**` (patterns).
> If a rule here disagrees with the code, the code wins — then fix this file.

---

## 1. Brand in one line

Warm-neutral, near-monochrome **student information desk** with **one amber
accent**, 1px hairline borders, 6px radii, compact 32px controls, Inter at
12px minimum, and 120–180ms micro-motion. Nothing is glossy, nothing is loud;
the product is a calm surface for dense academic data.

---

## 2. Design tokens (Tailwind 4, CSS-first)

There is **no `tailwind.config.js`**. Theme is declared in
`frontend/src/app/globals.css` via `@theme inline`. Add tokens there.

### 2.1 Color

| Token | Light | Dark | Use |
|---|---|---|---|
| `--background` | `oklch(1 0 0)` white | `oklch(0.145 0 0)` | page canvas |
| `--foreground` | `oklch(0.145 0 0)` | `oklch(0.985 0 0)` | body ink |
| `--card` | white | `oklch(0.205 0 0)` | panels, tables, cards |
| `--primary` | `oklch(0.205 0 0)` near-black | `oklch(0.922 0 0)` | brand ink (buttons, chart-1) |
| `--muted` | `oklch(0.97 0 0)` | `oklch(0.269 0 0)` | fills, inactive chips |
| `--muted-foreground` | `oklch(0.556 0 0)` | `oklch(0.708 0 0)` | secondary text, labels |
| `--border` / `--input` | `oklch(0.922 0 0)` | white @10%/15% | 1px hairlines |
| `--ring` | `oklch(0.708 0 0)` | `oklch(0.556 0 0)` | neutral focus (rare) |
| `--success` | ink | ink | success (monochrome) |
| `--warning` / `--warn` | mid gray | mid gray | caution (monochrome) |
| `--destructive` | ink | ink | destructive (monochrome) |

**The accent is amber `#f59e0b`** — used for focus edges, scrollbar thumb,
`--amber-500` in search fields, glass dock highlights. It is **not** a
`--color-*` token: reach for it deliberately, once per surface. Never
introduce a second accent.

Heatmap scale (`--hm-0` … `--hm-4`, `--hm-weekend`) is derived from
`--primary` with `color-mix`, so the map stays monochrome in both themes.

### 2.2 Radius

`--radius: 0.375rem` (**6px = `rounded-md`**) is the house radius.
Scale: `sm ≈ 3.6px`, `md = 6px`, `lg = 6px`, `xl ≈ 8.4px`, `2xl ≈ 10.8px`,
`3xl ≈ 13.2px`, `4xl ≈ 15.6px`. **Default to `rounded-md`**; go larger only
for floating surfaces (dock, overlay cards, avatars) and never mix radii in
one card cluster.

### 2.3 Type

- One family everywhere: **Inter** (`--font-inter`). `--font-sans`,
  `--font-heading`, `--font-mono` all resolve to it. Never reference
  `--font-geist-mono` (removed).
- **Minimum 12px (`0.75rem`)** in every role shell — CSS `font-size`, inline
  recharts `fontSize`/ticks, and Tailwind `text-[…]`. Print-only A4 record
  sheets under `app/(print)` are the only exception.
- Working scale: 12px caption / 13px body / 14px emphasis / 16px page-title /
  20px section-title. Weights: 400 body, 500 controls, 600 headings.

### 2.4 Spacing & density

4px base grid. Card padding 16–20px, table row 40–44px, page gutter 24px
(32px ≥1280px), section gap 20–24px. Dense but never cramped — one idea per
card, one 1px border per container.

### 2.5 Elevation

Hairline border + very soft shadow (`0 1px 2px rgba(0,0,0,.04)`), never heavy
Material shadows. Floating surfaces (dock, drawer, overlay) get the “glass”
treatment: translucent fill + `backdrop-filter: blur(12px)` + 1px border.

### 2.6 Motion

- 120–180ms, `ease-out` for enters, `ease-in` for exits.
- Hover: 120ms color/border/shadow only (never layout).
- Panels/drawers: 180ms transform + opacity.
- Scroll reveal: `.reveal` / `[data-revealed="true"]` (750ms cubic-bezier,
  honor `prefers-reduced-motion`).
- Never animate width/height on data-dense tables.

---

## 3. App shell / layout

### 3.1 Route structure

```
app/
  layout.tsx            root: <html> + Inter + FontProvider + providers
  page.tsx              public landing
  login/{staff,students,parents,admin}/   portal-scoped auth (light + amber)
  register/…            Google-only funnels
  teacher/ | guidance/ | nurse/ | coordinator/ | principal/
  record-keeper/ | registrar/ | admin/     role desks (each has layout.tsx)
  (print)/record/…      A4 print sheets — exception to type/density rules
  errors/[code]/        direct-URL status pages
```

Each desk = its own `layout.tsx` (guard + sidebar nav + topbar + GlassDock) and
feature folders that keep page-local `components/`.

### 3.2 Desk shell anatomy

```
┌─────────────────────────────────────────────────────────┐
│ Topbar: page title · global search (⌘K) · bell · avatar  │  56px
├───────┬─────────────────────────────────────────────────┤
│ Glass │  Page content                                    │
│ Dock  │  ├─ PageHeader (title, subtitle, actions)         │
│ fixed │  ├─ StatDeck (optional, headerless metric strip)  │
│ left  │  ├─ Toolbar (FilterTabs + SearchField + actions)  │
│       │  ├─ Data surface (table / board / card grid)     │
│       │  └─ Pagination (15/page; queues 16/page)         │
└───────┴─────────────────────────────────────────────────┘
```

- **Every desk renders the same floating glass dock**
  (`components/nav/GlassDock.tsx`, fed by that desk’s `*-sidebar.tsx` NAV).
  No left rail, no mobile tab bar. It is **permanently expanded** (icon +
  label + group headings); under 768px it degrades to an icon rail with a
  magnifier + tooltip.
- The dock sets `data-dock` on `<html>` and the shell pads with
  `.shellWithDock { padding-left: var(--zentra-dock-clearance, 5rem) }` —
  **16rem expanded, 5rem icon rail** (defined in `globals.css`). Do not
  hard-code a gutter.
- Nav icons come from `components/nav/sidebar-icons.ts` (`NAV_ICONS`) — never
  import a lucide icon directly for a nav item.
- Nav “new or updated” dots: per-desk `use<Desk>NavDots()` + `/api/<desk>/nav-counts`,
  diffed against `zentra.<desk>.nav.seen.*`.

### 3.3 Page rhythm

`PageHeader → (StatDeck) → Toolbar → Content → Pagination`, in that order,
vertically stacked with 20–24px gaps. Side rails (e.g. the risk
`DetectionFlowPanel`) sit to the right of the content column on ≥1180px and
collapse under it below that.

---

## 4. Component conventions

| Need | Use | Never |
|---|---|---|
| Button | shared `Button` / native `<button>` — **32px** enforced globally | hand-picked `h-6…h-10` |
| Status chip | `lib/labels/status-tone.ts` → `Pill` (`components/ui/pill.tsx`) | inline `Badge` variant maps |
| Confirm / message | `components/ui/message-overlay.tsx` (+ `confirm-dialog.tsx`) | hand-rolled modals |
| Desk empty state | `components/shared/page-empty-callout.tsx` (amber `InsightCallout`, centered, one per page) | empty `<div>`s, tables with no rows |
| Filter row | `FilterTabs variant="tags"` + `SearchField` | bespoke filter bars |
| Metric strip | `StatDeck` (headerless, tiles double as filters) | ad-hoc KPI rows |
| Board | `components/ui/kanban-board.tsx` + `kanban-overlay.tsx` | per-desk kanban forks |
| Skeleton | `shimmer-skeleton` module | spinners for page loads |
| Toast | sileo (`[data-sileo-viewport]`, z-index 100) | custom toast stacks |
| Page status (401/403/404/429/500/offline) | `components/errors/StatusOverlay.tsx` over the current page | redirect to `/errors/<code>` |

**Teacher shell specifics**

- Every in-page search field is `TeacherSearchField` (32px shell, amber
  `--amber-500` focus edge + soft glow, clear X, Esc-to-clear, optional
  debounced spinner). “Nothing matched” copy comes from
  `searchEmptyMessage(query, subject, hint?)`. Never hand-roll a search input
  in the teacher shell.
- Topbar `TeacherGlobalSearch` (⌘K palette) is separate from in-page search.

**Guidance / nurse share one alerts board** (`components/desk-alerts/*`): each
desk only maps rows into `AlertsTableRow` and supplies drawer data. Never fork
toolbar, columns, drawer chrome or session buttons.

**Registry desks mirror** (`record-keeper` / `registrar`) via
`components/registry/*` with a `desk` prop — swap query key + links only.

---

## 5. Global hard rules (enforced in `globals.css`)

1. **Every button is 32px tall.** `[data-slot="button"]` and any native
   `<button>` with `h-6…h-10` are forced to `height: 2rem` unlayered.
   Grid/calendar/heatmap cells size themselves in CSS modules — the only
   exception.
2. **Minimum font size 12px** app-wide (print sheets excepted).
3. **Inter only**, via `--font-inter`.
4. **One accent (amber)** — focus edges, scrollbar, dock highlight. No second
   accent, no gradient text.
5. **1px borders, `rounded-md`, soft shadows.** No heavy elevation.
6. Scrollbar: 10px thin amber thumb on every scroller (WebKit + Firefox).
7. Scrollbar gutter is always reserved (`scrollbar-gutter: stable`) so
   overlays never shift layout.
8. Overlays above everything: sileo viewport at `z-index: 100`; dialogs/sheets
   at `z-50`; image viewer at `z-60`.

---

## 6. Data surfaces

- **Tables**: 44px rows, 12px labels in `--muted-foreground`, 13px values,
  right-aligned numerics, sticky header on long lists, row hover = 120ms
  `--muted` fill. Row entrance uses `table-row-in.module.css`.
- **Cards**: `--card` fill, 1px `--border`, `rounded-md`, 16–20px padding,
  title 13–14px/600, meta 12px muted. One primary action max.
- **Boards**: kanban columns on `--background`, cards on `.board-surface`
  (dark mode lifts the fill so a board reads as a panel, not a pane).
- **Charts**: recharts, monochrome `--chart-1…5`, ticks ≥12px, tooltip via
  `chart-tooltip.module.css`, no gridline clutter, one series highlighted.
- **Lists**: server-paged, 15/page (referral queues & intervention queue 16),
  shared `<Pagination>`; filters + page live in the URL.

---

## 7. Empty, loading, error states

| State | Pattern |
|---|---|
| Loading (page) | shimmer skeleton matching final layout, never a centered spinner |
| Loading (inline) | 16px spinner in the control |
| Empty (desk) | `PageEmptyCallout` — centered amber callout, one message, one CTA |
| Empty (filtered/search) | inline note, e.g. “No <subject> match “q”. <hint>” — not a callout |
| Read error `400/404/409/422` | not a page error — render empty copy |
| Read error offline/401/403/429/5xx | `StatusOverlay` over the page, plain-language copy + collapsible detail |
| Write error | toast + inline field errors; form statuses always surface |

---

## 8. Accessibility & interaction

- Focus: visible amber ring on interactive elements (search fields), neutral
  `--ring` for generic focus; never `outline: none` without a replacement.
- Hit targets ≥32px; icon buttons 32×32.
- Every icon-only action needs an `aria-label` and a tooltip.
- Keyboard: ⌘K palette, Esc closes overlays (except `StatusOverlay`, which
  stays until its action resolves), Esc clears search fields.
- Color is never the only signal — status chips carry text.
- Respect `prefers-reduced-motion` (reveal + micro-motion no-op).

---

## 9. File & code conventions for UI

- `"use client"` on pages/hooks; page-local `components/` next to the page.
- **CSS Modules for layout** (`*.module.css`) + Tailwind utilities for
  spacing/color — match the file you edit, don’t convert styles mid-file.
- Lists: `usePaginatedQuery` + `lib/api/queryKeys.ts`; no ad-hoc `useQuery`
  panels in the teacher shell (use live queries there).
- Writes: `useOptimisticMutation` + `invalidateQueries`.
- Never add a nav entry without its `page.tsx`.

---

## 10. Quick checklist before shipping UI

- [ ] 32px buttons, ≥12px type, Inter
- [ ] `rounded-md`, 1px border, soft shadow
- [ ] amber used once, deliberately
- [ ] states: loading skeleton / empty callout / status overlay
- [ ] table paged 15 (or 16 for queues) with URL-synced filters
- [ ] icons from `NAV_ICONS` for nav, `aria-label` for icon buttons
- [ ] dark mode checked (tokens only, no hard-coded hex)
- [ ] reduced-motion respected
