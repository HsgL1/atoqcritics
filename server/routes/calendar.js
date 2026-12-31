// Календарь: ожидаемые игры, дни рождения и встречи.
const express = require('express');
const { pool } = require('../db');
const { isAdminUser } = require('../config');
const { requireAuth } = require('../access');
const { fetchSteamGames, popularUpcoming, searchUpcoming } = require('../steam-upcoming');
const { fetchCalendar, calendarChanged, saveSteamGame, refreshCalendarGames } = require('../calendar');

const router = express.Router();

const MAX_WAITS = 200;
const MAX_MEETUPS = 50;
const YEAR_MS = 366 * 24 * 60 * 60 * 1000;
const DAYS_IN_MONTH = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

// Ошибка, которую можно показать человеку.
class Refusal extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

const handle = (work, fallback) => async (req, res) => {
  try {
    await work(req, res);
  } catch (err) {
    if (err instanceof Refusal) return res.status(err.status).json({ error: err.message });
    // Игру убрали в тот самый миг, когда её отмечали
    if (err.code === '23503') return res.status(404).json({ error: 'Этой игры в календаре уже нет' });
    console.error('Календарь:', err.message);
    res.status(500).json({ error: fallback });
  }
};

// Ответ на любую перемену: свежий календарь. Остальные открытые страницы узнают о ней сами.
async function answerChanged(res, status, extra) {
  calendarChanged();
  res.status(status).json({ ...extra, ...(await fetchCalendar()) });
}

const cleanText = (value, max) => String(typeof value === 'string' || typeof value === 'number' ? value : '').replace(/[\s\u0000]+/g, ' ').trim().slice(0, max);

const PERIODS = {
  day: /^20\d{2}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/,
  month: /^20\d{2}-(0[1-9]|1[0-2])$/,
  quarter: /^20\d{2}-Q[1-4]$/,
  year: /^20\d{2}$/
};

function readOwnRelease(value) {
  const kind = value && value.kind;
  if (kind === 'tba') return { kind, period: null };
  const period = String((value && value.period) || '');
  if (typeof kind !== 'string' || !Object.hasOwn(PERIODS, kind) || !PERIODS[kind].test(period)) throw new Refusal(400, 'Укажи дату выхода или выбери «Неизвестно»');
  if (kind === 'day' && new Date(period + 'T00:00:00Z').toISOString().slice(0, 10) !== period) throw new Refusal(400, 'Такого дня в календаре нет');
  return { kind, period };
}

// Срок уже прошёл даже там, где день кончается позже всех
function isPast({ kind, period }) {
  const today = new Date(Date.now() - 12 * 60 * 60 * 1000).toISOString();
  if (kind === 'day') return period < today.slice(0, 10);
  if (kind === 'month') return period < today.slice(0, 7);
  if (kind === 'quarter') return period < `${today.slice(0, 4)}-Q${Math.ceil(Number(today.slice(5, 7)) / 3)}`;
  return kind === 'year' && period < today.slice(0, 4);
}

function readMeetup(body) {
  const title = cleanText(body && body.title, 80);
  const startsAt = Number(body && body.startsAt);
  if (!title) throw new Refusal(400, 'Напиши, что за встреча');
  if (!Number.isSafeInteger(startsAt)) throw new Refusal(400, 'Укажи день и время встречи');
  if (startsAt < Date.now()) throw new Refusal(400, 'Это время уже прошло');
  if (startsAt > Date.now() + 3 * YEAR_MS) throw new Refusal(400, 'Слишком далёкая дата');
  return { title, startsAt, note: cleanText(body.note, 200) };
}

router.get('/api/calendar', requireAuth, handle(async (req, res) => {
  res.json(await fetchCalendar());
  // Бесплатный сервер спит без посетителей, поэтому даты сверяются и при заходе в календарь.
  refreshCalendarGames();
}, 'Не удалось загрузить календарь'));

