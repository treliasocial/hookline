# HookLine DESIGN.md · Frostline

Every screen and every later change reads this file before writing CSS. The look is Jeremiah's own
**Frostline** style (the `frostline-dashboard` skill, from Admin Dashboard V20), chosen on purpose.
The glass panels and the blue gradient field are deliberate exceptions to the anti-slop ban list.

## Direction
- **Product:** a research desk and content studio for YouTube creators: find what's breaking out, turn it into a ready-to-post pack, keep the schedule.
- **Look:** a deep royal-blue field, a dark navy glass sidebar, and one big frosted light panel that holds every page, with white glass cards inside.
- **Moments:** the posting-time heat map (blue scale), the dark navy pack-idea card, the blue "Post this idea" slot, the dark navy recommended plan.

## Colour
| Token | Value | Use |
|---|---|---|
| Field | `#0c1344` → `#2b4ba6` gradient, glows `#4a7ccc` / `#22308a` | page background |
| Sidebar | navy glass, `rgba(15,23,66,.8)` with blur 18px | navigation |
| Panel | `rgba(236,238,250,.88)` → `rgba(232,240,254,.88)`, blur 26px, radius 30px | the page |
| `--card` | `rgba(255,255,255,.58)`, edge `rgba(255,255,255,.82)` | cards on the panel |
| `--ink` / `--ink-2` | `#10163a` / `#262d5a` | text on the panel |
| `--muted` / `--faint` | `#383f66` / `#454c72` | secondary text (solid tokens, never lowered with opacity) |
| `--acc` | `#3d63ec` (hi `#4a76ff`, lo `#2f59ea`) | primary buttons, active nav pill, meters, heat map peak |
| `--acc-text` | `#2c3eb8` | accent text on the panel |
| Dark card | `#262d58` → `#1b2149` | pack idea, next up, recommended plan, code |
| Status | good `#0a5f39`, bad `#9e1f3d`, warn `#6f4600` on their tinted backgrounds | pills and badges |

White text only sits on the accent gradient or the dark navy surfaces.

## Type
- **DM Sans** 400–700 for everything (nothing heavier than 700). Numbers use `font-variant-numeric: tabular-nums`.
- Page title 26–32px / 700 / -0.025em. Card titles 13.5px / 700. Body 13–14px. No breadcrumbs or eyebrow labels over page titles; only Home has a small date and live-status line (12.5px / 500, sentence case). Sidebar group label 11.5px / 600, sentence case. No uppercase tracked labels anywhere.
- No serif, no monospace except code and the build prompt.

## Shape and depth
- Radius: panel 30, sidebar 24, cards 20, inner wells 14–16, controls 10–12, pills 8.
- Cards: white glass with an inner top highlight and `0 10px 30px rgba(25,35,100,.12)`.
- Primary button: accent gradient with a soft blue glow. Secondary: white glass.

## Layout
- Desktop: 232px sidebar (Home, Channels, Calendar, Niche, Studio, Analyzer, Saved, then an Account group: AI connections, Plans, Account). HookLine uses its own words only: never "Workspace", "Portal" or other terms from the Becon Vanguard Group sites. Plan usage lives in the sidebar on desktop and in the top bar only on phones. Video results are one list with hairline dividers, actions on the right on desktop and a full-width button row on phones plus a column with the top bar (search pill "Scan a niche or paste a YouTube link", glass capsule with usage and the peach avatar) and the frosted panel.
- Phones (860px and under): the sidebar becomes a drawer behind the menu button, the search pill drops to its own row, the panel scrolls with the page, grids go to 2 columns or 1.
- Channels works like vidIQ's channel linking: an empty state with the three Google steps and one Link button, then one row per linked channel (avatar, name, handle, subscribers, Open, Unlink). A channel opens to 4 stat tiles (28 days), the setup check, a full-width views-per-day bar chart (neutral blue bars, the best day in the accent) and the recent and scheduled uploads list. The YouTube terms, Google privacy and revoke links sit under every Link button.
- Calendar: a month grid with hairline dividers (no card per day), entries as small chips with the time and a title that wraps to two lines. Planned packs have a dashed accent border, scheduled YouTube videos are solid accent, published ones are green; the legend and each chip's label say which, so color is never the only signal. On phones the grid becomes an agenda list by day.
- Test checkout: an amber note says it's a test before anything else; order summary on the left, payment on the right, test-card buttons under Pay. Only the public test card numbers are ever sent.
- Edit video and upload sheets are wide on desktop (up to 1360px): the video plays on the left (YouTube player for posted videos, the picked file for uploads), title, description and tags in the middle, AI suggestions and settings on the right, and a sticky footer with Save. Tablets put the player above the fields; phones show a small Shorts player with the title beside it. AI suggestions sit in a soft accent box; titles are tappable options, the description, tags and category each get one "Use it" button, and nothing changes on YouTube until Save.
- Home with a linked channel: a channel strip, then a dark "Today" card (a focus sentence and three ideas, each with format, pillar, title, opening line, the evidence, Write pack and Plan it), the 28-day numbers as a flat stat row with the views chart, breakouts, and on the right "What HookLine learned" (niche, pillars with share bars and views against usual, what drives views, best times, Shorts vs longform, rhythm) with hairline sections, then Coming up and usage. Gains are green and losses red, and the text always says the number, so colour is never the only signal.
- Studio works for every channel: a "How you make videos" switch (With AI tools / I film or voice it) swaps the style list (animation and AI styles, or talking to camera, voiceover, tutorial, vlog, gameplay, review, podcast, cooking) and hides "Prompt for" for filmed channels. Filmed packs show "Script and shot list" right under the idea instead of the AI build prompt; AI packs keep the build prompt and can add a narration script. Scripts read as rows (part and time on the left, the words to say in 15px, then what to show and on-screen text), with Copy and a full-screen reading view.
- Studio ideas: the optional "Your video idea" box sits under Niche, with one button that reads "Suggest ideas" or "Check my idea". Results replace the pack pane: a header (for a checked idea, the verdict badge, summary, what the data says, what to watch out for), then one card per idea with format and trend badges, title, what happens, opening line, why now, and a soft accent "Post it" line with the recommended time and the reason, then Build pack.
- Channel setup check sits on a channel's page under the stat tiles: an intro card with one button until it runs, then a score ring (green 85+, amber 60+, red below), the summary, Apply all and Check again, and findings grouped as Channel settings, Playlists and Videos. On desktop each finding is two columns: the problem and why it matters on the left, the fix card (editable text, a picker, a trailer preview or the videos going into a playlist, with Apply) on the right. Priority badges say Fix first, Worth fixing or Small win in words; applied fixes collapse to one line. Every group ends with a green "Looks good" box listing the checks that passed, so the full scan always shows. Video findings get bulk fixes: a category picker with a ticked list of the videos to move, and "Fix with AI" for tags or descriptions, which previews each video's new tags or description (editable, untick to skip) before saving to YouTube, 20 videos at a time.
- On a channel's page the views chart runs full width and short (150px), with the uploads list full width under it, so no column is left half empty.
- The avatar (top right) opens the account menu: the signed-in account with its plan, other accounts on this browser to switch to in one press, Add another account, Account settings, Plans and billing, Sign out, and Sign out of all accounts. Each account keeps its own sign-in session in the browser (a separate Firebase app per account), so switching reloads straight into the other account; the sign-in sheet lists the accounts used on this browser and fills in the email of the one being signed back into.
- New features show only when the live server lists them in `features` (health and /api/me), so the app can ship before a server deploy.
- Saved is a simple list: one row per pack (cover, name, format, niche, saved date, post time) with Open, Copy and Delete, newest first, plus search and a format filter. No board.

