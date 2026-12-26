// Оценки критиков: хранение, обновление и ежедневная дозагрузка.
const { OPENCRITIC_API_KEY, RAWG_API_KEY } = require('./config');
const { pool } = require('./db');
const { fetchSteamEnglishInfo } = require('./steam-api');
const { isMcUrlMatchingTitle } = require('./titles');
const { fetchMetacriticBest } = require('./metacritic');
const {
  fetchOpenCriticByTitle,
  OC_REFRESH_PER_RUN,
  openCriticBudgetLeft,
  OC_BACKFILL_LIMIT,
  OC_DAILY_LIMIT
} = require('./opencritic');

const MC_LOGIC_VERSION = 7;

// A game that OpenCritic doesn't know is not searched again for this long.
const OC_RECHECK_MS = 14 * 24 * 60 * 60 * 1000;
const RATINGS_REFRESH_AFTER_MS = 30 * 24 * 60 * 60 * 1000;

async function ensureExternalRatings(appId, gameTitle, force = false, opts = {}) {
  const numAppId = Number(appId) || 0;
  const cleanTitle = String(gameTitle || '').trim();
  if (numAppId <= 0 && !cleanTitle) return null;
  const gKey = numAppId > 0 ? `steam_${numAppId}` : `custom_${cleanTitle.toLowerCase()}`;
  const allowOc = opts.allowOc !== false;

  try {
    const existing = await pool.query('SELECT * FROM game_external_ratings WHERE game_key = $1', [gKey]);
    const row = existing.rows[0];
    const isUpToDateMc = row && Number(row.mc_version || 1) >= MC_LOGIC_VERSION;
    const hasBoth = row && row.mc_score !== null && row.oc_score !== null && isUpToDateMc;
    // OpenCritic was asked recently and doesn't know this game: don't spend the daily limit on it again yet.
    const ocRecentlyChecked = !!row && row.oc_score === null && (Date.now() - Number(row.oc_checked_at || 0)) < OC_RECHECK_MS;
    const FRESH_MS = hasBoth ? (14 * 24 * 60 * 60 * 1000) : (4 * 60 * 60 * 1000);

    // An update of both known scores, asked by the daily run. Scores set by hand stay as they are.
    const refresh = opts.refresh === true && !!hasBoth && !row.manual_override;
    const knownOcId = refresh ? (/opencritic\.com\/game\/(\d+)/.exec(row.oc_url || '') || [])[1] : null;

    if (row && !force && !refresh && isUpToDateMc) {
      if (row.manual_override && (!allowOc || row.oc_score !== null)) {
        return { mcScore: row.mc_score, mcUrl: row.mc_url, ocScore: row.oc_score, ocTier: row.oc_tier, ocUrl: row.oc_url };
      }
      if ((Date.now() - Number(row.updated_at || 0)) < FRESH_MS && (row.oc_score !== null || !allowOc || ocRecentlyChecked)) {
        return { mcScore: row.mc_score, mcUrl: row.mc_url, ocScore: row.oc_score, ocTier: row.oc_tier, ocUrl: row.oc_url };
      }
    }

    const needMc = force || refresh || !row || row.mc_score === null || !isUpToDateMc;
    const needOc = allowOc && (force || refresh || !row || (row.oc_score === null && !ocRecentlyChecked) || !isUpToDateMc);
    if (!needMc && !needOc) {
      return row ? { mcScore: row.mc_score, mcUrl: row.mc_url, ocScore: row.oc_score, ocTier: row.oc_tier, ocUrl: row.oc_url } : null;
    }

    const steamInfo = numAppId > 0 ? await fetchSteamEnglishInfo(numAppId) : null;
    const lookupTitle = (steamInfo && steamInfo.enTitle) ? steamInfo.enTitle : cleanTitle;

    const [mc, ocLookup] = await Promise.all([
      needMc ? fetchMetacriticBest(lookupTitle, steamInfo ? steamInfo.steamMc : null) : Promise.resolve(null),
      needOc ? fetchOpenCriticByTitle(lookupTitle, { budgetCap: opts.ocBudgetCap, knownId: knownOcId }) : Promise.resolve(null)
    ]);
    const oc = ocLookup ? ocLookup.found : null;
    const finalOcCheckedAt = (ocLookup && ocLookup.checked) ? Date.now() : (row ? (row.oc_checked_at || null) : null);

    const prevMcValid = row && (!row.mc_url || isMcUrlMatchingTitle(row.mc_url, lookupTitle));
    const finalMcScore = mc ? mc.score : (prevMcValid ? row.mc_score : null);
    const finalMcUrl = mc ? mc.url : (prevMcValid ? row.mc_url : null);
    const finalOcScore = oc ? oc.score : (row ? row.oc_score : null);
    const finalOcTier = oc ? oc.tier : (row ? row.oc_tier : null);
    const finalOcUrl = oc ? oc.url : (row ? row.oc_url : null);

    await pool.query(`
      INSERT INTO game_external_ratings (game_key, app_id, game_title, mc_score, mc_url, oc_score, oc_tier, oc_url, manual_override, mc_version, updated_at, oc_checked_at)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, FALSE, $9, $10, $11)
      ON CONFLICT (game_key) DO UPDATE SET
        game_title = EXCLUDED.game_title,
        mc_score = EXCLUDED.mc_score,
        mc_url = EXCLUDED.mc_url,
        oc_score = EXCLUDED.oc_score,
        oc_tier = EXCLUDED.oc_tier,
        oc_url = EXCLUDED.oc_url,
        manual_override = FALSE,
        mc_version = EXCLUDED.mc_version,
        updated_at = EXCLUDED.updated_at,
        oc_checked_at = EXCLUDED.oc_checked_at
    `, [gKey, numAppId, cleanTitle, finalMcScore, finalMcUrl, finalOcScore, finalOcTier, finalOcUrl, MC_LOGIC_VERSION, Date.now(), finalOcCheckedAt]);

    return {
      mcScore: finalMcScore,
      mcUrl: finalMcUrl,
      ocScore: finalOcScore,
      ocTier: finalOcTier,
      ocUrl: finalOcUrl
    };
  } catch (err) {
    console.error('[ExternalRatings] ensureExternalRatings error:', err.message);
    return null;
  }
}

