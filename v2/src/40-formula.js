
/* ---------- template engine (fallback when AI is off or fails): every Generate picks a fresh angle ---------- */
const pick = a => a[Math.floor(Math.random() * a.length)];
const wpick = (items, w) => { const tot = w.reduce((x, y) => x + y, 0); let r = Math.random() * tot; for (let i = 0; i < items.length; i++) { r -= w[i]; if (r <= 0) return items[i]; } return items[items.length - 1]; };
const shuffle = a => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const lc = s => s.toLowerCase();
const ARCH = {
  vs: { pats: ['vs'], names: [(S, T) => `${S} vs ${T}`, (S, T) => `${S} vs ${T}: The Rematch`],
    log: [(S, T) => `${S} goes head-to-head with ${T}. Every round raises the stakes until someone finds a way to cheat.`, (S, T) => `A straight fight between ${S} and ${T}, scored round by round, where the underdog keeps finding dirtier tricks.`],
    hooks: [(S, T) => `Open mid-fight: ${S} and ${T} lock eyes, freeze-frame with huge “${S.toUpperCase()} VS ${T.toUpperCase()}” text.`, (S, T) => `Two corners light up, ${S} on the left and ${T} on the right, and the bell rings on frame one.`],
    titles: [(S, T) => `${S} vs ${T}`, (S, T) => `${S} vs ${T}… Who Wins?`, (S, T) => `${S} vs ${T} (Rematch)`], thumbs: [(S, T) => `${S} VS ${T}`, () => 'WHO WINS?'] },
  can: { pats: ['q'], names: [(S, T) => `Can ${S} Beat ${T}?`, (S, T) => `Can ${S} Escape ${T}?`],
    log: [(S, T) => `${S} tries to beat ${T}. Each attempt fails in a bigger, funnier way until one ridiculous idea works.`, (S, T) => `${S} is trapped with ${T} and has to think their way out, one failed plan at a time.`],
    hooks: [(S, T) => `The question fills the screen: “CAN ${S.toUpperCase()} BEAT ${T.toUpperCase()}?” as ${T} towers over ${S}.`, (S, T) => `${S} looks up at ${T}, gulps, and a countdown starts.`],
    titles: [(S, T) => `Can ${S} Beat ${T}?`, (S, T) => `Can ${S} Survive ${T}?`, (S, T) => `Can ${S} Escape ${T}?`], thumbs: [() => 'CAN HE WIN?!', () => 'IMPOSSIBLE?'] },
  made: { pats: ['first'], names: [(S, T) => `I Made ${S} Fight ${T}`, (S, T) => `I Trapped ${S} Inside ${T}`],
    log: [(S, T) => `The creator drops ${S} into a world full of ${T} and keeps changing the rules mid-fight.`, (S, T) => `The creator's hand keeps “helping” ${S} against ${T}, and every helpful edit makes it worse.`],
    hooks: [(S, T) => `A hand drops ${S} straight into ${T} in the first second.`, (S, T) => `A cursor drags ${S} onto the screen and clicks “START”. ${T} appears instantly.`],
    titles: [(S, T) => `I Made ${S} Fight ${T}`, (S, T) => `I Trapped ${S} Inside ${T}`, (S, T) => `I Gave ${S} the Power of ${T}`], thumbs: [(S, T) => `${S} IN ${T}?!`, () => 'I MADE THIS?'] },
  levels: { pats: ['num'], names: [(S, T) => `${S} Survives 100 Levels of ${T}`, (S, T) => `Every Level, ${T} Gets Harder`],
    log: [(S, T) => `${S} has to clear level after level of ${T}, each harder than the last, with a counter racing up on screen.`, (S, T) => `A level-select run through ${T}: easy, hard, insane, and a secret level nobody expected.`],
    hooks: [(S, T) => `Start on level 99 with ${S} barely hanging on, then smash-cut to “LEVEL 1”.`, (S, T) => `A level counter spins from 1 to 100 while ${S} gets flung across the screen.`],
    titles: [(S, T) => `${S} Survives 100 Levels of ${T}`, (S, T) => `Every Level, ${T} Gets Harder`, (S, T) => `${S} vs Level 100 ${T}`], thumbs: [() => 'LEVEL 100?!', () => 'LEVEL 1 vs 100'] },
  cliff: { pats: ['ell', 'emoji'], names: [(S, T) => `${S} Has ONE Shot Left…`, (S, T) => `This Is ${S}'s Last Chance…`],
    log: [(S, T) => `${S} is one mistake away from losing to ${T}. Every try gets closer, and the last one ends on a cliffhanger.`, (S, T) => `Down to the last life against ${T}, ${S} has to land a move that has never worked before.`],
    hooks: [(S, T) => `First frame: ${S} at the edge with a blinking “1 LIFE LEFT” counter while ${T} closes in.`, (S, T) => `A heartbeat sound, a red vignette, and ${S}'s health bar at 1%.`],
    titles: [(S, T) => `${S} Has ONE Shot Left…`, (S, T) => `${T} Wasn't Ready for This…`, (S, T) => `This Is ${S}'s Last Chance…`], thumbs: [() => 'ONE SHOT LEFT…', () => 'LAST CHANCE…'] },
  pov: { pats: ['pov'], names: [(S, T) => `pov: you're ${lc(S)} and ${lc(T)} just showed up`, (S, T) => `pov: ${lc(T)} picked the wrong ${lc(S)}`],
    log: [(S, T) => `First-person story: the viewer is ${S}, and ${T} turns an ordinary moment into chaos.`, (S, T) => `Told from ${S}'s eyes: ${T} thinks this will be easy and finds out the hard way.`],
    hooks: [(S, T) => `The camera is the viewer's eyes; ${T} bursts into frame in the first second.`, (S, T) => `Over-the-shoulder shot of ${S} as ${T} slowly turns around.`],
    titles: [(S, T) => `pov: ${lc(S)} meets ${lc(T)}`, (S, T) => `pov: ${lc(T)} picked the wrong ${lc(S)}`], thumbs: [(S, T) => `POV: ${T}`, () => 'POV…'] },
  help: { pats: ['caps', 'ex', 'emoji'], names: [(S, T) => `Help ${S} Escape ${T}!`, (S, T) => `Only YOU Can Save ${S}`],
    log: [(S, T) => `${S} talks straight to the viewer and asks for help getting out of ${T}. The viewer's “help” changes what happens next.`, (S, T) => `An interactive Short: the viewer is told to tap, like or swipe, and ${S} reacts as if it worked.`],
    hooks: [(S, T) => `${S} looks into the camera and points: “Quick, I need your help!” as ${T} rumbles behind.`, (S, T) => `${S} knocks on the screen from the inside: “Hey! Tap here!”`],
    titles: [(S, T) => `Help ${S} Escape ${T}!`, (S, T) => `${S} NEEDS Your Help…`, (S, T) => `Only YOU Can Save ${S}`], thumbs: [() => 'HELP HIM!', () => 'TAP TO SAVE HIM'] },
  grow: { pats: ['caps', 'num'], names: [(S, T) => `Every Time ${S} Wins, ${T} Gets Bigger`, (S, T) => `${T} Keeps Getting Bigger…`],
    log: [(S, T) => `Each time ${S} wins a round, ${T} comes back bigger, until it fills the whole screen.`, (S, T) => `A size-escalation battle: ${T} grows every 5 seconds and ${S} has to keep up.`],
    hooks: [(S, T) => `A tiny ${T} pops into frame, ${S} laughs, and it doubles in size.`, (S, T) => `A size meter on screen jumps from “S” to “XXL” as ${T} grows.`],
    titles: [(S, T) => `Every Time ${S} Wins, ${T} Gets Bigger`, (S, T) => `${T} Keeps Getting Bigger…`, (S, T) => `${S} vs GIANT ${T}`], thumbs: [() => 'IT KEEPS GROWING', (S, T) => `GIANT ${T}?!`] },
  swap: { pats: ['q', 'vs'], names: [(S, T) => `What If ${S} Became ${T}?`, (S, T) => `${S} and ${T} Swapped Places`],
    log: [(S, T) => `${S} wakes up with ${T}'s powers, and everything they know stops working.`, (S, T) => `${S} and ${T} swap places for one day and each tries to ruin the other.`],
    hooks: [(S, T) => `A flash, a swap sound, and ${S} is suddenly in ${T}'s body.`, (S, T) => `“WHAT IF…” text slams in over ${S} glitching into ${T}.`],
    titles: [(S, T) => `What If ${S} Became ${T}?`, (S, T) => `${S} and ${T} Swapped Places`, (S, T) => `${S} but It's ${T}`], thumbs: [() => 'WHAT IF?!', () => 'SWAPPED!'] },
  team: { pats: ['vs'], names: [(S, T) => `${S} and ${T} Team Up`, (S, T) => `${S} + ${T} vs Everyone`],
    log: [(S, T) => `Sworn enemies ${S} and ${T} have to work together against something worse than either of them.`, (S, T) => `${S} and ${T} hate each other, but the only way out is together.`],
    hooks: [(S, T) => `${S} and ${T} mid-fight, then both freeze and slowly look up at something huge.`, (S, T) => `A handshake between ${S} and ${T}… and one of them is clearly lying.`],
    titles: [(S, T) => `${S} and ${T} Team Up`, (S, T) => `${S} + ${T} vs Everyone`, (S, T) => `${S} and ${T} Had to Work Together`], thumbs: [() => 'TEAM UP?!', () => 'ENEMIES → ALLIES'] },
  secret: { pats: ['ell'], names: [(S, T) => `${S} Found Something Inside ${T}…`, (S, T) => `The Secret Behind ${T}`],
    log: [(S, T) => `${S} discovers a hidden door inside ${T}, and what's behind it changes the whole fight.`, (S, T) => `Everyone thinks they know ${T}, until ${S} finds the hidden layer underneath.`],
    hooks: [(S, T) => `A crack of light inside ${T}; ${S} leans in, and we cut before we see it.`, (S, T) => `${S} whispers “wait… what is THAT?” while zooming toward a hidden detail.`],
    titles: [(S, T) => `${S} Found Something Inside ${T}…`, (S, T) => `The Secret Behind ${T}`, (S, T) => `Nobody Noticed This About ${T}…`], thumbs: [() => 'WHAT IS THAT?', () => 'HIDDEN…'] },
  timer: { pats: ['num', 'caps'], names: [(S, T) => `${S} Has 60 Seconds to Beat ${T}`, (S, T) => `${S} vs ${T}, but It Changes Every 10 Seconds`],
    log: [(S, T) => `A ticking clock: ${S} has exactly 60 seconds to beat ${T}, shown in real time.`, (S, T) => `Every 10 seconds the rules of the fight between ${S} and ${T} randomly change.`],
    hooks: [(S, T) => `A big timer starts at 0:60 and ${S} sprints toward ${T} on frame one.`, (S, T) => `A slot machine spins “NEW RULE!” and lands as ${S} faces ${T}.`],
    titles: [(S, T) => `${S} Has 60 Seconds to Beat ${T}`, (S, T) => `${S} vs ${T}, but It Changes Every 10 Seconds`], thumbs: [() => '60 SECONDS', () => 'NEW RULE!'] },
  origin: { pats: ['ell'], names: [(S, T) => `How ${S} Met ${T}`, (S, T) => `The Day ${T} Changed ${S} Forever`],
    log: [(S, T) => `The origin story nobody asked for but everyone needs: how the rivalry between ${S} and ${T} started.`, (S, T) => `A flashback episode: ${S} before the fame, and the moment ${T} showed up.`],
    hooks: [(S, T) => `Sepia flashback filter with “10 YEARS AGO…”, then ${T} walks in.`, (S, T) => `${S}, older and scarred, says: “Let me tell you how it started.”`],
    titles: [(S, T) => `How ${S} Met ${T}`, (S, T) => `The Day ${T} Changed ${S} Forever`, (S, T) => `${S}'s Origin Story`], thumbs: [() => 'THE ORIGIN', () => 'HOW IT STARTED'] },
  rank: { pats: ['num'], longOnly: true, names: [(S, T) => `${S} Tries Every ${T} Ever`, (S, T) => `Ranking Every ${T} Fight`],
    log: [(S, T) => `${S} works through every kind of ${T}, rating each one, until the S-tier one nearly wins.`, (S, T) => `A tier list come to life: each ${T} gets a fight with ${S} and a rank.`],
    hooks: [(S, T) => `A tier list on screen with one empty S-tier slot, and ${S} glaring at it.`, (S, T) => `A montage of 10 different ${T} in 10 seconds, then “let's rank them”.`],
    titles: [(S, T) => `${S} Tries Every ${T} Ever`, (S, T) => `Ranking Every ${T} Fight`, (S, T) => `${S} Fights Every Type of ${T}`], thumbs: [() => 'S TIER?', () => 'EVERY ONE?!'] }
};
const PAT_BOOST = {};
for (const [k, a] of Object.entries(ARCH)) for (const p of a.pats) (PAT_BOOST[p] = PAT_BOOST[p] || []).push(k);
const RIVALS = ['the Giant Boss', 'an Evil Clone', 'the Final Level', 'a Tiny Menace', 'the Animator', 'a Glitch', 'the Shadow Version'];
const ESC_S = [(S, T) => `three attempts against ${T}, each bigger and faster than the last`, (S, T) => `${T} copies every move ${S} makes, so ${S} has to improvise`, (S, T) => `the arena shrinks every few seconds while ${S} dodges ${T}`, (S, T) => `${S} tries three gadgets on ${T}; each one backfires in a funnier way`, (S, T) => `each round gets faster and the music speeds up with it`];
const TWISTS = [(S, T, T2) => `${T2} crashes in and takes out both sides`, (S, T) => `the animator's cursor reaches in and changes the rules`, (S, T) => `${S} and ${T} realise they're being controlled and turn on the controller`, (S, T) => `the roles flip and ${T} becomes the underdog`, (S, T) => `a tiny side character steals the win`, (S, T) => `the scene rewinds and ${S} uses what they learned`, (S, T) => `${T} was a disguise; something bigger was behind it all along`];
const END_S = [() => 'Payoff that cuts back to the first frame so the Short loops.', () => 'Cliffhanger: freeze right before the final hit with “PART 2?” text.', () => 'Punchline reaction shot, then a hard cut to black.', () => 'Freeze on two outcomes and ask viewers to pick the winner in the comments.'];
const END_L = [(S, T, T2) => `Wrap up and tease ${T2} as the next rival on the end screen.`, () => 'Quiet epilogue scene, then an end screen pointing to part 2.', () => 'Post-credits sting that sets up the next episode.'];
const OPEN_S = [(S, T) => `${S} takes on ${T}, and it doesn't go how you think.`, (S, T) => `${S} thought this would be easy. ${T} had other plans.`, (S, T) => `${S} vs ${T}. Only one walks away.`, (S, T, l) => l];
const CTA_S = ['Who should win? Comment below 👇', 'Would you have done it differently? 👇', 'Part 2? Let me know in the comments 👇', 'Tag someone who needs to see this 👇'];
const SUB_L = [n => `Subscribe for more ${n}.`, n => `New ${n} every week. Subscribe so you don't miss part 2.`, () => 'Which round was your favorite? Tell me in the comments.'];
const EMOJI = ['😱', '🔥', '💀', '😳', '⚡', '🤯'];
const cap = x => /^pov/.test(x) ? x : x.charAt(0).toUpperCase() + x.slice(1);
const ATAGS = {
  vs: (s, t) => [`${s} vs ${t}`, `${t} vs ${s}`, 'who wins'], can: (s, t) => [`can ${s} beat ${t}`, 'impossible challenge'],
  made: (s, t) => [`i made ${s} fight ${t}`, 'animator vs animation'], levels: s => [`${s} 100 levels`, 'level 100', 'levels challenge'],
  cliff: () => ['last chance', 'one life left', 'cliffhanger'], pov: (s, t) => [`pov ${t}`, 'pov animation'],
  help: s => ['interactive shorts', `help ${s}`, 'save him'], grow: (s, t) => [`giant ${t}`, 'gets bigger every time'],
  swap: (s, t) => [`${s} becomes ${t}`, 'what if', 'body swap'], team: (s, t) => [`${s} and ${t}`, 'team up', 'enemies to allies'],
  secret: (s, t) => [`${t} secret`, 'hidden details', 'mystery'], timer: s => ['60 second challenge', `${s} 60 seconds`, 'rules change'],
  origin: s => [`${s} origin story`, 'how it started', 'backstory'], rank: (s, t) => [`every ${t} ranked`, 'tier list']
};
function bookSlot(c, dry = false) { // dry: look at the next slot without taking it
  if (c.days.length) {
    const k = 'cadence:' + c.chan.toLowerCase(), now = Date.now(), booked = LS.get(k, []).filter(t => t > now), cands = [];
    for (let w = 0; w < 8; w++) for (const d of c.days) {
      const t = new Date(); t.setHours(c.hour, 0, 0, 0); t.setDate(t.getDate() + (d - (t.getDay() + 6) % 7 + 7) % 7 + 7 * w);
      if (t > now) cands.push(t);
    }
    cands.sort((x, y) => x - y);
    const f = cands.find(x => !booked.includes(x.getTime())); if (!f) return null;
    if (!dry) { booked.push(f.getTime()); LS.set(k, booked); }
    const fd = (f.getDay() + 6) % 7, fb = Math.floor(c.hour / 3), hit = c.slots.find(sl => sl.d === fd && sl.b === fb);
    return { at: f.getTime(), when: fmtWhen(f), label: `Your schedule: ${DAYS[fd]} ${hr(c.hour, true)}`, cadence: true, hit: !!hit, avg: hit ? hit.avg : 0, n: hit ? hit.n : 0 };
  }
  if (!c.slots.length) return null;
  const k = 'booked:' + c.niche.toLowerCase() + '|' + c.fmt, now = Date.now();
  const booked = LS.get(k, []).filter(t => t > now);
  const cands = [];
  for (let w = 0; w < 8; w++) for (const sl of c.slots) { const d = nextSlot(sl.d, sl.b); d.setDate(d.getDate() + 7 * w); cands.push({ d, sl }); }
  cands.sort((x, y) => x.d - y.d);
  const f = cands.find(x => !booked.includes(x.d.getTime()));
  if (!f) return null;
  if (!dry) { booked.push(f.d.getTime()); LS.set(k, booked); }
  return { at: f.d.getTime(), when: fmtWhen(f.d), label: `${DAYS[f.sl.d]} ${blk(f.sl.b, true)}`, avg: f.sl.avg, n: f.sl.n };
}
const histKey = c => 'gens:' + c.niche.toLowerCase() + '|' + c.fmt;
function formula(c) {
  const S = c.subject || 'Hero';
  const pool = c.hot.length ? c.hot.slice(0, 8) : RIVALS;
  const hist = LS.get(histKey(c), []);
  const boost = {}; c.pats.forEach((p, i) => (PAT_BOOST[p.k] || []).forEach(k => { boost[k] = (boost[k] || 0) + (3 - Math.min(i, 2)) * p.top; }));
  const keys = Object.keys(ARCH).filter(k => !(ARCH[k].longOnly && c.fmt === 'short'));
  let archKey, T, tries = 0;
  do {
    archKey = wpick(keys, keys.map(k => 1 + 4 * (boost[k] || 0)));
    T = wpick(pool, pool.map((_, i) => 1 / (i + 1)));
    tries++;
  } while (tries < 25 && (hist.includes(archKey + '|' + T) || (hist[0] || '').startsWith(archKey + '|')));
  const others = pool.filter(x => x !== T), T2 = others.length ? pick(others.slice(0, 4)) : pick(RIVALS.filter(x => x !== T));
  LS.set(histKey(c), [archKey + '|' + T, ...hist].slice(0, 20));
  const A = ARCH[archKey];
  const name = cap(pick(A.names)(S, T)), log = cap(pick(A.log)(S, T)), hook = cap(pick(A.hooks)(S, T));
  // titles: the chosen angle first, then pattern-matched angles, never repeated
  const titleAngles = [archKey, ...shuffle(Object.keys(boost)).sort((a, b) => boost[b] - boost[a]), ...shuffle(keys)];
  const tk = 'titles:' + histKey(c), usedT = LS.get(tk, []);
  const titles = [];
  for (const pass of [0, 1]) for (const k of [...new Set(titleAngles)]) {
    if (titles.length >= 5) break;
    for (const f of shuffle(ARCH[k].titles)) {
      const t = cap(f(S, titles.length % 3 === 2 ? T2 : T));
      if (!titles.includes(t) && [...t].length <= 80 && (pass || !usedT.includes(t))) { titles.push(t); break; }
    }
  }
  LS.set(tk, [...titles, ...usedT].slice(0, 40));
  const useEmoji = c.pats.some(p => p.k === 'emoji' && p.top >= 0.3), useHash = c.fmt === 'short' && c.pats.some(p => p.k === 'hash' && p.top >= 0.3);
  const titlesF = titles.map((t, i) => (useEmoji && i < 2 ? t + ' ' + pick(EMOJI) : t) + (useHash ? ' #shorts' : ''));
  const twist = pick(TWISTS)(S, T, T2);
  const beats = c.fmt === 'short' ? [
    `0–2s · Hook: ${hook}`,
    `2–8s · Setup: ${pick([`show who ${S} is and what's at stake in one line of on-screen text`, `a quick title card sets the rule, then ${T} appears`, `${S} is calm and confident until ${T} shows up`])}.`,
    `8–20s · Escalation: ${pick(ESC_S)(S, T)}.`,
    `20–30s · Twist: ${twist}.`,
    `30–35s · ${pick(END_S)(S, T, T2)}`
  ] : [
    `0:00–0:30 · Cold open: ${hook} Then “how did we get here?”`,
    `0:30–2:00 · Setup: ${pick([`the rules, the stakes and who ${S} is up against`, `${S}'s normal day, interrupted by ${T}`, `a training montage that clearly isn't enough`])}.`,
    `2:00–5:00 · Escalation: ${pick(ESC_S)(S, T)}, each round ending on a small win or loss.`,
    `5:00–7:00 · Midpoint twist: ${twist}.`,
    `7:00–9:00 · Climax: ${pick([`the all-out final round, the biggest visuals of the video`, `${S} uses everything learned so far in one long take`, `a comeback from 1% health`])}.`,
    `Final 20s · ${pick(END_L)(S, T, T2)}`
  ];
  const tags = [];
  const addTag = t => { t = t.toLowerCase().trim(); if (t && !tags.includes(t) && tags.join(',').length + t.length < 470) tags.push(t); };
  [c.niche, S, T, ...ATAGS[archKey](lc(S), lc(T)), T2, ...shuffle(c.kws.slice(0, 16)).slice(0, 8), ...shuffle((c.seed?.tags || []).slice(0, 12)).slice(0, 5), `${c.niche} ${c.fmt === 'short' ? 'shorts' : 'video'}`].forEach(addTag);
  const hashtags = [...new Set([camel(S), camel(T), c.fmt === 'short' ? pick(['#shorts', '#shorts', camel(ATAGS[archKey](lc(S), lc(T))[0])]) : pick([camel(c.niche), camel(ATAGS[archKey](lc(S), lc(T))[0])])])].slice(0, 3);
  addTag(`${c.niche} ${YEAR}`); addTag(`${S} ${YEAR}`);
  const description = c.fmt === 'short'
    ? `${pick(OPEN_S)(S, T, log)}\nThe ${lc(c.niche)} ${YEAR} short everyone's arguing about. ${pick(CTA_S)}\n\n${hashtags.join(' ')}`
    : `Watch next: part 2 is on the end screen.\n\n${log}\n\nIf you're into ${lc(c.niche)} in ${YEAR}, this one takes the trend and pushes it further.\n\n0:00 Cold open\n0:30 The setup\n2:00 Round 1\n3:00 Round 2\n4:00 Round 3\n5:00 The twist\n7:00 ${pick(['Final showdown', 'The comeback', 'Last round'])}\n\n${pick(SUB_L)(c.niche)}\n\n${hashtags.join(' ')}`;
  const tr = c.trend[0];
  const thumbText = pick(A.thumbs)(S, T).toUpperCase();
  const hookPlan = c.fmt === 'short'
    ? [`0–1s · Payoff first: ${hook}`, `1–2s · On-screen text that teases the twist without giving it away`, `2–3s · The struggle: ${S} is already losing to ${T}`]
    : [`0:00 · Show the payoff first: the biggest moment of the video, then freeze`, `0:10 · The struggle: ${S} keeps losing to ${T}`, `0:20 · Mirror: “If you've ever felt stuck against something bigger, this is you”`, `0:30 · Reframe: the fight was never about strength`, `0:40 · Promise: by the end, ${S} finds the one move that works`, `0:50 · Tease: one moment nobody expects, held back until the end`];
  return { idea: { name, logline: log, hook, beats: beats.map((b, i) => i < beats.length - 1 ? b.replace(/\.?$/, '. But that wasn\'t the end of it…') : b) },
    titles: titlesF.slice(0, 3), description, tags, hashtags, thumbText, angle: archKey,
    trendTag: tr ? 'TREND' : 'EVERGREEN', trend: tr ? `Rides what's hot this week: “${tr.title}” is pulling ${num(tr.vph)} views/hour.` : 'No clear trend in this scan, so this one is evergreen.',
    onNiche: true, nicheNote: `Stays on ${c.chan || c.niche}.`, hookPlan,
    thumbs: [{ visual: `${S} pointing at ${T} at the peak moment, dark plain background, red arrow to the key spot`, text: thumbText }],
    endScreen: `Part 2: ${S} vs ${T2}`,
    shortsCuts: c.fmt === 'long' ? [`The cold open moment as a standalone hook`, `The midpoint twist with ${T2 !== T ? T2 : T}`, `The final hit, cut right before the result`] : [] };
}
