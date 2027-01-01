// Адреса для AToQgram. Пускают по личному ключу, а не по входу через Steam: программа живёт на другом адресе.
const express = require('express');
const { isAdminUser } = require('../config');
const { requireAuth, requireAdmin, visitorKey } = require('../access');
const { makeClientKey, dropClientKey, findKeyOwner, fetchClientGames, fetchClientEvents } = require('../client-feed');

const router = express.Router();

const MAX_TZ_MINUTES = 14 * 60;
const WRONG_WINDOW_MS = 10 * 60 * 1000;
const WRONG_MAX = 20;
const wrongKeys = new Map();

// Ключ пока делает только админ: AToQgram есть у него одного
router.post('/api/client-key', requireAuth, requireAdmin, async (req, res) => {
  try {
    res.status(201).json({ key: await makeClientKey(req.user.steam_id) });
  } catch (err) {
    console.error('Ключ для AToQgram:', err.message);
    res.status(500).json({ error: 'Не удалось сделать ключ' });
  }
});

router.delete('/api/client-key', requireAuth, requireAdmin, async (req, res) => {
  try {
    await dropClientKey(req.user.steam_id);
    res.json({ ok: true });
  } catch (err) {
    console.error('Ключ для AToQgram:', err.message);
    res.status(500).json({ error: 'Не удалось отменить ключ' });
  }
});

// Ответ читает страница с другого адреса. Куки сюда не идут, поэтому это безопасно: без ключа здесь пусто.
router.use('/api/client', (req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', 'Authorization');
  res.setHeader('Access-Control-Max-Age', '86400');
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'OPTIONS') return res.status(204).end();
  next();
});

router.use('/api/client', async (req, res, next) => {
  const visitor = visitorKey(req);
  const wrong = wrongKeys.get(visitor);
  if (wrong && Date.now() - wrong.since > WRONG_WINDOW_MS) wrongKeys.delete(visitor);
  else if (wrong && wrong.count >= WRONG_MAX) return res.status(429).json({ error: 'Слишком много попыток, подожди 10 минут' });
  try {
    const owner = await findKeyOwner(String(req.headers.authorization || '').replace(/^Bearer /, ''));
    if (!owner || (owner.is_banned && !isAdminUser(owner))) {
      const seen = wrongKeys.get(visitor) || { count: 0, since: Date.now() };
      wrongKeys.set(visitor, { ...seen, count: seen.count + 1 });
      return res.status(401).json({ error: 'Ключ не подошёл' });
    }
    req.keyOwner = owner;
    next();
  } catch (err) {
    console.error('Вход AToQgram:', err.message);
    res.status(500).json({ error: 'Сайт не смог проверить ключ' });
  }
});

router.get('/api/client/games', async (req, res) => {
  try {
    res.json({ games: await fetchClientGames() });
  } catch (err) {
    console.error('Игры для AToQgram:', err.message);
    res.status(500).json({ error: 'Не удалось загрузить игры' });
  }
});

router.get('/api/client/events', async (req, res) => {
  const tz = Math.trunc(Number(req.query.tz)) || 0;
  try {
    res.json({ events: await fetchClientEvents(req.keyOwner.steam_id, Math.max(-MAX_TZ_MINUTES, Math.min(MAX_TZ_MINUTES, tz))) });
  } catch (err) {
    console.error('Новости для AToQgram:', err.message);
    res.status(500).json({ error: 'Не удалось загрузить новости' });
  }
});

module.exports = router;
