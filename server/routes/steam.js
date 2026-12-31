// Библиотека, обложки и каталог Steam.
const express = require('express');
const { STEAM_API_KEY } = require('../config');
const { fetchWithRetry } = require('../http');
const { pool } = require('../db');
const { requireAuth } = require('../access');

const router = express.Router();

router.get('/api/steam/library', requireAuth, async (req, res) => {
  if (!STEAM_API_KEY) {
    return res.status(500).json({ error: 'STEAM_API_KEY не настроен на сервере' });
  }

  let cachedGames = [];
  try {
    const c = await pool.query('SELECT games_json FROM cached_libraries WHERE steam_id = $1', [req.user.steam_id]);
    if (c.rows[0]) cachedGames = JSON.parse(c.rows[0].games_json || '[]');
  } catch {}

  const url = `https://api.steampowered.com/IPlayerService/GetOwnedGames/v1/?key=${encodeURIComponent(STEAM_API_KEY)}&steamid=${encodeURIComponent(req.user.steam_id)}&include_appinfo=1&include_played_free_games=1`;
  const apiRes = await fetchWithRetry(url, 2);

  if (!apiRes.ok) {
    console.warn('GetOwnedGames failed with status:', apiRes.status);
    if (cachedGames.length > 0) {
      return res.json({ games: cachedGames, isPrivate: false, fromCache: true });
    }
    const reason = apiRes.status === 403
      ? 'Steam отклонил STEAM_API_KEY (ошибка 403). Проверьте ключ в настройках Render.'
      : apiRes.status === 429
        ? 'Steam временно ограничил запросы с IP хостинга (429). Нажмите «Обновить» через минуту.'
        : `Steam API временно недоступен (код ${apiRes.status || 'сети'}). Попробуйте обновить чуть позже.`;
    return res.json({ games: [], isPrivate: false, apiError: reason });
  }

  try {
    const data = await apiRes.response.json();
    const rawGames = (data && data.response && data.response.games) || [];
    const games = rawGames
      .sort((a, b) => (b.playtime_forever || 0) - (a.playtime_forever || 0))
      .map(g => ({
        appId: g.appid,
        title: g.name,
        hoursPlayed: Math.round(((g.playtime_forever || 0) / 60) * 10) / 10,
        img: `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${g.appid}/header.jpg`
      }));

    if (games.length > 0) {
      await pool.query(`
        INSERT INTO cached_libraries (steam_id, games_json, updated_at)
        VALUES ($1, $2, $3)
        ON CONFLICT (steam_id) DO UPDATE SET games_json = EXCLUDED.games_json, updated_at = EXCLUDED.updated_at
      `, [req.user.steam_id, JSON.stringify(games), Date.now()]).catch(() => {});
      return res.json({ games, isPrivate: false });
    }

    if (cachedGames.length > 0) {
      return res.json({ games: cachedGames, isPrivate: false, fromCache: true });
    }

    return res.json({ games: [], isPrivate: true });
  } catch (err) {
    if (cachedGames.length > 0) {
      return res.json({ games: cachedGames, isPrivate: false, fromCache: true });
    }
    return res.json({ games: [], isPrivate: false, apiError: 'Ошибка чтения ответа Steam API.' });
  }
});

const coverUrlCache = new Map();

router.get('/api/steam/cover/:appId', async (req, res) => {
  const appId = Number(req.params.appId);
  if (!appId || appId <= 0) return res.status(404).end();
  if (coverUrlCache.has(appId)) {
    const cached = coverUrlCache.get(appId);
    return cached ? res.redirect(302, cached) : res.status(404).end();
  }
  try {
    const r = await fetchWithRetry(`https://store.steampowered.com/api/appdetails?appids=${appId}&filters=basic`, 2);
    if (r.ok) {
      const data = await r.response.json();
      const entry = data && data[String(appId)];
      const headerImg = entry && entry.success && entry.data && (entry.data.header_image || entry.data.capsule_image);
      if (headerImg) {
        coverUrlCache.set(appId, headerImg);
        // Also heal saved reviews in DB so future loads are instant
        pool.query('UPDATE reviews SET game_img = $1 WHERE app_id = $2', [headerImg, appId]).catch(() => {});
        return res.redirect(302, headerImg);
      }
    }
  } catch {}
  coverUrlCache.set(appId, null);
  return res.status(404).end();
});

