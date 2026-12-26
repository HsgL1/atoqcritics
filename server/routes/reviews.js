// Обзоры, голоса, реакции и комментарии.
const express = require('express');
const { isAdminUser } = require('../config');
const { pool } = require('../db');
const { fetchSteamAchievements } = require('../steam-api');
const { ensureExternalRatings } = require('../critic-ratings');
const { ensureGameTags } = require('../game-tags');
const { refreshUserAchievementsInBg } = require('../achievements');
const { createNotification } = require('../notifications');
const { requireAuth } = require('../access');
const { hydrateReviews, changedReviews } = require('../reviews');

const router = express.Router();

router.get('/api/reviews', requireAuth, async (req, res) => {
  try {
    res.json({ reviews: await hydrateReviews() });
    if (req.user && req.user.steam_id) {
      refreshUserAchievementsInBg(req.user.steam_id).catch(() => {});
    }
  } catch (err) {
    res.status(500).json({ error: 'Ошибка загрузки ленты' });
  }
});

router.post('/api/reviews', requireAuth, async (req, res) => {
  try {
    const { appId, gameTitle, gameImg, scores, noNarrative, hoursPlayed, text } = req.body || {};
    if ((appId === undefined || appId === null || appId === '') || !gameTitle || !scores) {
      return res.status(400).json({ error: 'Заполните все обязательные поля обзора' });
    }
    const numAppId = Number(appId) || 0;
    const dupRes = numAppId > 0
      ? await pool.query('SELECT id FROM reviews WHERE user_steam_id = $1 AND app_id = $2 LIMIT 1', [req.user.steam_id, numAppId])
      : await pool.query('SELECT id FROM reviews WHERE user_steam_id = $1 AND app_id = 0 AND LOWER(TRIM(game_title)) = LOWER(TRIM($2)) LIMIT 1', [req.user.steam_id, String(gameTitle)]);
    if (dupRes.rows[0]) {
      return res.status(409).json({ error: 'Вы уже оценили эту игру. Отредактируйте существующий обзор.' });
    }

    const skipNar = Boolean(noNarrative);
    const maxScore = skipNar ? 25 : 20;
    const clamp = v => Math.min(maxScore, Math.max(0, Math.round(Number(v) || 0)));
    const g = clamp(scores.gameplay);
    const v = clamp(scores.visuals);
    const n = skipNar ? 0 : clamp(scores.narrative);
    const a = clamp(scores.audio);
    const e = clamp(scores.emotions);
    const total = g + v + n + a + e;
    const id = 'rev_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7);

    await pool.query(`
      INSERT INTO reviews (id, user_steam_id, app_id, game_title, game_img, gameplay, visuals, narrative, audio, emotions, total, no_narrative, hours_played, ach_unlocked, ach_total, text, created_at)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, NULL, NULL, $14, $15)
    `, [
      id,
      req.user.steam_id,
      numAppId,
      String(gameTitle).slice(0, 150),
      gameImg || (numAppId > 0 ? `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${numAppId}/header.jpg` : ''),
      g, v, n, a, e, total,
      skipNar,
      hoursPlayed !== null && hoursPlayed !== '' && !Number.isNaN(Number(hoursPlayed)) ? Number(hoursPlayed) : null,
      String(text || '').trim().slice(0, 2000),
      Date.now()
    ]);

    // If the game was in user's 'want' or 'playing' list, remove it automatically once reviewed
    if (numAppId > 0) {
      await pool.query('DELETE FROM user_game_lists WHERE user_steam_id = $1 AND app_id = $2', [req.user.steam_id, numAppId]).catch(() => {});
    } else {
      await pool.query('DELETE FROM user_game_lists WHERE user_steam_id = $1 AND app_id = 0 AND LOWER(TRIM(game_title)) = LOWER(TRIM($2))', [req.user.steam_id, String(gameTitle)]).catch(() => {});
    }

    // Fetch Steam achievements, Steam tags, and Metacritic/OpenCritic IN PARALLEL (with 4.5s cap) BEFORE returning
    // so achievements & critic badges appear immediately without reloading the page!
    const uid = req.user.steam_id;
    const enrichTasks = [
      ensureExternalRatings(numAppId, String(gameTitle), false, { allowOc: true }).catch(() => {})
    ];
    if (numAppId > 0) {
      enrichTasks.push(
        fetchSteamAchievements(uid, numAppId).then(ach => {
          if (ach) return pool.query('UPDATE reviews SET ach_unlocked = $1, ach_total = $2, ach_updated_at = $3 WHERE id = $4', [ach.unlocked, ach.total, Date.now(), id]);
        }).catch(() => {}),
        ensureGameTags(numAppId).catch(() => {})
      );
    }
    await Promise.race([
      Promise.all(enrichTasks),
      new Promise(r => setTimeout(r, 4500))
    ]);

    res.status(201).json({ id, reviews: await hydrateReviews() });
  } catch (err) {
    res.status(500).json({ error: 'Ошибка сохранения обзора' });
  }
});

