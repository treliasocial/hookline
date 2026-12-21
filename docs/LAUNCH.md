# HookLine v2: launch guide

HookLine v2 is a rebuilt app plus a small server. This guide takes it from preview to a paid product.

## What's in the repo

| Folder | What it is |
| --- | --- |
| `v2/` | The new app (Home, Niche, Studio, Analyzer, Saved planner, Plans, AI connections, Account) and the signed-out welcome page with pricing. Served by GitHub Pages at `/hookline/v2/`. |
| `v2/shared/` | `engine.js` (research and writing logic) and `plans.js` (the Free, Creator and Studio plans). The app and the server use the same files. |
| `functions/` | The HookLine server, one Cloud Function called `api`: YouTube and Gemini calls with plan limits, a shared 6-hour scan cache, Stripe billing, OAuth sign-in for AI tools and the MCP connector. `npm test` runs 53 offline checks. |
| `firestore.rules` | Updated rules: nobody can give themselves a plan; plans, usage, billing and tokens are written only by the server. The v1 app keeps working. |
| `index.html`, `app.js` … | The v1 app, unchanged. It stays live until you switch. |

## Right now (no setup)

Open `https://treliasocial.github.io/hookline/v2/` and sign in with your owner account. With no server yet, v2 runs in **direct mode**: the shared YouTube and Gemini keys from Firebase, no plan limits, no billing, no AI connections. Anyone who isn't admin or team sees "You're on the list".

Publish the new rules first so new sign-ups and saved packs work:

```bash
firebase deploy --only firestore:rules,firestore:indexes
```

## 1. Turn on the server

