# HookLine

A phone-first YouTube research and content studio that runs entirely in the browser.

- **Niche scan**: trending videos (views per hour), breakout Shorts and longform (views ÷ channel subscribers), a posting-time heat map, hot keywords and winning title patterns.
- **Content Studio**: turns the scan into a ready-to-post pack (idea, hook, beats, titles, description, tags, hashtags, cover text, best post times) plus a build prompt for Claude, ChatGPT or a video AI.
- **Video Analyzer**: paste any YouTube link to play it, see its stats, copy the title, description and tags, save the thumbnail, or send it to the Studio.

## Setup

The YouTube Data API key is **not** stored in this repo. Open the app once with:

```
https://treliasocial.github.io/hookline/#key=YOUR_KEY
```

The key is saved in that browser only, and the address bar is cleaned. You can also paste it under Settings (⚙️).

In Google Cloud Console → Credentials, restrict the key to **Website restrictions: `treliasocial.github.io/*`** and **API restrictions: YouTube Data API v3**.

Optional: add an Anthropic API key in Settings to have Claude write the Studio packs. Without one, the Studio uses its built-in formula engine.

## Quota

The free YouTube quota is 10,000 units a day. A niche scan costs about 300 units (three searches plus video and channel lookups), and analyzing a video costs 2. Scans are cached on the device for 6 hours.