const posterUrlCache = new Map();

router.get('/api/steam/poster/:appId', async (req, res) => {
  const appId = Number(req.params.appId);
  if (!appId || appId <= 0) return res.status(404).end();
  if (posterUrlCache.has(appId)) {
    const cached = posterUrlCache.get(appId);
    if (cached) {
      res.setHeader('Cache-Control', 'public, max-age=86400');
      return res.redirect(302, cached);
    }
    return res.status(404).end();
  }
  try {
    const payload = {
      ids: [{ appid: appId }],
      context: { language: 'english', country_code: 'US', steam_realm: 1 },
      data_request: { include_assets: true, include_assets_without_overrides: true }
    };
    const apiUrl = `https://api.steampowered.com/IStoreBrowseService/GetItems/v1/?input_json=${encodeURIComponent(JSON.stringify(payload))}`;
    const r = await fetchWithRetry(apiUrl, 2);
    if (r.ok) {
      const data = await r.response.json();
      const item = data && data.response && data.response.store_items && data.response.store_items[0];
      const assets = item && item.assets;
      if (assets) {
        const fmt = assets.asset_url_format || `steam/apps/${appId}/\${FILENAME}`;
        const fn = assets.library_capsule_2x || assets.library_capsule || assets.hero_capsule_2x || assets.hero_capsule;
        if (fn) {
          const posterUrl = 'https://shared.fastly.steamstatic.com/store_item_assets/' + fmt.replace('${FILENAME}', fn);
          posterUrlCache.set(appId, posterUrl);
          res.setHeader('Cache-Control', 'public, max-age=86400');
          return res.redirect(302, posterUrl);
        }
      }
      posterUrlCache.set(appId, null);
    }
  } catch {}
  return res.status(404).end();
});

// Большая широкая картинка: в магазине она бывает вдвое крупнее обычной 460×215.
// Если у игры такой нет, берётся крупный фон библиотеки, а потом то, что есть.
const WIDE_ART = ['library_header_2x', 'header_2x', 'main_capsule_2x', 'library_hero', 'main_capsule', 'header'];
const wideArtCache = new Map();

router.get('/api/steam/art/:appId', async (req, res) => {
  const appId = Number(req.params.appId);
  if (!Number.isInteger(appId) || appId <= 0) return res.status(404).end();
  try {
    if (!wideArtCache.has(appId)) {
      const payload = {
        ids: [{ appid: appId }],
        context: { language: 'english', country_code: 'US', steam_realm: 1 },
        data_request: { include_assets: true, include_assets_without_overrides: true }
      };
      const r = await fetchWithRetry(`https://api.steampowered.com/IStoreBrowseService/GetItems/v1/?input_json=${encodeURIComponent(JSON.stringify(payload))}`, 2);
      if (!r.ok) return res.status(404).end();
      const data = await r.response.json();
      const assets = data?.response?.store_items?.[0]?.assets;
      const key = assets && WIDE_ART.find(k => assets[k]);
      const fmt = (assets && assets.asset_url_format) || `steam/apps/${appId}/\${FILENAME}`;
      wideArtCache.set(appId, key ? 'https://shared.fastly.steamstatic.com/store_item_assets/' + fmt.replace('${FILENAME}', assets[key]) : null);
    }
    const url = wideArtCache.get(appId);
    if (!url) return res.status(404).end();
    res.setHeader('Cache-Control', 'public, max-age=86400');
    return res.redirect(302, url);
  } catch {
    return res.status(404).end();
  }
});

const steamBrowseCache = new Map();