1. In the Firebase console, switch project **hookiine** to the **Blaze** (pay as you go) plan. Cloud Functions need it. Small apps usually stay inside the monthly free allowance.
2. On your computer: `npm install -g firebase-tools`, then `firebase login`, then in the repo `cd functions && npm install`.
3. Make a **server** YouTube key: in Google Cloud Console → Credentials, create a new API key restricted to *YouTube Data API v3* with **no website restriction** (servers send no referrer, so your current website-restricted key won't work there).
4. Set the secrets (each command asks you to paste the value):

   ```bash
   firebase functions:secrets:set YOUTUBE_API_KEY
   firebase functions:secrets:set GEMINI_API_KEY        # a billed (paid tier) Gemini key, see below
   firebase functions:secrets:set STRIPE_SECRET_KEY     # type none for now
   firebase functions:secrets:set STRIPE_WEBHOOK_SECRET # type none for now
   ```

5. Deploy: `firebase deploy --only functions`. Copy the function's URL from the output (it looks like `https://api-xxxxxxxx-uc.a.run.app`).
6. Paste it into `v2/config.js` as `window.HL_API = 'https://api-xxxxxxxx-uc.a.run.app';`, commit and push to `main` and `gh-pages`.

v2 now runs in **server mode**: every account has a plan, limits are counted on the server, and AI connections are on. Your owner account is admin, so it has no limits.

**Gemini key:** use a key from a Google Cloud project with billing turned on. Google's free tier may use prompts to improve its products, which isn't right for customers' data, and its rate limits are too low for many users. A pack costs about a cent on Flash-Lite.

## 2. Turn on payments (Stripe)

**Testing plans before Stripe:** with `SAMPLE_CHECKOUT=on` in `functions/.env` (it is on now) and no Stripe key, Upgrade opens HookLine's own test checkout. Pay with `4242 4242 4242 4242`, any future date and any 3 digits; `4000 0000 0000 0002` shows a decline. Nothing is charged, the plan switches on at once, and it ends after 7 days or when you press Cancel test plan. Anyone signed in can use it while it's on, so turn it off (`SAMPLE_CHECKOUT=off`, then deploy) before you share HookLine widely. Adding a real Stripe key turns it off too, and every test plan goes back to Free.


1. Create a Stripe account and stay in **test mode**.
2. On your computer, in `functions/`:

   ```bash
   STRIPE_SECRET_KEY=sk_test_... npm run stripe:setup -- --webhook https://api-xxxxxxxx-uc.a.run.app/api/stripe/webhook
   ```

   This creates HookLine Creator ($19/mo, $190/yr) and Studio ($49/mo, $490/yr), sets up the Customer Portal (switch plan, update card, cancel at period end), creates the webhook, and writes the price IDs into `functions/.env`.
3. Set the real secrets: `firebase functions:secrets:set STRIPE_SECRET_KEY` (your `sk_test_…`) and `firebase functions:secrets:set STRIPE_WEBHOOK_SECRET` (the `whsec_…` the script printed). Deploy again.
4. Test: sign up with a second account, go to Plans, upgrade with card `4242 4242 4242 4242`. The plan changes within seconds of payment.
5. When it all works, repeat steps 2 and 3 with your live key (`sk_live_…`) and deploy.

The webhook is the only thing that can change a paying user's plan. As admin you can also give anyone a plan from Account → People without billing.

## 3. Before you open sign-ups

- **YouTube quota.** YouTube now splits a project's allowance: 100 `search.list` calls a day, 100 uploads a day, and 10,000 units a day for everything else. A fresh niche scan makes 3 search calls, so that's about 33 new scans a day across all users. Scans are cached and shared for 6 hours, and the server stops new scans before the quota runs out. When you need more, send the YouTube API Services Audit and Quota Extension form (Google Cloud Console → YouTube Data API → Quotas). Google checks the app against the YouTube API Services terms, using the privacy policy and terms pages in `v2/`.
- **Email verification** is required for email and password accounts, which stops throwaway accounts from farming the Free plan.
- **Taxes.** Stripe Tax can collect sales tax for you; turn it on in Stripe if you need it.

## 4. Connect Claude, ChatGPT and other AI tools

The connector address is shown on the **AI connections** page: `https://api-xxxxxxxx-uc.a.run.app/mcp`.

- **Claude:** add a custom connector with that address. Claude opens HookLine; sign in and press Allow.
- **Claude Code:** `claude mcp add --transport http hookline https://api-xxxxxxxx-uc.a.run.app/mcp`, then `/mcp` to sign in.
- **Anything else:** create a personal token on the AI connections page and send `Authorization: Bearer hlp_…`.

Tools: `scan_niche`, `get_breakouts`, `get_best_post_times`, `analyze_video`, `breakdown_video`, `niche_brief`, `generate_content_pack`, `list_saved_packs`, `get_saved_pack`, `update_pack`, `list_channels`, `get_channel_stats`, `get_channel_insights`, `check_channel_setup`, `suggest_video_metadata`, `update_video_details`, `upload_video`, `finish_video_upload`, `set_video_thumbnail`, `get_usage`. They use the same monthly limits as the app; when a limit is reached, the tool answers with an upgrade link. Uploads work like the app's uploader: `upload_video` opens a YouTube upload (one from the `uploads` meter) and returns its link, the AI tool sends the file straight to YouTube, and `finish_video_upload` checks the video and moves its pack to scheduled or posted. `set_video_thumbnail` works the same way for a JPG or PNG under 2 MB.

Sign-in uses OAuth 2.1 with dynamic client registration and PKCE. Tokens are stored as SHA-256 hashes, access tokens last an hour, refresh tokens rotate, and removing an app on the AI connections page cuts it off at once.

## 5. Switch v2 to the main address

When you're happy, v2 can replace v1 at `https://treliasocial.github.io/hookline/`. The hookline-autopost and hookline-weekly skills read the v1 app today, so update them in the same step.

## 6. Let users connect their YouTube channels

This works like vidIQ's "Link your channel": a HookLine user presses **Link a YouTube channel** on the Channels page, signs in with Google, picks the channel on Google's list, ticks every box and presses Allow. HookLine then shows the channel's last 28 days, its recent and scheduled uploads, and can upload, schedule, retitle and set thumbnails. Free links 1 channel, Creator 2, Studio 5.

Your own autopost keeps using its separate Google app; nothing changes there.

**In Google Cloud Console, project hookiine:**

1. **APIs & Services → Library:** enable **YouTube Data API v3** and **YouTube Analytics API**.
2. **Google Auth Platform → Branding:** app name *HookLine*, your support email, home page `https://treliasocial.github.io/hookline/v2/`, privacy policy `…/v2/privacy.html`, terms `…/v2/terms.html`. Fill in the two [bracketed] items on both pages first. Google checks you own the domain those pages are on. A custom domain for HookLine (keep it separate from your BVG domain), pointed at GitHub Pages and verified in Google Search Console, is the dependable route.
3. **Audience:** External. Start in **Testing** and add yourself and testers as test users (100 at most). In Testing, Google ends each connection after 7 days, so HookLine will ask testers to reconnect weekly.
4. **Data access:** add `https://www.googleapis.com/auth/youtube` and `https://www.googleapis.com/auth/yt-analytics.readonly`. Both are *sensitive* scopes.
5. **Clients → Create client → Web application** ("HookLine server"). Authorized redirect URI: your function's address plus `/oauth/google/callback`, for example `https://api-xxxxxxxx-uc.a.run.app/oauth/google/callback`. Copy the client ID and secret.

**On the server:**

6. In `functions/.env`, set `PUBLIC_URL=https://api-xxxxxxxx-uc.a.run.app` (exactly the address in the redirect URI) and `GOOGLE_CLIENT_ID=` the client ID.
7. Set the two secrets:

   ```bash
   firebase functions:secrets:set GOOGLE_CLIENT_SECRET   # the client secret from step 5
   firebase functions:secrets:set TOKEN_KEY              # a long random string, e.g. from: openssl rand -base64 32
   ```

   `TOKEN_KEY` encrypts every user's Google key. Don't change it later, or everyone has to relink their channels.
8. `firebase deploy --only functions`. The Channels page now shows **Link a YouTube channel**.

**Going public:**

9. **Publish the app** (Audience → Publish app) when testing is done. Until Google verifies it, people see a "Google hasn't verified this app" warning and only 100 people can link, but connections stop expiring weekly.
10. **Verification Center → submit for verification.** For each scope, say what it does in HookLine: `youtube` uploads and schedules videos, sets thumbnails, and edits titles and post times; `yt-analytics.readonly` shows views, watch time and subscribers for the last 28 days on the Channels page. Add an unlisted YouTube demo video showing the Google sign-in screen (with the client ID visible in the address bar) and each of those features in HookLine. Google's review usually takes days to a few weeks.
11. **Quota.** Uploads come from the project's own bucket: 100 a day across all users by default (`UPLOADS_DAILY` in `.env` tells HookLine the number). Thumbnails and edits cost 50 units each from the 10,000-unit bucket. When you're close, send the Audit and Quota Extension form from section 3 and raise `UPLOADS_DAILY` to match.

People must be the channel's **Owner** to link it (YouTube doesn't let Managers or Editors connect a channel to outside apps). If someone links the wrong channel, they unlink it and link again, picking the other one on Google's list.

