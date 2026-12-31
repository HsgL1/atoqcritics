// Обложки Steam: страница просит картинку по номеру игры, сервер отвечает адресом, где она лежит.
// Подключается до проверки входа: картинки открыты всем, а запрос к базе на каждую только тормозит.
const express = require('express');
const { fetchWithRetry } = require('../http');
const { pool } = require('../db');

const router = express.Router();

// Браузер помнит адрес неделю. Если Steam за это время переложит картинку, страница возьмёт запасную.
const KEEP = 'public, max-age=604800';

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
      res.setHeader('Cache-Control', KEEP);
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
          res.setHeader('Cache-Control', KEEP);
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
    res.setHeader('Cache-Control', KEEP);
    return res.redirect(302, url);
  } catch {
    return res.status(404).end();
  }
});

module.exports = router;
