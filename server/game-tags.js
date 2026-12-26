// Жанры и метки игр из Steam.
const { pool } = require('./db');
const { fetchSteamGameMetadata } = require('./steam-api');

async function ensureGameTags(appId) {
  if (!appId || appId <= 0) return { genres: [], userTags: [] };
  try {
    const existing = await pool.query('SELECT genres_json, user_tags_json FROM game_tags WHERE app_id = $1', [appId]);
    if (existing.rows[0] && existing.rows[0].user_tags_json !== null && existing.rows[0].genres_json !== null) {
      return {
        genres: JSON.parse(existing.rows[0].genres_json || '[]'),
        userTags: JSON.parse(existing.rows[0].user_tags_json || '[]')
      };
    }
    const meta = await fetchSteamGameMetadata(appId);
    if (meta.genres.length > 0 || meta.userTags.length > 0) {
      await pool.query(`
        INSERT INTO game_tags (app_id, tags_json, genres_json, user_tags_json, updated_at)
        VALUES ($1, $2, $3, $4, $5)
        ON CONFLICT (app_id) DO UPDATE SET
          tags_json = EXCLUDED.tags_json,
          genres_json = EXCLUDED.genres_json,
          user_tags_json = EXCLUDED.user_tags_json,
          updated_at = EXCLUDED.updated_at
      `, [appId, JSON.stringify(meta.genres), JSON.stringify(meta.genres), JSON.stringify(meta.userTags), Date.now()]);
    }
    return meta;
  } catch {
    return { genres: [], userTags: [] };
  }
}

async function backfillGameTags() {
  const { rows } = await pool.query(`
    SELECT DISTINCT r.app_id
    FROM reviews r
    LEFT JOIN game_tags gt ON gt.app_id = r.app_id
    WHERE r.app_id > 0 AND (gt.app_id IS NULL OR gt.user_tags_json IS NULL)
    LIMIT 120
  `);
  for (const row of rows) {
    await ensureGameTags(row.app_id);
    await new Promise(res => setTimeout(res, 450));
  }
}

module.exports = { ensureGameTags, backfillGameTags };
