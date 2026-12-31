// Проверка кода доступа и админка.
const express = require('express');
const { ADMIN_STEAM_IDS } = require('../config');
const { pool } = require('../db');
const { notifClients } = require('../notifications');
const {
  visitorKey,
  pinAttempts,
  PIN_WINDOW_MS,
  PIN_MAX_ATTEMPTS,
  getSiteAccessCode,
  setPinCookie,
  requireAuth,
  requireAdmin,
  setSiteAccessCode,
  forgetVisitor
} = require('../access');
const { hydrateReviews } = require('../reviews');

const router = express.Router();

router.post('/api/access-code/verify', async (req, res) => {
  const visitor = visitorKey(req);
  const now = Date.now();
  for (const [key, old] of pinAttempts) if (now > old.resetAt) pinAttempts.delete(key);
  const rec = pinAttempts.get(visitor) || { count: 0, resetAt: now + PIN_WINDOW_MS };
  if (rec.count >= PIN_MAX_ATTEMPTS) {
    return res.status(429).json({ error: 'Слишком много попыток. Подождите 5 минут.' });
  }

  const activeCode = await getSiteAccessCode();
  if (!activeCode) return res.json({ ok: true });

  const entered = String((req.body && req.body.code) || '').trim();
  if (entered !== activeCode) {
    rec.count += 1;
    pinAttempts.set(visitor, rec);
    return res.status(401).json({ error: 'Неверный код доступа' });
  }
  pinAttempts.delete(visitor);
  setPinCookie(req, res, activeCode);
  res.json({ ok: true });
});

router.get('/api/admin/overview', requireAuth, requireAdmin, async (req, res) => {
  try {
    const activeCode = await getSiteAccessCode();
    const { rows } = await pool.query(`
      SELECT u.steam_id, u.name, u.avatar, u.is_banned, u.is_trusted, u.banned_at, u.created_at,
        (SELECT COUNT(*)::int FROM reviews r WHERE r.user_steam_id = u.steam_id) AS review_count
      FROM users u
      ORDER BY COALESCE(u.is_banned, FALSE) DESC, u.created_at DESC
    `);
    const allUsers = rows.map(r => ({
      steam_id: r.steam_id,
      name: r.name,
      avatar: r.avatar,
      isBanned: Boolean(r.is_banned),
      isTrusted: Boolean(r.is_trusted),
      bannedAt: r.banned_at ? Number(r.banned_at) : null,
      reviewCount: Number(r.review_count) || 0,
      isAdmin: ADMIN_STEAM_IDS.has(String(r.steam_id))
    }));
    res.json({
      accessCode: activeCode || '',
      accessCodeEnabled: Boolean(activeCode),
      users: allUsers
    });
  } catch (err) {
    res.status(500).json({ error: 'Ошибка загрузки админ-панели' });
  }
});

router.post('/api/admin/access-code', requireAuth, requireAdmin, async (req, res) => {
  try {
    const raw = String((req.body && req.body.code) ?? '').trim();
    if (raw !== '' && !/^\d{4}$/.test(raw)) {
      return res.status(400).json({ error: 'Код должен состоять ровно из 4 цифр (или пустым для отключения)' });
    }
    await pool.query(`
      INSERT INTO site_settings (key, value, updated_at)
      VALUES ('access_code', $1, $2)
      ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = EXCLUDED.updated_at
    `, [raw, Date.now()]);
    setSiteAccessCode(raw);
    if (raw) setPinCookie(req, res, raw);
    res.json({ ok: true, accessCode: raw, accessCodeEnabled: Boolean(raw) });
  } catch (err) {
    res.status(500).json({ error: 'Не удалось сохранить код доступа' });
  }
});

router.post('/api/admin/users/:steamId/ban', requireAuth, requireAdmin, async (req, res) => {
  try {
    const targetId = String(req.params.steamId || '').trim();
    const banned = Boolean(req.body && req.body.banned);
    if (!targetId) return res.status(400).json({ error: 'Не указан пользователь' });
    if (ADMIN_STEAM_IDS.has(targetId)) {
      return res.status(400).json({ error: 'Нельзя заблокировать администратора' });
    }
    await pool.query(
      'UPDATE users SET is_banned = $1, banned_at = $2 WHERE steam_id = $3',
      [banned, banned ? Date.now() : null, targetId]
    );
    forgetVisitor(targetId);
    if (banned) {
      const clientSet = notifClients.get(targetId);
      if (clientSet) {
        const line = `data: ${JSON.stringify({ eventType: 'user_banned' })}\n\n`;
        for (const clientRes of clientSet) {
          try { clientRes.write(line); } catch {}
        }
      }
    }
    const { rows } = await pool.query('SELECT steam_id, name, avatar, profile_url, created_at FROM users WHERE COALESCE(is_banned, FALSE) = FALSE ORDER BY created_at DESC');
    res.json({ ok: true, banned, users: rows });
  } catch (err) {
    res.status(500).json({ error: 'Ошибка изменения статуса блокировки' });
  }
});

// Доверенный человек входит на сайт без кода доступа.
router.post('/api/admin/users/:steamId/trusted', requireAuth, requireAdmin, async (req, res) => {
  try {
    const targetId = String(req.params.steamId || '').trim();
    const trusted = Boolean(req.body && req.body.trusted);
    const { rowCount } = await pool.query('UPDATE users SET is_trusted = $1 WHERE steam_id = $2', [trusted, targetId]);
    forgetVisitor(targetId);
    if (!rowCount) return res.status(404).json({ error: 'Пользователь не найден' });
    res.json({ ok: true, trusted });
  } catch (err) {
    res.status(500).json({ error: 'Ошибка изменения доверия' });
  }
});

router.delete('/api/admin/reactions', requireAuth, requireAdmin, async (req, res) => {
  try {
    const { reviewId, userId, kind, emoji } = req.body || {};
    if (!reviewId || !kind) return res.status(400).json({ error: 'Не указаны параметры реакции' });
    if (kind === 'like' || kind === 'dislike') {
      const voteVal = kind === 'like' ? 1 : -1;
      if (userId) {
        await pool.query('DELETE FROM votes WHERE review_id = $1 AND user_steam_id = $2 AND vote = $3', [reviewId, userId, voteVal]);
      } else {
        await pool.query('DELETE FROM votes WHERE review_id = $1 AND vote = $2', [reviewId, voteVal]);
      }
    } else if (kind === 'emoji' && emoji) {
      if (userId) {
        await pool.query('DELETE FROM reactions WHERE review_id = $1 AND user_steam_id = $2 AND emoji = $3', [reviewId, userId, emoji]);
      } else {
        await pool.query('DELETE FROM reactions WHERE review_id = $1 AND emoji = $2', [reviewId, emoji]);
      }
    } else {
      return res.status(400).json({ error: 'Неверный тип реакции' });
    }
    res.json({ ok: true, reviews: await hydrateReviews() });
  } catch (err) {
    res.status(500).json({ error: 'Ошибка удаления реакции' });
  }
});

module.exports = router;
