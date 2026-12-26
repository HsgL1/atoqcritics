// Уведомления: запись в базу и мгновенная отправка на открытые страницы.
const { pool } = require('./db');

const notifClients = new Map();

function pushRealtimeNotification(recipientSteamId, notifObj) {
  const set = notifClients.get(recipientSteamId);
  if (!set || set.size === 0) return;
  const msg = `data: ${JSON.stringify(notifObj)}\n\n`;
  for (const res of set) {
    try { res.write(msg); } catch {}
  }
}

async function createNotification({ recipientSteamId, actorSteamId, type, reviewId, gameTitle, payload }) {
  if (!recipientSteamId || !actorSteamId || recipientSteamId === actorSteamId) return;
  const id = 'n_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7);
  const createdAt = Date.now();
  const cleanTitle = String(gameTitle || '').slice(0, 150);
  const cleanPayload = String(payload || '').slice(0, 180);
  try {
    await pool.query(`
      INSERT INTO notifications (id, recipient_steam_id, actor_steam_id, type, review_id, game_title, payload, is_read, created_at)
      VALUES ($1, $2, $3, $4, $5, $6, $7, FALSE, $8)
    `, [id, recipientSteamId, actorSteamId, type, reviewId || null, cleanTitle, cleanPayload, createdAt]);

    const actorRes = await pool.query('SELECT name, avatar FROM users WHERE steam_id = $1', [actorSteamId]);
    const actor = actorRes.rows[0] || {};
    pushRealtimeNotification(recipientSteamId, {
      id,
      type,
      reviewId: reviewId || null,
      gameTitle: cleanTitle,
      payload: cleanPayload,
      isRead: false,
      createdAt,
      actorId: actorSteamId,
      actorName: actor.name || 'Пользователь',
      actorAvatar: actor.avatar || ''
    });
  } catch (err) {
    console.warn('Notification insert error:', err.message);
  }
}

function broadcastSseEvent(payload) {
  const line = `data: ${JSON.stringify(payload)}\n\n`;
  for (const set of notifClients.values()) {
    for (const res of set) {
      try { res.write(line); } catch {}
    }
  }
}

module.exports = { notifClients, createNotification, broadcastSseEvent };