let backfillRatingsRunning = false;

// The backfill runs at most once per this period. The time of the last run is kept in the
// database, so waking up from sleep on Render's free plan no longer starts it again.
const RATINGS_BACKFILL_EVERY_MS = 20 * 60 * 60 * 1000;

// Critics keep reviewing, so the scores we already show are asked again, the oldest first.
async function refreshOldestRatings(now = Date.now()) {
  const { rows } = await pool.query(`
    SELECT er.app_id, er.game_title, er.oc_url
    FROM game_external_ratings er
    WHERE er.mc_score IS NOT NULL AND er.oc_score IS NOT NULL
      AND COALESCE(er.manual_override, FALSE) = FALSE
      AND COALESCE(er.mc_version, 1) >= $1
      AND er.updated_at <= $2
      AND EXISTS (
        SELECT 1 FROM reviews r
        WHERE (CASE WHEN r.app_id > 0 THEN 'steam_' || r.app_id::text ELSE 'custom_' || LOWER(TRIM(r.game_title)) END) = er.game_key
      )
    ORDER BY er.updated_at ASC
    LIMIT $3
  `, [MC_LOGIC_VERSION, now - RATINGS_REFRESH_AFTER_MS, OC_REFRESH_PER_RUN]);
  let done = 0;
  for (const row of rows) {
    const need = /opencritic\.com\/game\/\d+/.test(row.oc_url || '') ? 1 : 2;
    if (OPENCRITIC_API_KEY && (await openCriticBudgetLeft(OC_BACKFILL_LIMIT)) < need) break;
    await ensureExternalRatings(row.app_id, row.game_title, false, { refresh: true, ocBudgetCap: OC_BACKFILL_LIMIT });
    done++;
    await new Promise(res => setTimeout(res, 500));
  }
  return done;
}

