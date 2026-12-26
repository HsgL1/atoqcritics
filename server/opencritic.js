// Оценка OpenCritic и дневной лимит запросов к нему.
const { OPENCRITIC_API_KEY } = require('./config');
const { pool } = require('./db');
const { cleanGameQueryTitle, pickBestTitleCandidate, slugifyGameTitle } = require('./titles');

// The free RapidAPI plan allows only a small number of requests per day.
// The counter lives in the database, so restarts of the server (Render's free
// plan sleeps and wakes up several times a day) no longer reset it.
// Every request to RapidAPI counts: a game lookup is usually 2 requests (search + details).
const OC_DAILY_LIMIT = Math.max(2, Math.floor(Number(process.env.OPENCRITIC_DAILY_LIMIT) || 20));

// Part of the daily budget kept for people rating new games; the background backfill never touches it.
const OC_USER_RESERVE = Math.min(6, Math.floor(OC_DAILY_LIMIT / 3));
const OC_BACKFILL_LIMIT = OC_DAILY_LIMIT - OC_USER_RESERVE;

// Part of the backfill share kept for updating games that already have both scores.
// Such an update takes one request, because the game's OpenCritic id is known.
const OC_REFRESH_PER_RUN = Math.min(3, Math.floor(OC_BACKFILL_LIMIT / 4));
let openCriticRateLimitedUntil = 0;

function utcDayString(ts = Date.now()) {
  return new Date(ts).toISOString().slice(0, 10);
}

function nextUtcMidnight(ts = Date.now()) {
  const d = new Date(ts);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1);
}

// Atomically takes one request from today's budget. Returns false when the budget
// (up to `cap`) is used up, when RapidAPI said the quota is exhausted, or on DB errors.
async function takeOpenCriticRequest(cap = OC_DAILY_LIMIT) {
  const now = Date.now();
  if (now < openCriticRateLimitedUntil) return false;
  try {
    const { rows } = await pool.query(`
      INSERT INTO api_daily_usage (name, day, used, paused_until)
      VALUES ('opencritic', $1, 1, 0)
      ON CONFLICT (name) DO UPDATE SET
        used = CASE WHEN api_daily_usage.day = EXCLUDED.day THEN api_daily_usage.used + 1 ELSE 1 END,
        day = EXCLUDED.day
      WHERE api_daily_usage.paused_until <= $3
        AND (api_daily_usage.day <> EXCLUDED.day OR api_daily_usage.used < $2)
      RETURNING used
    `, [utcDayString(now), cap, now]);
    if (!rows.length) {
      const st = await pool.query("SELECT paused_until FROM api_daily_usage WHERE name = 'opencritic'");
      const pausedUntil = Number(st.rows[0] && st.rows[0].paused_until) || 0;
      if (pausedUntil > now) openCriticRateLimitedUntil = pausedUntil;
      return false;
    }
    return true;
  } catch (err) {
    console.warn('[OpenCritic] Could not read daily budget, skipping lookup:', err.message);
    return false;
  }
}

async function openCriticBudgetLeft(cap = OC_DAILY_LIMIT) {
  const now = Date.now();
  if (now < openCriticRateLimitedUntil) return 0;
  try {
    const { rows } = await pool.query("SELECT day, used, paused_until FROM api_daily_usage WHERE name = 'opencritic'");
    const r = rows[0];
    if (!r) return cap;
    if (Number(r.paused_until) > now) {
      openCriticRateLimitedUntil = Number(r.paused_until);
      return 0;
    }
    if (r.day !== utcDayString(now)) return cap;
    return Math.max(0, cap - Number(r.used || 0));
  } catch {
    return 0;
  }
}

// RapidAPI answered 429: stop all OpenCritic requests until the next UTC day, also across restarts.
async function pauseOpenCriticUntilTomorrow() {
  const until = nextUtcMidnight();
  openCriticRateLimitedUntil = until;
  console.warn(`[OpenCritic] RapidAPI daily quota reached (429), pausing OpenCritic lookups until ${new Date(until).toISOString()}.`);
  try {
    await pool.query(`
      INSERT INTO api_daily_usage (name, day, used, paused_until)
      VALUES ('opencritic', $1, $2, $3)
      ON CONFLICT (name) DO UPDATE SET paused_until = EXCLUDED.paused_until
    `, [utcDayString(), OC_DAILY_LIMIT, until]);
  } catch {}
}

