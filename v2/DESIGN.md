# HookLine DESIGN.md · Night Edit Bay

Every screen and every later change reads this file before writing CSS.

## Direction
- **Product:** a research desk and content studio for YouTube creators: find what is breaking out, turn it into a ready-to-post pack, keep the schedule.
- **Character:** quick, exact, a little warm.
- **World:** an edit bay at night: monitors, timecode, a red-orange tally light that means "live".
- **Moments (rich colour and detail only here):** the posting-time heat map, the breakout "× subs" figure, the pack headline, the plan usage meter.
- **Signature:** the tally dot, a small ember light that marks live data and the one thing to act on. Numbers are set like timecode (Geist Mono, tabular).

## Colour (one accent)
| Token | Value | Use |
|---|---|---|
| `--bg` | `#121213` | page |
| `--side` | `#0e0e0f` | sidebar, phone tab bar |
| `--card` | `#18181a` | cards, panels |
| `--raised` | `#212123` | inputs, buttons, chips |
| `--raised2` | `#2a2a2d` | hover / pressed |
| `--line` | `rgba(237,235,230,.08)` | hairlines |
| `--line2` | `rgba(237,235,230,.15)` | focus / hover hairlines |
| `--ink` | `#edebe6` | text |
| `--mut` | `#a3a29d` | secondary text (6.9:1 on card) |
| `--dim` | `#8b8a85` | tertiary text (5.1:1 on card) |
| `--acc` | `#ff6a3d` | ember: tally dot, the one primary action per screen, heat map peak, × subs |
| `--acc-ink` | `#1a0d07` | text on ember |
| `--long` | `#8fb3ff` | data only: marks longform in lists and charts |
| `--pos` / `--neg` | `#4cc38a` / `#e5484d` | status text only |

Primary buttons are ember with dark text. Secondary buttons are raised graphite. White text never sits on ember.

## Type
- **Geist** 400/500/600 for the interface.
- **Instrument Serif** italic for display moments only: page titles' accent word, the pack idea name, plan prices, the welcome headline.
- **Geist Mono** 400/500 for numbers, timecode, quota and counts (`font-variant-numeric: tabular-nums`).
- Scale: 12 / 13 / 15 / 17 / 22 / 28 / 40 / 56. Body 15/1.5. Inputs 16 px (no iOS zoom).

## Space, shape, depth
- 4 px base: 4 8 12 16 20 24 32 48 64.
- Radius: tag 6, control 10, card 14, panel 18, sheet 22.
- Depth: hairline borders, no drop shadows on cards. One soft shadow only on floating sheets and the toast.
- Layout: sidebar 248 px from 1024 px up; bottom tab bar under 1024 px (5 items, 64 px + safe area). Content max 1200 px.

## Components
- **Tally dot:** 8 px ember circle with a 3 px ember ring at 25 %; pulses once (not looping) when new data lands.
- **Video row:** 16:9 thumbnail (9:16 crop badge for Shorts), title 2 lines, channel · subs, a mono stat line, one overflow menu for actions. Rank in mono.
- **Segmented control:** raised track, the selected segment is `--raised2` with ink text.
- **Meter:** 6 px track, ember fill; turns `--neg` at 90 %.
- **Sheet:** filters and secondary actions open in a bottom sheet on phones, a popover on desktop.
- **Plan card:** top rule instead of a box for Free; the recommended plan gets the ember rule and a serif price.

## Imagery
Real YouTube thumbnails from the API only. No stock photos, no illustrations of people, no AI art.

## Motion
- 160 ms `cubic-bezier(.22,1,.36,1)` for colour, background, border, transform. Never `transition: all`.
- Screen change: content fades up 6 px over 220 ms, 30 ms stagger, max 8 steps.
- `prefers-reduced-motion: reduce` turns every animation into an instant change.

## Never
Purple-blue gradients, Inter-for-everything, emoji as icons or bullets, identical three-card feature
grids with icon tiles, glowing buttons, colour blobs, cards inside cards, grey text on colour, made-up
testimonials, logos, ratings or user counts, filler copy ("supercharge", "unleash", "seamless",
"next-gen", "elevate"), glass blur panels, gradient text, bouncy looping motion, uppercase tracked
micro-labels on every heading.

**Exceptions (deliberate):** none. The old sticky-header blur is removed; the bar is solid.
