// Жанры, метки и оценки критиков для игры.
const express = require('express');
const { isAdminUser } = require('../config');
const { pool } = require('../db');
const { ensureExternalRatings } = require('../critic-ratings');
const { requireAuth } = require('../access');
const { hydrateReviews } = require('../reviews');

const router = express.Router();

router.post('/api/games/meta', requireAuth, async (req, res) => {
  try {
    const { appId, gameTitle, genres, labels, tags, mcScore, ocScore, updateRatings } = req.body || {};
    const numAppId = Number(appId) || 0;
    const cleanTitle = String(gameTitle || '').trim();
    if (numAppId <= 0 && !cleanTitle) {
      return res.status(400).json({ error: 'Не указана игра' });
    }
    const gKey = numAppId > 0 ? `steam_${numAppId}` : `custom_${cleanTitle.toLowerCase()}`;
    const cleanList = (arr, limit) => {
      const out = [];
      const seen = new Set();
      (Array.isArray(arr) ? arr : []).forEach(v => {
        const t = String(v || '').trim().slice(0, 40);
        if (t && !seen.has(t.toLowerCase()) && out.length < limit) {
          seen.add(t.toLowerCase());
          out.push(t);
        }
      });
      return out;
    };
    const finalGenres = cleanList(genres, 8);
    const finalLabels = cleanList(labels, 15);
    const finalTags = cleanList(tags, 15);
    await pool.query(`
      INSERT INTO custom_game_meta (game_key, genres_json, labels_json, tags_json, updated_at)
      VALUES ($1, $2, $3, $4, $5)
      ON CONFLICT (game_key) DO UPDATE SET
        genres_json = EXCLUDED.genres_json,
        labels_json = EXCLUDED.labels_json,
        tags_json = EXCLUDED.tags_json,
        updated_at = EXCLUDED.updated_at
    `, [gKey, JSON.stringify(finalGenres), JSON.stringify(finalLabels), JSON.stringify(finalTags), Date.now()]);

    if (updateRatings && isAdminUser(req.user)) {
      const parseOptScore = v => {
        if (v === '' || v === null || v === undefined) return null;
        const n = Math.round(Number(v));
        return Number.isFinite(n) && n >= 0 && n <= 100 ? n : null;
      };
      const cleanMc = parseOptScore(mcScore);
      const cleanOc = parseOptScore(ocScore);
      await pool.query(`
        INSERT INTO game_external_ratings (game_key, app_id, game_title, mc_score, oc_score, manual_override, mc_version, updated_at)
        VALUES ($1, $2, $3, $4, $5, TRUE, 7, $6)
        ON CONFLICT (game_key) DO UPDATE SET
          mc_score = EXCLUDED.mc_score,
          oc_score = EXCLUDED.oc_score,
          manual_override = TRUE,
          mc_version = 7,
          updated_at = EXCLUDED.updated_at
      `, [gKey, numAppId, cleanTitle || gKey, cleanMc, cleanOc, Date.now()]);
    }

    res.json({ ok: true, reviews: await hydrateReviews() });
  } catch (err) {
    res.status(500).json({ error: 'Ошибка сохранения жанров и меток' });
  }
});

router.post('/api/games/ratings/prefetch', requireAuth, async (req, res) => {
  try {
    const { appId, gameTitle } = req.body || {};
    const numAppId = Number(appId) || 0;
    const cleanTitle = String(gameTitle || '').trim();
    if (numAppId <= 0 && !cleanTitle) return res.json({ ratings: null });
    const ratings = await ensureExternalRatings(numAppId, cleanTitle, false, { allowOc: true });
    res.json({ ratings: ratings || null });
  } catch {
    res.json({ ratings: null });
  }
});

router.post('/api/games/ratings/refresh', requireAuth, async (req, res) => {
  if (!isAdminUser(req.user)) return res.status(403).json({ error: 'Доступно только администратору' });
  try {
    const { appId, gameTitle } = req.body || {};
    const numAppId = Number(appId) || 0;
    const cleanTitle = String(gameTitle || '').trim();
    if (numAppId <= 0 && !cleanTitle) return res.status(400).json({ error: 'Не указана игра' });
    const ratings = await ensureExternalRatings(numAppId, cleanTitle, true);
    res.json({ ok: true, ratings, reviews: await hydrateReviews() });
  } catch (err) {
    res.status(500).json({ error: 'Не удалось обновить оценки критиков' });
  }
});

module.exports = router;