async function backfillExternalRatings() {
  if (backfillRatingsRunning) return;
  backfillRatingsRunning = true;
  try {
    const now = Date.now();
    // Claim today's run atomically: only proceeds if the last run was long enough ago.
    const claim = await pool.query(`
      INSERT INTO site_settings (key, value, updated_at)
      VALUES ('ratings_backfill_last_run', $1, $2)
      ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = EXCLUDED.updated_at
      WHERE site_settings.updated_at <= $3
      RETURNING key
    `, [String(now), now, now - RATINGS_BACKFILL_EVERY_MS]);
    if (!claim.rows.length) {
      console.log('[ExternalRatings] Auto-backfill skipped: already ran in the last 20h.');
      return;
    }

    console.log(`[ExternalRatings] Auto-backfill v${MC_LOGIC_VERSION} start (RAWG: ${RAWG_API_KEY ? 'ON' : 'OFF'}, OpenCritic: ${OPENCRITIC_API_KEY ? 'ON' : 'OFF'}, OC budget for backfill: ${OC_BACKFILL_LIMIT}/${OC_DAILY_LIMIT} requests per day)`);
    const ocRecheckBefore = now - OC_RECHECK_MS;
    const { rows } = await pool.query(`
      SELECT app_id, game_title, gkey, has_mc_v4, has_oc
      FROM (
        SELECT DISTINCT ON (sub.gkey)
          sub.app_id,
          sub.game_title,
          sub.gkey,
          sub.latest_at,
          (er.mc_score IS NOT NULL AND COALESCE(er.mc_version, 1) >= $1) AS has_mc_v4,
          (COALESCE(er.mc_version, 1) >= $1 AND (er.oc_score IS NOT NULL OR COALESCE(er.oc_checked_at, 0) > $2)) AS has_oc
        FROM (
          SELECT r.app_id, r.game_title, r.created_at AS latest_at,
            CASE WHEN r.app_id > 0 THEN 'steam_' || r.app_id::text ELSE 'custom_' || LOWER(TRIM(r.game_title)) END AS gkey
          FROM reviews r
        ) sub
        LEFT JOIN game_external_ratings er ON er.game_key = sub.gkey
        WHERE er.game_key IS NULL
          OR COALESCE(er.mc_version, 1) < $1
          OR er.mc_score IS NULL
          OR (er.oc_score IS NULL AND COALESCE(er.oc_checked_at, 0) <= $2)
        ORDER BY sub.gkey, sub.latest_at DESC
      ) t
      ORDER BY has_mc_v4 ASC, latest_at DESC
      LIMIT 250
    `, [MC_LOGIC_VERSION, ocRecheckBefore]);
    console.log(`[ExternalRatings] Queued ${rows.length} games for MC/OC check.`);
    let ocLookups = 0;
    for (const row of rows) {
      // A lookup needs up to 2 requests (search + details); stop OC lookups when the backfill share is used up.
      const wantOc = !row.has_oc && (OPENCRITIC_API_KEY
        ? (await openCriticBudgetLeft(OC_BACKFILL_LIMIT - OC_REFRESH_PER_RUN)) >= 2
        : ocLookups < 10);
      if (wantOc) ocLookups++;
      if (row.has_mc_v4 && !wantOc) continue;
      await ensureExternalRatings(row.app_id, row.game_title, false, { allowOc: !!wantOc, ocBudgetCap: OC_BACKFILL_LIMIT });
      await new Promise(res => setTimeout(res, 500));
    }
    const refreshed = await refreshOldestRatings(now);
    console.log(`[ExternalRatings] Auto-backfill done (OC lookups this run: ${ocLookups}, known scores updated: ${refreshed}).`);
  } catch (err) {
    console.error('[ExternalRatings] Backfill error:', err.message);
  } finally {
    backfillRatingsRunning = false;
  }
}

module.exports = { ensureExternalRatings, backfillExternalRatings };
