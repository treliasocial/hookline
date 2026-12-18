# HookLine: product brief

**Who it is for:** YouTube creators who make Shorts and longform on one topic (animation, faceless,
ASMR, gaming), often working from a phone between other jobs. Small teams and agencies on the top plan.

**The job:** find what is breaking out in a niche right now, turn it into a ready-to-post video pack
(idea, hook, beats, titles, description, tags, post time, build prompt), and keep a steady posting
schedule.

**The one action per screen:**
- Home: start the next thing (scan, analyze, generate, or open the next scheduled post)
- Niche: scan a niche
- Studio: generate a pack
- Analyzer: paste a link
- Planner: move a post forward
- Plans: upgrade
- Connections: connect an AI tool

**Proof that really exists:** live YouTube Data API numbers (views, views per hour, views ÷ subscribers),
the posting-time heat map built from those numbers, and Gemini-written packs. No testimonials, logos,
user counts or ratings until real ones exist.

**Mode:** Operate (the app) with one Persuade surface (the signed-out welcome and Plans page).

**Constraints:**
- Static front end on GitHub Pages (`/hookline/v2/` while in preview), Firebase Auth + Firestore,
  Cloud Functions for YouTube/Gemini calls, plan limits, Stripe and the MCP connector.
- YouTube Data API quota (10,000 units a day per Google Cloud project) is the hard ceiling: one niche
  scan is about 300 units, so scans are cached and shared for 6 hours and plans are limited by scans.
- Phone first: every screen works at 375 px with the thumb.
- Labels the hookline-autopost skill relies on stay: Niche, Studio, "Your channel", "Your angle",
  "Generate pack", "Save pack", Saved.

**Brand assets:** name HookLine, the ember tally dot, the hook-and-line mark in `icon.svg`.
