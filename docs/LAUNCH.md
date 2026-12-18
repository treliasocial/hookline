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

- **YouTube quota.** A Google Cloud project gets 10,000 YouTube units a day. A fresh niche scan costs about 300, so that's roughly 30 new scans a day across all users. Scans are cached and shared for 6 hours, and the server stops new scans before the quota runs out, but you'll want more. Apply for a quota extension in Google Cloud Console (YouTube Data API → Quotas). Google reviews your app against the YouTube API Services terms, which also ask for a privacy policy and terms of service on your site.
- **Email verification** is required for email and password accounts, which stops throwaway accounts from farming the Free plan.
- **Taxes.** Stripe Tax can collect sales tax for you; turn it on in Stripe if you need it.

## 4. Connect Claude, ChatGPT and other AI tools

The connector address is shown on the **AI connections** page: `https://api-xxxxxxxx-uc.a.run.app/mcp`.

- **Claude:** add a custom connector with that address. Claude opens HookLine; sign in and press Allow.
- **Claude Code:** `claude mcp add --transport http hookline https://api-xxxxxxxx-uc.a.run.app/mcp`, then `/mcp` to sign in.
- **Anything else:** create a personal token on the AI connections page and send `Authorization: Bearer hlp_…`.

Tools: `scan_niche`, `get_breakouts`, `get_best_post_times`, `analyze_video`, `breakdown_video`, `niche_brief`, `generate_content_pack`, `list_saved_packs`, `get_saved_pack`, `update_pack`, `get_usage`. They use the same monthly limits as the app; when a limit is reached, the tool answers with an upgrade link.

Sign-in uses OAuth 2.1 with dynamic client registration and PKCE. Tokens are stored as SHA-256 hashes, access tokens last an hour, refresh tokens rotate, and removing an app on the AI connections page cuts it off at once.

## 5. Switch v2 to the main address

When you're happy, v2 can replace v1 at `https://treliasocial.github.io/hookline/`. The hookline-autopost and hookline-weekly skills read the v1 app today, so update them in the same step.

## Plans

| | Free | Creator | Studio |
| --- | --- | --- | --- |
| Price | $0 | $19/mo or $190/yr | $49/mo or $490/yr |
| Niche scans a month | 5 | 60 | 200 |
| AI content packs | 10 | 300 | 1,200 |
| Video analyses | 20 | 500 | 2,000 |
| AI briefs and breakdowns | 5 | 150 | 600 |
| Saved packs | 25 | Unlimited | Unlimited |
| Channel profiles | 1 | 2 | 5 |
| Gemini model | Flash-Lite | Flash | Flash |
| CSV export | | Yes | Yes |
| AI connections | Yes | Yes | Yes |

Change limits or prices in `v2/shared/plans.js` (the server copies it on deploy). If you change a price, run `npm run stripe:setup` again so Stripe has a matching price.

## Developing

- App: edit `v2/src/*.js`, then `sh v2/build.sh` to rebuild `v2/app.js`. Tokens and rules for the look are in `v2/DESIGN.md`.
- Server: `cd functions && npm test`. `node test/devserver.js 8790` runs a local API with fake YouTube, Gemini and Stripe.