router.get('/api/calendar/upcoming', requireAuth, async (req, res) => {
  const term = cleanText(req.query.q, 80);
  const page = Math.max(1, Math.min(25, parseInt(cleanText(req.query.page, 5), 10) || 1));
  try {
    res.json(term.length >= 2 ? await searchUpcoming(term) : await popularUpcoming(page));
  } catch (err) {
    console.warn('Календарь: список будущих игр не загрузился:', err.message);
    res.status(502).json({ error: 'Steam не отвечает. Попробуй ещё раз через минуту.' });
  }
});

async function addSteamGame(appId) {
  let game;
  try {
    [game] = await fetchSteamGames([appId]);
  } catch {
    throw new Refusal(502, 'Steam не отвечает. Попробуй ещё раз через минуту.');
  }
  if (!game) throw new Refusal(404, 'Такой игры в Steam нет');
  if (game.released) throw new Refusal(400, 'Эта игра уже вышла');
  return saveSteamGame(game);
}

async function addOwnGame(body) {
  const title = cleanText(body.title, 120);
  if (!title) throw new Refusal(400, 'Впиши название игры');
  const release = readOwnRelease(body.release);
  if (isPast(release)) throw new Refusal(400, 'Эта дата уже прошла, проверь её');
  const key = 'own_' + title.toLowerCase();
  // Такая же игра уже ждёт в календаре: дату, которую поставили раньше, не трогаем
  await pool.query(`
    INSERT INTO calendar_games (game_key, app_id, title, img, release_kind, release_period, checked_at, created_at)
    VALUES ($1, 0, $2, '', $3, $4, $5, $5)
    ON CONFLICT (game_key) DO NOTHING
  `, [key, title, release.kind, release.period, Date.now()]);
  return key;
}

router.post('/api/calendar/waits', requireAuth, handle(async (req, res) => {
  const body = req.body || {};
  const me = req.user.steam_id;
  const { rows: mine } = await pool.query('SELECT COUNT(*) AS n FROM calendar_waits WHERE user_steam_id = $1', [me]);
  if (Number(mine[0].n) >= MAX_WAITS) throw new Refusal(400, `В списке уже ${MAX_WAITS} игр. Убери что-нибудь, и место появится.`);

  let key;
  const appId = Number(body.appId);
  if (body.key) {
    key = cleanText(body.key, 200);
    const { rows } = await pool.query('SELECT 1 FROM calendar_games WHERE game_key = $1', [key]);
    if (!rows[0]) throw new Refusal(404, 'Этой игры в календаре уже нет');
  } else if (appId) {
    if (!Number.isInteger(appId) || appId < 1 || appId > 2147483647) throw new Refusal(400, 'Укажи игру');
    key = await addSteamGame(appId);
  } else {
    key = await addOwnGame(body);
  }
  await pool.query('INSERT INTO calendar_waits (game_key, user_steam_id, created_at) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING', [key, me, Date.now()]);
  await answerChanged(res, 201, { key });
}, 'Не удалось добавить игру'));

router.delete('/api/calendar/waits/:key', requireAuth, handle(async (req, res) => {
  const key = cleanText(req.params.key, 200);
  // Игра держится, пока её отметку снимают: иначе пропала бы отметка того, кто нажал «Жду» в эту же секунду
  const db = await pool.connect();
  try {
    await db.query('BEGIN');
    await db.query('SELECT 1 FROM calendar_games WHERE game_key = $1 FOR UPDATE', [key]);
    await db.query('DELETE FROM calendar_waits WHERE game_key = $1 AND user_steam_id = $2', [key, req.user.steam_id]);
    await db.query('DELETE FROM calendar_games g WHERE g.game_key = $1 AND NOT EXISTS (SELECT 1 FROM calendar_waits w WHERE w.game_key = g.game_key)', [key]);
    await db.query('COMMIT');
  } catch (err) {
    await db.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    db.release();
  }
  await answerChanged(res, 200, { ok: true });
}, 'Не удалось убрать игру'));

