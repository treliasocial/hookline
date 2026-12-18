# HookLine

**Live app: https://treliasocial.github.io/hookline/**

**New: HookLine v2 preview at https://treliasocial.github.io/hookline/v2/** — a rebuilt app with a Home dashboard, a planner, Free/Creator/Studio plans with Stripe billing, and an MCP connector so Claude, ChatGPT and other AI tools can use HookLine. Setup and launch steps: [docs/LAUNCH.md](docs/LAUNCH.md). The app below (v1) is unchanged and stays live until v2 replaces it.

HookLine is a phone-first YouTube research tool and content studio. It runs entirely in your browser: there's no server and no account.

| Tab | What it does |
| --- | --- |
| **Niche** | Search any niche to see trending videos (views per hour) and breakout Shorts and longform (views compared with the channel's subscriber count). Also shows a heat map of the best posting times, hot keywords and the title patterns that win. Filter the results by when videos were posted (last 24 hours to 30 days, or a custom date and time range), by day and by time of day, and sort them newest or oldest first. Tap a heat-map square to see the videos posted in that slot. |
| **Studio** | Turns a niche scan into a ready-to-post pack: idea, hook, beats, titles, description, tags, hashtags, cover text, best post times and a build prompt for Claude, ChatGPT or a video AI. |
| **Analyzer** | Paste any YouTube link to play the video and see its stats, copy its title, description and tags, and save its thumbnail. One tap generates a new idea from it. |
| **Saved** | Content packs you've saved. |

### The growth method every idea follows

Each Studio idea follows the "48-hour stall" playbook: **ride a trend inside your one topic** (tagged TREND or EVERGREEN with the evidence), **one channel, one topic** (on-topic check), **post on a fixed schedule** (set your upload days under "Your channel"; each idea takes the next open slot, and every longform comes with 3 Shorts to cut), **benchmarks** (AVD 30%+ and 35–40% to keep the push, CTR 5–10% around 100K impressions, checks at 2–6 h, 48 h and 7 days) and **packaging** (3 titles, the thumbnail shows and the title explains, a 60-second hook template, open loops, one end-screen video, year-stamped description and tags). A growth checklist closes every pack.

## First-time setup (once per device)

1. Open your private setup link on your phone. It's the app link with `#key=` and your YouTube API key on the end: `https://treliasocial.github.io/hookline/#key=YOUR_KEY`
2. HookLine saves the key in that browser only and removes it from the address bar.
3. Add it to your home screen. On iPhone: **Share → Add to Home Screen**. On Android: **⋮ → Add to Home screen**.

The key is **not** stored in this repo, so it stays private even though the repo is public. You can change it anytime under **⚙️ Settings**.

### Lock down the API key (recommended)

In [Google Cloud Console → Credentials](https://console.cloud.google.com/apis/credentials), open your key and set:

- **Application restrictions → Websites:** `https://treliasocial.github.io/*`
- **API restrictions → Restrict key:** YouTube Data API v3

With these set, the key won't work on any other site, even if someone copies it.

### Free AI ideas (recommended)

Get a free Gemini API key at [aistudio.google.com/apikey](https://aistudio.google.com/apikey) and paste it into **⚙️ Settings → Gemini API key**. Tap **Test Gemini key**, then **Save**. The Studio then has Gemini write every pack from the live niche data and tells it not to repeat earlier ideas. Gemini's free tier has daily limits but needs no credit card.

You can add an Anthropic key instead if you prefer Claude (paid). With neither key, the Studio falls back to its built-in formula engine, which fills templates with the niche's hot topics.

## Quota

YouTube gives you 10,000 free units a day, and the counter at the top of the app shows how many you've used. A niche scan costs about 300 units and analyzing a video costs 2. A scan is reused for 6 hours, so repeat searches of the same niche cost nothing. The quota resets at midnight Pacific time.

## How it's hosted

The site is served by GitHub Pages from the `gh-pages` branch. To ship a change, push it to both `main` and `gh-pages`. The live site updates within about a minute.

Files: `index.html` (layout), `styles.css` (look), `app.js` (all logic), `manifest.webmanifest` + `icon-*.png` (home-screen app icon).