// Returns { found: {score, tier, url} | null, checked: boolean }.
// `checked` is true only when OpenCritic actually answered the search, so a game
// that is simply not on OpenCritic isn't searched again for OC_RECHECK_MS.
// With opts.knownId the search is skipped, so the lookup takes one request instead of two.
async function fetchOpenCriticByTitle(gameTitle, opts = {}) {
  const notChecked = { found: null, checked: false };
  const cleanQuery = cleanGameQueryTitle(gameTitle);
  if (cleanQuery.length < 2) return notChecked;
  const searchCap = opts.budgetCap || OC_DAILY_LIMIT;

  const hosts = [];
  if (OPENCRITIC_API_KEY) {
    hosts.push({
      name: 'rapidapi',
      base: 'https://opencritic-api.p.rapidapi.com',
      headers: {
        'x-rapidapi-key': OPENCRITIC_API_KEY,
        'x-rapidapi-host': 'opencritic-api.p.rapidapi.com',
        'Accept': 'application/json'
      }
    });
  }
  hosts.push({
    name: 'direct',
    base: 'https://api.opencritic.com/api',
    headers: {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
      'Accept': 'application/json',
      'Referer': 'https://opencritic.com/'
    }
  });

  let checked = false;
  for (const h of hosts) {
    const isRapid = h.name === 'rapidapi';
    if (isRapid && !(await takeOpenCriticRequest(searchCap))) continue;
    let best = opts.knownId ? { id: opts.knownId, name: gameTitle } : null;
    if (!best) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 5000);
      let results = null;
      try {
        const res = await fetch(`${h.base}/game/search?criteria=${encodeURIComponent(cleanQuery)}`, {
          signal: controller.signal,
          headers: h.headers
        });
        clearTimeout(timer);
        if (res.status === 429 && isRapid) {
          await pauseOpenCriticUntilTomorrow();
          continue;
        }
        if (!res.ok) {
          if (isRapid) console.warn(`[OpenCritic] RapidAPI search status ${res.status} for "${cleanQuery}"`);
          continue;
        }
        results = await res.json();
      } catch {
        clearTimeout(timer);
        continue;
      }
      if (!Array.isArray(results)) continue;
      if (!results.length) { checked = true; continue; }

      best = pickBestTitleCandidate(gameTitle, results, x => x.name, null);
      if (!best || !best.id) { checked = true; continue; }

      // The details request also counts; it may use the whole daily limit so a started lookup can finish.
      if (isRapid && !(await takeOpenCriticRequest(OC_DAILY_LIMIT))) continue;
    }
    let detail = null;
    const dController = new AbortController();
    const dTimer = setTimeout(() => dController.abort(), 5000);
    try {
      const dRes = await fetch(`${h.base}/game/${best.id}`, { signal: dController.signal, headers: h.headers });
      clearTimeout(dTimer);
      if (dRes.status === 429 && isRapid) {
        await pauseOpenCriticUntilTomorrow();
        continue;
      }
      if (dRes.ok) detail = await dRes.json();
    } catch {
      clearTimeout(dTimer);
    }
    if (!detail) continue;
    checked = true;
    const rawScore = Number(detail.topCriticScore);
    if (!Number.isFinite(rawScore) || rawScore < 0) continue;
    const slug = slugifyGameTitle(detail.name || best.name || 'game') || 'game';
    return {
      found: {
        score: Math.min(100, Math.max(0, Math.round(rawScore))),
        tier: detail.tier || null,
        url: `https://opencritic.com/game/${best.id}/${slug}`
      },
      checked: true
    };
  }
  return { found: null, checked };
}

module.exports = {
  OC_DAILY_LIMIT,
  OC_BACKFILL_LIMIT,
  OC_REFRESH_PER_RUN,
  openCriticBudgetLeft,
  fetchOpenCriticByTitle
};