router.put('/api/reviews/:id', requireAuth, async (req, res) => {
  try {
    const { rows } = await pool.query('SELECT user_steam_id, app_id FROM reviews WHERE id = $1', [req.params.id]);
    if (!rows[0]) return res.status(404).json({ error: 'Обзор не найден' });
    if (rows[0].user_steam_id !== req.user.steam_id) return res.status(403).json({ error: 'Нет прав' });

    const { scores, noNarrative, hoursPlayed, text } = req.body || {};
    if (!scores) {
      return res.status(400).json({ error: 'Заполните текст и оценки' });
    }
    const skipNar = Boolean(noNarrative);
    const maxScore = skipNar ? 25 : 20;
    const clamp = v => Math.min(maxScore, Math.max(0, Math.round(Number(v) || 0)));
    const g = clamp(scores.gameplay);
    const v = clamp(scores.visuals);
    const n = skipNar ? 0 : clamp(scores.narrative);
    const a = clamp(scores.audio);
    const e = clamp(scores.emotions);
    const total = g + v + n + a + e;
    const hrs = hoursPlayed !== null && hoursPlayed !== '' && !Number.isNaN(Number(hoursPlayed)) ? Number(hoursPlayed) : null;

    const ach = rows[0].app_id > 0 ? await fetchSteamAchievements(req.user.steam_id, rows[0].app_id) : null;

    await pool.query(`
      UPDATE reviews
      SET gameplay = $1, visuals = $2, narrative = $3, audio = $4, emotions = $5, total = $6, no_narrative = $7, hours_played = $8, text = $9,
          ach_unlocked = COALESCE($10, ach_unlocked), ach_total = COALESCE($11, ach_total)
      WHERE id = $12
    `, [g, v, n, a, e, total, skipNar, hrs, String(text || '').trim().slice(0, 2000), ach ? ach.unlocked : null, ach ? ach.total : null, req.params.id]);

    res.json({ ok: true, reviews: await hydrateReviews() });
  } catch (err) {
    res.status(500).json({ error: 'Ошибка обновления обзора' });
  }
});

router.delete('/api/reviews/:id', requireAuth, async (req, res) => {
  try {
    const { rows } = await pool.query('SELECT user_steam_id FROM reviews WHERE id = $1', [req.params.id]);
    if (!rows[0]) return res.status(404).json({ error: 'Обзор не найден' });
    if (rows[0].user_steam_id !== req.user.steam_id) return res.status(403).json({ error: 'Нет прав' });
    await pool.query('DELETE FROM reviews WHERE id = $1', [req.params.id]);
    res.json({ ok: true, reviews: await hydrateReviews() });
  } catch (err) {
    res.status(500).json({ error: 'Ошибка удаления обзора' });
  }
});

router.post('/api/reviews/:id/vote', requireAuth, async (req, res) => {
  try {
    const voteVal = Number(req.body && req.body.vote);
    if (voteVal !== 1 && voteVal !== -1) return res.status(400).json({ error: 'Invalid vote' });
    const revOwner = await pool.query('SELECT user_steam_id, game_title FROM reviews WHERE id = $1', [req.params.id]);
    if (!revOwner.rows[0]) return res.status(404).json({ error: 'Обзор не найден' });
    if (revOwner.rows[0].user_steam_id === req.user.steam_id) {
      return res.status(403).json({ error: 'Нельзя оценивать собственный обзор' });
    }
    const { rows } = await pool.query('SELECT vote FROM votes WHERE review_id = $1 AND user_steam_id = $2', [req.params.id, req.user.steam_id]);
    if (rows[0] && rows[0].vote === voteVal) {
      await pool.query('DELETE FROM votes WHERE review_id = $1 AND user_steam_id = $2', [req.params.id, req.user.steam_id]);
    } else {
      await pool.query(`
        INSERT INTO votes (review_id, user_steam_id, vote)
        VALUES ($1, $2, $3)
        ON CONFLICT (review_id, user_steam_id) DO UPDATE SET vote = EXCLUDED.vote
      `, [req.params.id, req.user.steam_id, voteVal]);
      await createNotification({
        recipientSteamId: revOwner.rows[0].user_steam_id,
        actorSteamId: req.user.steam_id,
        type: 'vote',
        reviewId: req.params.id,
        gameTitle: revOwner.rows[0].game_title,
        payload: voteVal === 1 ? '👍' : '👎'
      });
    }
    res.json(await changedReviews(req, req.params.id));
  } catch (err) {
    res.status(500).json({ error: 'Ошибка голосования' });
  }
});

const ALLOWED_EMOJIS = ['🔥', '❤️', '😂', '🤯', '💯', '👑', '🐐', '🗿', '💀', '🤡', '🤮', '💩', '😢', '⚡', '🎯', '🫡'];