## Motion
- Page change: blocks rise in (10px, blur 6px to sharp, .5s `cubic-bezier(.22,.8,.24,1)`, 45ms stagger).
- Buttons and nav: .18s colour and background. Sheets pop in at .2s.
- `prefers-reduced-motion` turns animation off.

## Never
Emoji as icons, made-up testimonials, logos, ratings or user counts, filler copy, cards nested three deep, kanban boards for the library, grey text lowered with opacity, mixing in other style skills (glassmorphism V3, Aurora Glass) unless asked.

## Video analyzer actions
- Button row under the player: Generate idea (primary), Copy pack, Scan this niche, Open on YouTube. Copy pack copies the whole video as Markdown (video, channel, exact performance numbers, title, description, tags, hashtags, thumbnail link, and the AI breakdown when one exists) for pasting into any AI tool; the toast says "Pack copied. Paste it into any AI tool".
- Videos on the person's own linked channel get a note with "Download from YouTube Studio". HookLine never downloads YouTube videos itself.

## Learning on Home, ideas and packs
- "What HookLine learned" adds, after the pillars: "What HookLine follows when it writes for you" (the playbook rules as a plain list, 12.5px, the "recent uploads" lines left out because the next section shows them) and "How your latest uploads did" (title, Worked / As usual / Below usual with the multiple in green, ink or red, then one 11.5px line with the forecast, why, the 48-hour test and one quality note), ending with the model's accuracy sentence. Pillars that are rising or cooling get one 11.5px line under the row ("Rising lately: newest uploads 2.1x usual"). Text always states the result, so colour is never the only signal.
- Today ideas: a "Rides" line linking the real niche video the idea builds on (views, age, times its channel's subscribers) and a "Forecast" line (about Nx your typical views, or "about your typical views" between 0.9x and 1.1x).
- Packs: one line under the logline on the dark idea card (rgba(222,230,255,.82), bold parts white) naming the channel learning and niche learning it was built from and the forecast.
- "Your best posting times" has a Shorts group and a Longform group (12px / 700 sub-labels). A format without its own windows says why (too few uploads, or no time stands out) and that the niche's times for that format are used.
- Channel page "Recent and scheduled uploads": a row of filter chips under the header (Public, Scheduled, Private, Unlisted, each with its count, shown only when that kind exists). On is the dark chip, off is the light one; Unlisted is off by default and the choice is remembered on the browser. With everything filtered out the list says so.
- Home "Coming up" lists only the selected channel's packs (planned for it, uploaded to it, or written from its learning). A channel with no public or scheduled videos shows a plain note in Today and What HookLine learned instead of borrowed ideas.
- Saved packs show one channel at a time, the one picked in the header, and a note offers packs that have no channel yet. Each row has a channel select to move a pack. The count badge and CSV follow the picked channel.
- Calendar follows the picked channel. Counts, days and the plan follow the picked channel; Plan with AI names the channel it writes for and only avoids that channel's taken slots.
- One channel picker for the whole site: header, left of plan usage and the account button, shown when 2 or more channels are linked. Avatar only on phones. Pages never carry their own channel picker.