How it's built: Google OAuth with PKCE and offline access, every permission required (partial grants are refused and revoked), refresh tokens encrypted with AES-256-GCM and kept server-only (Firestore rules block the app from reading them), access tokens refreshed on demand, and a "Reconnect" prompt when Google withdraws access. Videos go from the browser straight to YouTube in 8 MB resumable chunks, or through HookLine if the browser can't reach YouTube's upload address. Unlinking revokes the Google access and deletes what HookLine stored.

## Plans

| | Free | Creator | Studio |
| --- | --- | --- | --- |
| Price | $0 | $19/mo or $190/yr | $49/mo or $490/yr |
| Linked YouTube channels | 1 | 2 | 5 |
| Uploads and schedules a month | 8 | 60 | 250 |
| New niche scans a day | 5 | 30 | 100 |
| AI content packs a month | 15 | 300 | 1,200 |
| Video analyses a month | 30 | 600 | 2,500 |
| AI briefs and breakdowns a month | 5 | 150 | 600 |
| Saved packs | 25 | Unlimited | Unlimited |
| Gemini model | Flash-Lite | Flash | Flash |
| CSV export | | Yes | Yes |
| AI connections | Yes | Yes | Yes |

A niche counts once a day: changing its time range or region, or refreshing it, is free until midnight in the person's time zone. A refresh within 15 minutes of the last fetch shows that fetch, so nobody can burn the project's YouTube quota by tapping Refresh. Monthly limits reset on the 1st (UTC).

Scans are limited by YouTube's project quota before they're limited by plans: a fresh scan makes 3 search calls, and a project gets 100 a day, so about 33 fresh scans a day across everyone (scans of a niche someone already pulled in the last 6 hours cost no quota). Before selling Creator and Studio, ask Google for more search quota (section 3) and set `SEARCH_DAILY` in `functions/.env` to the new number.

Change limits or prices in `v2/shared/plans.js` (the server copies it on deploy). If you change a price, run `npm run stripe:setup` again so Stripe has a matching price.

## Developing

- App: edit `v2/src/*.js`, then `sh v2/build.sh` to rebuild `v2/app.js`. Tokens and rules for the look are in `v2/DESIGN.md`.
- Server: `cd functions && npm test`. `node test/devserver.js 8790` runs a local API with fake YouTube, Gemini, Stripe and Google sign-in.

## Learning (Dec 21 2026)
- The deploy adds a second function, `relearn`, a daily scheduled job (3:17 AM Central) that retrains every linked channel's learning. It uses Cloud Scheduler: if `firebase deploy` asks to enable the Cloud Scheduler API, say yes (Blaze plan, free tier covers it).
- Channel learning lives in `chprofiles/`, `chdaily/` and `chvids/` (per account and channel; deleted on unlink). Niche learning lives in `globalml/` and only ever holds public scan data, kept 30 days at most.
- Forecasts, "typical views" multiples and grades are derived metrics. Before a wide launch, YouTube's API compliance audit should cover them (developer policies: derived metrics, "Analytics & Reporting" use case).