router.get('/api/steam/browse', requireAuth, async (req, res) => {
  const page = Math.max(1, Math.min(50, Number(req.query.page) || 1));
  const limit = Math.max(8, Math.min(25, Number(req.query.limit) || 16));
  const cacheKey = `v2:${page}:${limit}`;
  const cached = steamBrowseCache.get(cacheKey);
  if (cached && (Date.now() - cached.ts) < 5 * 60 * 1000) {
    return res.json(cached.data);
  }
  try {
    const start = (page - 1) * limit;
    let games = [];
    let totalPages = 50;

    // Primary: official Steam IStoreQueryService/Query/v1 (exact start/count pagination, zero bucketing)
    try {
      const qPayload = {
        query: {
          start,
          count: limit,
          sort: 10,
          filters: { type_filters: { include_games: true } }
        },
        context: { language: 'russian', country_code: 'KZ', steam_realm: 1 },
        data_request: { include_basic_info: true }
      };
      const apiUrl = `https://api.steampowered.com/IStoreQueryService/Query/v1/?input_json=${encodeURIComponent(JSON.stringify(qPayload))}`;
      const r1 = await fetchWithRetry(apiUrl, 2);
      if (r1.ok) {
        const d1 = await r1.response.json();
        const storeItems = (d1 && d1.response && d1.response.store_items) || [];
        const seen = new Set();
        for (const it of storeItems) {
          const appId = Number(it.appid) || 0;
          if (!appId || seen.has(appId)) continue;
          seen.add(appId);
          games.push({
            appId,
            title: it.name || `Steam #${appId}`,
            img: `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${appId}/header.jpg`
          });
        }
        const totalCnt = Number(d1?.response?.metadata?.total_matching_records) || 0;
        if (totalCnt > 0) totalPages = Math.min(50, Math.max(1, Math.ceil(totalCnt / limit)));
      }
    } catch {}

    // Fallback: Steam search/results using native page= parameter (strictly distinct 25-item pages)
    if (!games.length) {
      const fbUrl = `https://store.steampowered.com/search/results/?query&page=${page}&dynamic_data=&sort_by=_ASC&category1=998&l=russian&cc=KZ&json=1`;
      const r2 = await fetchWithRetry(fbUrl, 2);
      if (!r2.ok) return res.status(502).json({ error: 'Ошибка загрузки каталога Steam' });
      const d2 = await r2.response.json();
      const items = (d2 && d2.items) || [];
      const seen = new Set();
      for (const item of items) {
        const m = String(item.logo || '').match(/\/apps\/(\d+)\//);
        const appId = m ? Number(m[1]) : 0;
        if (!appId || seen.has(appId)) continue;
        seen.add(appId);
        games.push({
          appId,
          title: item.name || `Steam #${appId}`,
          img: `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${appId}/header.jpg`
        });
      }
    }

    const payload = { games, page, totalPages };
    steamBrowseCache.set(cacheKey, { ts: Date.now(), data: payload });
    res.json(payload);
  } catch (err) {
    res.status(500).json({ error: 'Ошибка соединения со Steam' });
  }
});

router.get('/api/steam/search', requireAuth, async (req, res) => {
  const term = String(req.query.q || '').trim();
  if (term.length < 2) return res.json({ games: [] });
  try {
    const url = `https://store.steampowered.com/api/storesearch/?term=${encodeURIComponent(term)}&l=russian&cc=KZ`;
    const r = await fetchWithRetry(url, 2);
    if (!r.ok) return res.status(502).json({ error: 'Ошибка поиска по каталогу Steam' });
    const data = await r.response.json();
    const items = (data && data.items) || [];
    const games = items.map(item => ({
      appId: item.id,
      title: item.name,
      img: item.tiny_image || `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${item.id}/header.jpg`
    }));
    res.json({ games });
  } catch (err) {
    res.status(502).json({ error: 'Ошибка поиска по каталогу Steam' });
  }
});

module.exports = router;
