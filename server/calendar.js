// Календарь компании: кто какие игры ждёт, дни рождения и встречи. Даты игр Steam сверяются со Steam.
const { pool } = require('./db');
const { fetchSteamGames } = require('./steam-upcoming');
const { broadcastSseEvent } = require('./notifications');

const HOUR_MS = 60 * 60 * 1000;
const CHECK_EVERY_MS = 6 * HOUR_MS;
const CHECK_DUE_EVERY_MS = 20 * 60 * 1000; // день выхода настал, а Steam ещё не выпустил
const MEETUP_KEPT_MS = 12 * HOUR_MS;
const BATCH = 50;
const RETRY_AFTER_MS = 5 * 60 * 1000; // пауза, если Steam не ответил

const releaseOf = r => ({ kind: r.release_kind, at: r.release_at === null ? null : Number(r.release_at), period: r.release_period });

async function fetchCalendar() {
  const [games, waits, birthdays, meetups] = await Promise.all([
    pool.query('SELECT * FROM calendar_games ORDER BY created_at ASC'),
    pool.query(`
      SELECT w.game_key, w.user_steam_id FROM calendar_waits w
      JOIN users u ON u.steam_id = w.user_steam_id AND COALESCE(u.is_banned, FALSE) = FALSE
      ORDER BY w.created_at ASC
    `),
    pool.query(`
      SELECT b.* FROM calendar_birthdays b
      JOIN users u ON u.steam_id = b.user_steam_id AND COALESCE(u.is_banned, FALSE) = FALSE
    `),
    pool.query(`
      SELECT m.* FROM calendar_meetups m
      JOIN users u ON u.steam_id = m.author_steam_id AND COALESCE(u.is_banned, FALSE) = FALSE
      WHERE m.starts_at > $1 ORDER BY m.starts_at ASC
    `, [Date.now() - MEETUP_KEPT_MS])
  ]);
  const waiters = new Map();
  waits.rows.forEach(w => waiters.set(w.game_key, [...(waiters.get(w.game_key) || []), w.user_steam_id]));
  return {
    games: games.rows.filter(g => waiters.has(g.game_key)).map(g => ({
      key: g.game_key,
      appId: Number(g.app_id) || 0,
      title: g.title,
      img: g.img || '',
      isDlc: Boolean(g.is_dlc),
      release: releaseOf(g),
      released: Boolean(g.released),
      waiters: waiters.get(g.game_key)
    })),
    birthdays: birthdays.rows.map(b => ({ userId: b.user_steam_id, day: Number(b.day), month: Number(b.month) })),
    meetups: meetups.rows.map(m => ({
      id: m.id,
      authorId: m.author_steam_id,
      title: m.title,
      note: m.note || '',
      startsAt: Number(m.starts_at),
      createdAt: Number(m.created_at)
    }))
  };
}

const calendarChanged = () => broadcastSseEvent({ eventType: 'calendar_updated' });

async function saveSteamGame(g) {
  const key = 'steam_' + g.appId;
  const now = Date.now();
  await pool.query(`
    INSERT INTO calendar_games (game_key, app_id, title, img, is_dlc, release_kind, release_at, release_period, released, checked_at, created_at)
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $10)
    ON CONFLICT (game_key) DO UPDATE SET title = EXCLUDED.title, img = COALESCE(NULLIF(EXCLUDED.img, ''), calendar_games.img), is_dlc = EXCLUDED.is_dlc,
      release_kind = EXCLUDED.release_kind, release_at = EXCLUDED.release_at, release_period = EXCLUDED.release_period,
      released = EXCLUDED.released, checked_at = EXCLUDED.checked_at
  `, [key, g.appId, g.title, g.img, g.isDlc, g.release.kind, g.release.at, g.release.period, g.released, now]);
  return key;
}

let refreshing = null;
let pausedUntil = 0;

// Сверяет со Steam игры, которые давно не проверялись. Если Steam молчит, остаются прежние даты.
function refreshCalendarGames() {
  if (!refreshing && Date.now() >= pausedUntil) {
    refreshing = refreshNow().catch(err => {
      pausedUntil = Date.now() + RETRY_AFTER_MS;
      console.warn('Календарь: даты не обновились:', err.message);
    }).finally(() => { refreshing = null; });
  }
  return refreshing;
}

async function refreshNow() {
  const now = Date.now();
  const { rows } = await pool.query(`
    SELECT * FROM calendar_games
    WHERE app_id > 0 AND released = FALSE
      AND (checked_at < $1 OR (release_at IS NOT NULL AND release_at < $2 AND checked_at < $3))
    ORDER BY checked_at ASC
  `, [now - CHECK_EVERY_MS, now, now - CHECK_DUE_EVERY_MS]);
  let changed = false;
  for (let i = 0; i < rows.length; i += BATCH) {
    const part = rows.slice(i, i + BATCH);
    const fresh = new Map((await fetchSteamGames(part.map(r => Number(r.app_id)))).map(g => [g.appId, g]));
    for (const r of part) {
      const g = fresh.get(Number(r.app_id));
      if (!g) {
        // Steam убрал страницу: игра остаётся с последней известной датой
        await pool.query('UPDATE calendar_games SET checked_at = $1 WHERE game_key = $2', [now, r.game_key]);
        continue;
      }
      // Steam пишет «вышла», но не говорит когда: остаётся день, который был известен
      if (g.released && g.release.kind === 'tba') g.release = releaseOf(r);
      if (JSON.stringify([r.title, r.released, releaseOf(r)]) !== JSON.stringify([g.title, g.released, g.release])) changed = true;
      await pool.query(`
        UPDATE calendar_games SET title = $2, img = COALESCE(NULLIF($3, ''), img), is_dlc = $4,
          release_kind = $5, release_at = $6, release_period = $7, released = $8, checked_at = $9
        WHERE game_key = $1
      `, [r.game_key, g.title, g.img, g.isDlc, g.release.kind, g.release.at, g.release.period, g.released, now]);
    }
  }
  if (changed) calendarChanged();
}

module.exports = { fetchCalendar, calendarChanged, saveSteamGame, refreshCalendarGames };
