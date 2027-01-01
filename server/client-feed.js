// Для AToQgram, своего клиента Телеграма: личный ключ, список игр и новости сайта.
const crypto = require('crypto');
const { pool } = require('./db');

const DAY_MS = 24 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;
const KEPT_MS = 30 * DAY_MS;
const MAX_EVENTS = 40;
const KEY_RE = /^atoq_[\w-]{32}$/;

const hashKey = key => crypto.createHash('sha256').update(key).digest('hex');

// Ключ видно один раз, в базе лежит только его отпечаток. Новый ключ отменяет прежний.
async function makeClientKey(steamId) {
  const key = 'atoq_' + crypto.randomBytes(24).toString('base64url');
  await pool.query(`
    INSERT INTO client_keys (user_steam_id, key_hash, created_at) VALUES ($1, $2, $3)
    ON CONFLICT (user_steam_id) DO UPDATE SET key_hash = EXCLUDED.key_hash, created_at = EXCLUDED.created_at
  `, [steamId, hashKey(key), Date.now()]);
  return key;
}

const dropClientKey = steamId => pool.query('DELETE FROM client_keys WHERE user_steam_id = $1', [steamId]);

async function findKeyOwner(key) {
  if (!KEY_RE.test(key)) return null;
  const { rows } = await pool.query(`
    SELECT u.* FROM client_keys k JOIN users u ON u.steam_id = k.user_steam_id WHERE k.key_hash = $1
  `, [hashKey(key)]);
  return rows[0] || null;
}

const gameKey = r => r.app_id > 0 ? `steam_${r.app_id}` : `custom_${String(r.game_title || '').trim().toLowerCase()}`;

// Средний балл считается так же, как на вкладке «Игры»
async function fetchClientGames() {
  const { rows } = await pool.query(`
    SELECT r.app_id, r.game_title, r.total, r.created_at, u.name FROM reviews r
    JOIN users u ON u.steam_id = r.user_steam_id ORDER BY r.created_at DESC
  `);
  const games = new Map();
  rows.forEach(r => {
    const key = gameKey(r);
    if (!games.has(key)) games.set(key, { key, appId: Number(r.app_id) || 0, title: r.game_title, reviews: [] });
    games.get(key).reviews.push({ name: r.name, score: Number(r.total) });
  });
  return [...games.values()].map(g => ({
    ...g,
    score: Math.round(g.reviews.reduce((sum, r) => sum + r.score, 0) / g.reviews.length)
  }));
}

const quoted = title => `«${title}»`;

const NOTICE_TEXT = {
  vote: n => [n.payload === '👎' ? `${n.name}: не нравится твой обзор` : `${n.name}: нравится твой обзор`, quoted(n.game_title)],
  reaction: n => [`${n.name}: реакция ${n.payload} на твой обзор`, quoted(n.game_title)],
  comment: n => [`${n.name}: комментарий к обзору`, n.payload || quoted(n.game_title)],
  reply: n => [`${n.name}: ответ на твой комментарий`, n.payload || quoted(n.game_title)]
};

// Новости для одного человека, свежие сверху. tz: сколько минут его часы впереди всемирного времени.
async function fetchClientEvents(me, tz) {
  const now = Date.now();
  const since = now - KEPT_MS;
  const [notices, reviews, releases, birthdays, meetups] = await Promise.all([
    pool.query(`
      SELECT n.*, u.name, r.app_id FROM notifications n
      JOIN users u ON u.steam_id = n.actor_steam_id LEFT JOIN reviews r ON r.id = n.review_id
      WHERE n.recipient_steam_id = $1 AND n.created_at > $2 ORDER BY n.created_at DESC LIMIT $3
    `, [me, since, MAX_EVENTS]),
    pool.query(`
      SELECT r.id, r.app_id, r.game_title, r.total, r.created_at, u.name FROM reviews r
      JOIN users u ON u.steam_id = r.user_steam_id
      WHERE r.user_steam_id <> $1 AND r.created_at > $2 ORDER BY r.created_at DESC LIMIT $3
    `, [me, since, MAX_EVENTS]),
    pool.query(`
      SELECT g.* FROM calendar_games g JOIN calendar_waits w ON w.game_key = g.game_key
      WHERE w.user_steam_id = $1 AND g.released AND g.release_at BETWEEN $2 AND $3
    `, [me, since, now]),
    pool.query(`
      SELECT b.day, b.month, b.user_steam_id, u.name FROM calendar_birthdays b
      JOIN users u ON u.steam_id = b.user_steam_id AND COALESCE(u.is_banned, FALSE) = FALSE WHERE b.user_steam_id <> $1
    `, [me]),
    pool.query('SELECT id, title, starts_at FROM calendar_meetups WHERE starts_at BETWEEN $1 AND $2', [since, now + HOUR_MS])
  ]);

  const events = [];
  notices.rows.forEach(n => {
    if (!NOTICE_TEXT[n.type]) return;
    const [title, text] = NOTICE_TEXT[n.type](n);
    const kind = n.type === 'comment' || n.type === 'reply' ? 'comment' : 'reaction';
    events.push({ id: n.id, kind, title, text, at: Number(n.created_at), appId: Number(n.app_id) || undefined, path: '#feed' });
  });
  reviews.rows.forEach(r => events.push({
    id: r.id, kind: 'review', title: `${r.name}: новый обзор`, text: quoted(r.game_title), at: Number(r.created_at),
    appId: Number(r.app_id) || undefined, score: Number(r.total), path: `#game/${encodeURIComponent(gameKey(r))}`
  }));
  releases.rows.forEach(g => events.push({
    id: `out_${g.game_key}`, kind: 'release', title: 'Вышла игра, которую ты ждёшь', text: quoted(g.title), at: Number(g.release_at),
    appId: Number(g.app_id) || undefined, path: '#calendar'
  }));
  // Сутки человека, а не сервера
  const local = new Date(now + tz * 60 * 1000);
  const dayStart = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()) - tz * 60 * 1000;
  birthdays.rows.filter(b => Number(b.day) === local.getUTCDate() && Number(b.month) === local.getUTCMonth() + 1).forEach(b => events.push({
    id: `bday_${b.user_steam_id}_${local.getUTCFullYear()}`, kind: 'day', title: 'Сегодня день рождения', text: b.name, at: dayStart, path: '#calendar'
  }));
  meetups.rows.forEach(m => events.push({
    id: m.id, kind: 'day', title: 'Встреча через час', text: m.title, at: Number(m.starts_at) - HOUR_MS, path: '#calendar'
  }));
  return events.sort((a, b) => b.at - a.at).slice(0, MAX_EVENTS);
}

module.exports = { makeClientKey, dropClientKey, findKeyOwner, fetchClientGames, fetchClientEvents };
