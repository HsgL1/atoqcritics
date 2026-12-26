// Уведомления: список, прочтение и живой поток.
const express = require('express');
const { pool } = require('../db');
const { notifClients } = require('../notifications');
const { requireAuth } = require('../access');

const router = express.Router();

router.get('/api/notifications/stream', requireAuth, (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  if (typeof res.flushHeaders === 'function') res.flushHeaders();
  res.write(': connected\n\n');

  const sid = req.user.steam_id;
  let set = notifClients.get(sid);
  if (!set) {
    set = new Set();
    notifClients.set(sid, set);
  }
  set.add(res);

  const keepAlive = setInterval(() => {
    try { res.write(': ping\n\n'); } catch {}
  }, 25000);

  req.on('close', () => {
    clearInterval(keepAlive);
    set.delete(res);
    if (set.size === 0) notifClients.delete(sid);
  });
});

router.get('/api/notifications', requireAuth, async (req, res) => {
  try {
    const { rows } = await pool.query(`
      SELECT n.*, u.name AS actor_name, u.avatar AS actor_avatar
      FROM notifications n
      JOIN users u ON u.steam_id = n.actor_steam_id
      WHERE n.recipient_steam_id = $1
      ORDER BY n.created_at DESC
      LIMIT 40
    `, [req.user.steam_id]);
    const notifications = rows.map(n => ({
      id: n.id,
      type: n.type,
      reviewId: n.review_id,
      gameTitle: n.game_title,
      payload: n.payload,
      isRead: Boolean(n.is_read),
      createdAt: Number(n.created_at),
      actorId: n.actor_steam_id,
      actorName: n.actor_name,
      actorAvatar: n.actor_avatar
    }));
    const unreadCount = notifications.filter(n => !n.isRead).length;
    res.json({ notifications, unreadCount });
  } catch (err) {
    res.status(500).json({ error: 'Ошибка загрузки уведомлений' });
  }
});

router.post('/api/notifications/read', requireAuth, async (req, res) => {
  try {
    const id = req.body && req.body.id ? String(req.body.id) : null;
    if (id) {
      await pool.query('UPDATE notifications SET is_read = TRUE WHERE id = $1 AND recipient_steam_id = $2', [id, req.user.steam_id]);
    } else {
      await pool.query('UPDATE notifications SET is_read = TRUE WHERE recipient_steam_id = $1 AND is_read = FALSE', [req.user.steam_id]);
    }
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: 'Ошибка обновления уведомлений' });
  }
});

router.delete('/api/notifications', requireAuth, async (req, res) => {
  try {
    await pool.query('DELETE FROM notifications WHERE recipient_steam_id = $1', [req.user.steam_id]);
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: 'Ошибка очистки уведомлений' });
  }
});

module.exports = router;