router.post('/api/reviews/:id/react', requireAuth, async (req, res) => {
  try {
    const emoji = String((req.body && req.body.emoji) || '').trim();
    if (!ALLOWED_EMOJIS.includes(emoji)) {
      return res.status(400).json({ error: 'Неподдерживаемый эмодзи' });
    }
    const revOwner = await pool.query('SELECT user_steam_id, game_title FROM reviews WHERE id = $1', [req.params.id]);
    if (!revOwner.rows[0]) return res.status(404).json({ error: 'Обзор не найден' });
    if (revOwner.rows[0].user_steam_id === req.user.steam_id) {
      return res.status(403).json({ error: 'Нельзя ставить реакции на собственный обзор' });
    }
    const { rows } = await pool.query(
      'SELECT 1 FROM reactions WHERE review_id = $1 AND user_steam_id = $2 AND emoji = $3',
      [req.params.id, req.user.steam_id, emoji]
    );
    if (rows[0]) {
      await pool.query(
        'DELETE FROM reactions WHERE review_id = $1 AND user_steam_id = $2 AND emoji = $3',
        [req.params.id, req.user.steam_id, emoji]
      );
    } else {
      await pool.query(
        'INSERT INTO reactions (review_id, user_steam_id, emoji) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING',
        [req.params.id, req.user.steam_id, emoji]
      );
      await createNotification({
        recipientSteamId: revOwner.rows[0].user_steam_id,
        actorSteamId: req.user.steam_id,
        type: 'reaction',
        reviewId: req.params.id,
        gameTitle: revOwner.rows[0].game_title,
        payload: emoji
      });
    }
    res.json(await changedReviews(req, req.params.id));
  } catch (err) {
    res.status(500).json({ error: 'Ошибка реакции' });
  }
});

router.post('/api/reviews/:id/comments', requireAuth, async (req, res) => {
  try {
    const body = req.body || {};
    const text = String(body.text || '').trim();
    if (!text) return res.status(400).json({ error: 'Пустой комментарий' });
    const id = 'c_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6);
    const replyToId = body.replyToId ? String(body.replyToId).slice(0, 80) : null;
    const replyToAuthor = body.replyToAuthor ? String(body.replyToAuthor).slice(0, 80) : null;
    const replyToText = body.replyToText ? String(body.replyToText).slice(0, 140) : null;

    await pool.query(`
      INSERT INTO comments (id, review_id, user_steam_id, text, reply_to_id, reply_to_author, reply_to_text, created_at)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
    `, [id, req.params.id, req.user.steam_id, text.slice(0, 800), replyToId, replyToAuthor, replyToText, Date.now()]);

    // Trigger real-time notifications for reply & review comment
    const revInfo = await pool.query('SELECT user_steam_id, game_title FROM reviews WHERE id = $1', [req.params.id]);
    const revRow = revInfo.rows[0];
    let parentAuthorId = null;

    if (replyToId || replyToAuthor) {
      if (replyToId) {
        const parentRes = await pool.query('SELECT user_steam_id FROM comments WHERE id = $1', [replyToId]);
        parentAuthorId = parentRes.rows[0] ? parentRes.rows[0].user_steam_id : null;
      }
      if (!parentAuthorId && replyToAuthor) {
        const byName = await pool.query('SELECT steam_id FROM users WHERE name = $1 LIMIT 1', [replyToAuthor]);
        parentAuthorId = byName.rows[0] ? byName.rows[0].steam_id : null;
      }
      if (parentAuthorId && parentAuthorId !== req.user.steam_id) {
        await createNotification({
          recipientSteamId: parentAuthorId,
          actorSteamId: req.user.steam_id,
          type: 'reply',
          reviewId: req.params.id,
          gameTitle: revRow ? revRow.game_title : '',
          payload: text.slice(0, 140)
        });
      }
    }

    if (revRow && revRow.user_steam_id !== req.user.steam_id && revRow.user_steam_id !== parentAuthorId) {
      await createNotification({
        recipientSteamId: revRow.user_steam_id,
        actorSteamId: req.user.steam_id,
        type: 'comment',
        reviewId: req.params.id,
        gameTitle: revRow.game_title,
        payload: text.slice(0, 140)
      });
    }

    res.status(201).json({ id, ...(await changedReviews(req, req.params.id)) });
  } catch (err) {
    res.status(500).json({ error: 'Ошибка добавления комментария' });
  }
});

router.delete('/api/comments/:id', requireAuth, async (req, res) => {
  try {
    const { rows } = await pool.query('SELECT user_steam_id, review_id FROM comments WHERE id = $1', [req.params.id]);
    if (!rows[0]) return res.status(404).json({ error: 'Комментарий не найден' });
    if (rows[0].user_steam_id !== req.user.steam_id && !isAdminUser(req.user)) return res.status(403).json({ error: 'Нет прав на удаление' });
    await pool.query('DELETE FROM comments WHERE id = $1', [req.params.id]);
    res.json({ ok: true, ...(await changedReviews(req, rows[0].review_id)) });
  } catch (err) {
    res.status(500).json({ error: 'Ошибка удаления комментария' });
  }
});

module.exports = router;
