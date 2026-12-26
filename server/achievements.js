// Достижения и часы в играх: обновление из Steam.
const { STEAM_API_KEY } = require('./config');
const { fetchWithRetry } = require('./http');
const { pool } = require('./db');
const { fetchSteamAchievements } = require('./steam-api');
const { broadcastSseEvent } = require('./notifications');

async function backfillAchievements() {
  if (!STEAM_API_KEY) return;
  const { rows } = await pool.query('SELECT id, user_steam_id, app_id FROM reviews WHERE ach_total IS NULL LIMIT 50');
  for (const r of rows) {
    const ach = await fetchSteamAchievements(r.user_steam_id, r.app_id);
    if (ach) {
      await pool.query('UPDATE reviews SET ach_unlocked = $1, ach_total = $2 WHERE id = $3', [ach.unlocked, ach.total, r.id]);
    }
  }
}

const userAchLastCheck = new Map();
const userAchInFlight = new Set();

async function syncUserPlaytimeHours(steamId) {
  if (!STEAM_API_KEY || !steamId) return;
  try {
    const { rows: revRows } = await pool.query(
      'SELECT id, app_id, hours_played, current_hours FROM reviews WHERE user_steam_id = $1 AND app_id > 0',
      [steamId]
    );
    if (!revRows.length) return;
    const url = `https://api.steampowered.com/IPlayerService/GetOwnedGames/v1/?key=${encodeURIComponent(STEAM_API_KEY)}&steamid=${encodeURIComponent(steamId)}&include_played_free_games=true&format=json`;
    const r = await fetchWithRetry(url, 2);
    if (!r.ok) return;
    const data = await r.response.json();
    const games = (data && data.response && data.response.games) || [];
    if (!games.length) return;

    const hoursByApp = new Map();
    for (const g of games) {
      const hrs = Math.round(((Number(g.playtime_forever) || 0) / 60) * 10) / 10;
      if (hrs > 0) hoursByApp.set(Number(g.appid), hrs);
    }

    for (const rev of revRows) {
      const liveHrs = hoursByApp.get(Number(rev.app_id));
      if (!liveHrs) continue;
      const prevCur = rev.current_hours !== null && rev.current_hours !== undefined ? Number(rev.current_hours) : null;
      const baseHrs = rev.hours_played !== null && rev.hours_played !== undefined ? Number(rev.hours_played) : null;
      const effectiveHrs = baseHrs !== null ? Math.max(liveHrs, baseHrs) : liveHrs;
      if (prevCur === null || Math.abs(effectiveHrs - prevCur) >= 0.1) {
        await pool.query('UPDATE reviews SET current_hours = $1 WHERE id = $2', [effectiveHrs, rev.id]);
        broadcastSseEvent({
          eventType: 'hours_updated',
          reviewId: rev.id,
          userId: steamId,
          currentHours: effectiveHrs
        });
      }
    }
  } catch (err) {
    console.warn('[LiveHours] sync error:', err.message);
  }
}

async function refreshUserAchievementsInBg(steamId, force = false) {
  if (!STEAM_API_KEY || !steamId) return;
  const now = Date.now();
  const COOLDOWN_MS = 15 * 60 * 1000;
  if (!force && (now - (userAchLastCheck.get(steamId) || 0)) < COOLDOWN_MS) return;
  if (userAchInFlight.has(steamId)) return;
  userAchInFlight.add(steamId);
  userAchLastCheck.set(steamId, now);
  try {
    await syncUserPlaytimeHours(steamId);
    const staleCutoff = now - COOLDOWN_MS;
    const platCutoff = now - (7 * 24 * 60 * 60 * 1000);
    const { rows } = await pool.query(`
      SELECT id, app_id, game_title, ach_unlocked, ach_total
      FROM reviews
      WHERE user_steam_id = $1
        AND app_id > 0
        AND (
          ( (ach_total IS NULL OR ach_total = 0 OR ach_unlocked < ach_total) AND COALESCE(ach_updated_at, 0) < $2 )
          OR ( ach_total > 0 AND ach_unlocked >= ach_total AND COALESCE(ach_updated_at, 0) < $3 )
        )
      ORDER BY created_at DESC
      LIMIT 30
    `, [steamId, staleCutoff, platCutoff]);

    for (const r of rows) {
      const ach = await fetchSteamAchievements(steamId, Number(r.app_id));
      const ts = Date.now();
      if (ach) {
        const changed = Number(r.ach_unlocked) !== ach.unlocked || Number(r.ach_total) !== ach.total;
        await pool.query(
          'UPDATE reviews SET ach_unlocked = $1, ach_total = $2, ach_updated_at = $3 WHERE id = $4',
          [ach.unlocked, ach.total, ts, r.id]
        );
        if (changed) {
          broadcastSseEvent({
            eventType: 'achievements_updated',
            reviewId: r.id,
            userId: steamId,
            gameTitle: r.game_title,
            achUnlocked: ach.unlocked,
            achTotal: ach.total
          });
        }
      } else {
        await pool.query('UPDATE reviews SET ach_updated_at = $1 WHERE id = $2', [ts, r.id]);
      }
      await new Promise(res => setTimeout(res, 350));
    }
  } catch (err) {
    console.warn('[LiveAch] refresh error:', err.message);
  } finally {
    userAchInFlight.delete(steamId);
  }
}

async function refreshAllIncompleteAchievements() {
  if (!STEAM_API_KEY) return;
  try {
    const { rows } = await pool.query(`
      SELECT DISTINCT user_steam_id FROM reviews
      WHERE app_id > 0
      LIMIT 40
    `);
    for (const row of rows) {
      await refreshUserAchievementsInBg(row.user_steam_id, false);
    }
  } catch {}
}

module.exports = { backfillAchievements, refreshUserAchievementsInBg, refreshAllIncompleteAchievements };