router.put('/api/calendar/games/:key', requireAuth, handle(async (req, res) => {
  const key = cleanText(req.params.key, 200);
  const { rows } = await pool.query(`
    SELECT g.app_id, EXISTS (SELECT 1 FROM calendar_waits w WHERE w.game_key = g.game_key AND w.user_steam_id = $2) AS mine
    FROM calendar_games g WHERE g.game_key = $1
  `, [key, req.user.steam_id]);
  if (!rows[0]) throw new Refusal(404, 'Этой игры в календаре уже нет');
  if (Number(rows[0].app_id) > 0) throw new Refusal(400, 'Дату этой игры ведёт Steam');
  if (!rows[0].mine && !isAdminUser(req.user)) throw new Refusal(403, 'Дату меняют те, кто ждёт игру');
  const release = readOwnRelease(req.body && req.body.release);
  await pool.query('UPDATE calendar_games SET release_kind = $1, release_period = $2 WHERE game_key = $3', [release.kind, release.period, key]);
  await answerChanged(res, 200, { ok: true });
}, 'Не удалось сохранить дату'));

router.put('/api/calendar/birthday', requireAuth, handle(async (req, res) => {
  const day = Number(req.body && req.body.day);
  const month = Number(req.body && req.body.month);
  if (!Number.isInteger(month) || !Number.isInteger(day) || month < 1 || month > 12 || day < 1 || day > DAYS_IN_MONTH[month - 1]) throw new Refusal(400, 'Такого дня в календаре нет');
  await pool.query(`
    INSERT INTO calendar_birthdays (user_steam_id, day, month, updated_at) VALUES ($1, $2, $3, $4)
    ON CONFLICT (user_steam_id) DO UPDATE SET day = EXCLUDED.day, month = EXCLUDED.month, updated_at = EXCLUDED.updated_at
  `, [req.user.steam_id, day, month, Date.now()]);
  await answerChanged(res, 200, { ok: true });
}, 'Не удалось сохранить день рождения'));

router.delete('/api/calendar/birthday', requireAuth, handle(async (req, res) => {
  await pool.query('DELETE FROM calendar_birthdays WHERE user_steam_id = $1', [req.user.steam_id]);
  await answerChanged(res, 200, { ok: true });
}, 'Не удалось убрать день рождения'));

router.post('/api/calendar/meetups', requireAuth, handle(async (req, res) => {
  const m = readMeetup(req.body);
  const { rows } = await pool.query('SELECT COUNT(*) AS n FROM calendar_meetups WHERE author_steam_id = $1 AND starts_at > $2', [req.user.steam_id, Date.now()]);
  if (Number(rows[0].n) >= MAX_MEETUPS) throw new Refusal(400, 'Слишком много встреч впереди. Убери лишние.');
  const id = 'meet_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7);
  await pool.query(`
    INSERT INTO calendar_meetups (id, author_steam_id, title, note, starts_at, created_at) VALUES ($1, $2, $3, $4, $5, $6)
  `, [id, req.user.steam_id, m.title, m.note, m.startsAt, Date.now()]);
  await answerChanged(res, 201, { id });
}, 'Не удалось сохранить встречу'));

async function findMeetup(id) {
  const { rows } = await pool.query('SELECT author_steam_id FROM calendar_meetups WHERE id = $1', [cleanText(id, 60)]);
  if (!rows[0]) throw new Refusal(404, 'Этой встречи уже нет');
  return rows[0].author_steam_id;
}

router.put('/api/calendar/meetups/:id', requireAuth, handle(async (req, res) => {
  if (await findMeetup(req.params.id) !== req.user.steam_id) throw new Refusal(403, 'Встречу меняет тот, кто её создал');
  const m = readMeetup(req.body);
  await pool.query('UPDATE calendar_meetups SET title = $1, note = $2, starts_at = $3 WHERE id = $4', [m.title, m.note, m.startsAt, req.params.id]);
  await answerChanged(res, 200, { ok: true });
}, 'Не удалось сохранить встречу'));

router.delete('/api/calendar/meetups/:id', requireAuth, handle(async (req, res) => {
  if (await findMeetup(req.params.id) !== req.user.steam_id && !isAdminUser(req.user)) throw new Refusal(403, 'Встречу убирает тот, кто её создал');
  await pool.query('DELETE FROM calendar_meetups WHERE id = $1', [req.params.id]);
  await answerChanged(res, 200, { ok: true });
}, 'Не удалось убрать встречу'));

module.exports = router;
