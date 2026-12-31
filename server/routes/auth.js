// Вход через Steam, выход, текущий пользователь и список людей.
const express = require('express');
const { isAdminUser, STEAM_API_KEY, ADMIN_STEAM_IDS } = require('../config');
const { getBaseUrl } = require('../http');
const { setAuthCookie, clearAuthCookie, COOKIE_NAME } = require('../session');
const { pool } = require('../db');
const { fetchSteamProfile } = require('../steam-api');
const { requireAuth, needsAccessCode, forgetVisitor } = require('../access');

const router = express.Router();

const STEAM_OPENID_ENDPOINT = 'https://steamcommunity.com/openid/login';
const STEAM_RETURN_PATH = '/auth/steam/return';

// Addresses this site really lives at. They come from the server's own settings
// (Render sets RENDER_EXTERNAL_URL itself), never from request headers, because a
// visitor can put any host name into headers.
const SITE_ORIGINS = new Set(
  [process.env.RENDER_EXTERNAL_URL, process.env.BASE_URL]
    .map(u => {
      try { return new URL(String(u || '').trim()).origin; } catch { return null; }
    })
    .filter(o => o && (!process.env.RENDER || o.startsWith('https://')))
);

function isLocalOrigin(origin) {
  return !process.env.RENDER && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);
}

function isOwnOrigin(origin) {
  return SITE_ORIGINS.has(origin) || isLocalOrigin(origin);
}

function getLoginOrigin(req) {
  const fromRequest = getBaseUrl(req);
  if (isOwnOrigin(fromRequest)) return fromRequest;
  return SITE_ORIGINS.values().next().value || null;
}

// Checks that a Steam login answer was issued for THIS site. Without this, an answer
// that Steam gave to some other site could be reused here to log in as that person.
// Returns the SteamID, or null when the answer must be refused.
function readSteamAnswer(query) {
  const get = k => (typeof query['openid.' + k] === 'string' ? query['openid.' + k] : '');
  if (get('op_endpoint') !== STEAM_OPENID_ENDPOINT) return null;

  // Steam's signature covers only the listed fields, so everything we rely on must be listed.
  const signed = new Set(get('signed').split(','));
  if (!['op_endpoint', 'claimed_id', 'identity', 'return_to', 'response_nonce', 'assoc_handle'].every(f => signed.has(f))) return null;

  let returnTo;
  try { returnTo = new URL(get('return_to')); } catch { return null; }
  if (!isOwnOrigin(returnTo.origin) || returnTo.pathname !== STEAM_RETURN_PATH) return null;

  const m = get('claimed_id').match(/^https?:\/\/steamcommunity\.com\/openid\/id\/(\d{17})$/);
  if (!m || get('identity') !== get('claimed_id')) return null;
  return m[1];
}

router.get('/auth/steam', (req, res) => {
  if (needsAccessCode(req)) {
    return res.redirect('/?auth_err=' + encodeURIComponent('Сначала введите 4-значный код доступа'));
  }
  if (!STEAM_API_KEY) {
    return res.redirect('/?auth_err=' + encodeURIComponent('На сервере не указан STEAM_API_KEY'));
  }
  const baseUrl = getLoginOrigin(req);
  if (!baseUrl) {
    return res.redirect('/?auth_err=' + encodeURIComponent('На сервере не указан адрес сайта (BASE_URL)'));
  }
  const params = new URLSearchParams({
    'openid.ns': 'http://specs.openid.net/auth/2.0',
    'openid.mode': 'checkid_setup',
    'openid.return_to': `${baseUrl}${STEAM_RETURN_PATH}`,
    'openid.realm': `${baseUrl}/`,
    'openid.identity': 'http://specs.openid.net/auth/2.0/identifier_select',
    'openid.claimed_id': 'http://specs.openid.net/auth/2.0/identifier_select'
  });
  res.redirect(`${STEAM_OPENID_ENDPOINT}?${params.toString()}`);
});

router.get('/auth/steam/return', async (req, res) => {
  try {
    const query = req.query || {};
    if (query['openid.mode'] !== 'id_res') {
      return res.redirect('/?auth_err=' + encodeURIComponent('Вход через Steam был отменён'));
    }

    const steamId = readSteamAnswer(query);
    if (!steamId) {
      console.warn('[SteamAuth] Refused a login answer that was not issued for this site.');
      return res.redirect('/?auth_err=' + encodeURIComponent('Ответ Steam выдан не для этого сайта. Попробуйте войти ещё раз.'));
    }

    const verifyParams = new URLSearchParams();
    for (const [k, v] of Object.entries(query)) {
      verifyParams.append(k, String(v));
    }
    verifyParams.set('openid.mode', 'check_authentication');

    const verifyRes = await fetch(STEAM_OPENID_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: verifyParams.toString()
    });
    const verifyText = await verifyRes.text();

    if (!/^is_valid:true\s*$/m.test(verifyText)) {
      return res.redirect('/?auth_err=' + encodeURIComponent('Steam не подтвердил авторизацию. Попробуйте ещё раз.'));
    }

    const prof = await fetchSteamProfile(steamId);
    const fallbackName = `Steam_${steamId.slice(-6)}`;
    const profileUrl = prof.found ? prof.profileUrl : `https://steamcommunity.com/profiles/${steamId}`;

    // Never overwrite an existing real Steam nickname/avatar with fallback Steam_xxxxxx!
    await pool.query(`
      INSERT INTO users (steam_id, name, avatar, profile_url, created_at)
      VALUES ($1, $2, $3, $4, $5)
      ON CONFLICT (steam_id) DO UPDATE SET
        name = CASE WHEN $6 THEN EXCLUDED.name ELSE users.name END,
        avatar = CASE WHEN $6 AND EXCLUDED.avatar <> '' THEN EXCLUDED.avatar ELSE users.avatar END,
        profile_url = CASE WHEN $6 THEN EXCLUDED.profile_url ELSE users.profile_url END
    `, [
      steamId,
      prof.found ? prof.name : fallbackName,
      prof.found ? prof.avatar : '',
      profileUrl,
      Date.now(),
      prof.found
    ]);
    forgetVisitor(steamId);

    const banCheck = await pool.query('SELECT is_banned FROM users WHERE steam_id = $1', [steamId]);
    if (banCheck.rows[0] && banCheck.rows[0].is_banned && !ADMIN_STEAM_IDS.has(String(steamId))) {
      return res.redirect('/?banned=1');
    }
    setAuthCookie(req, res, steamId);
    res.redirect('/');
  } catch (err) {
    console.error('Steam auth return error:', err);
    res.redirect('/?auth_err=' + encodeURIComponent('Ошибка сервера при входе: ' + (err.message || 'DB error')));
  }
});

router.post('/api/logout', (req, res) => {
  clearAuthCookie(res);
  res.json({ ok: true });
});

router.get('/api/me', async (req, res) => {
  // Auto-heal fallback Steam_xxxxxx nickname or missing avatar automatically
  if (req.user && (/^Steam_\d+$/.test(req.user.name) || !req.user.avatar)) {
    try {
      const prof = await fetchSteamProfile(req.user.steam_id);
      if (prof.found) {
        const { rows } = await pool.query(
          `UPDATE users SET name = $1, avatar = CASE WHEN $2 <> '' THEN $2 ELSE avatar END, profile_url = $3 WHERE steam_id = $4 RETURNING *`,
          [prof.name, prof.avatar, prof.profileUrl, req.user.steam_id]
        );
        forgetVisitor(req.user.steam_id);
        if (rows[0]) req.user = rows[0];
      }
    } catch (e) {
      console.warn('Auto-heal profile failed:', e.message);
    }
  }
  if (req.bannedUser) {
    res.setHeader('Set-Cookie', `${COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`);
    return res.json({ user: null, banned: true, pinRequired: false });
  }
  const isAdm = isAdminUser(req.user);
  const pinRequired = needsAccessCode(req);
  if (pinRequired) {
    return res.json({ user: null, banned: false, pinRequired: true });
  }
  res.json({ user: req.user ? { ...req.user, isAdmin: isAdm } : null, banned: false, pinRequired: false });
});

router.get('/api/users', requireAuth, async (req, res) => {
  try {
    const { rows } = await pool.query('SELECT steam_id, name, avatar, profile_url, created_at FROM users WHERE COALESCE(is_banned, FALSE) = FALSE ORDER BY created_at DESC');
    res.json({ users: rows });
  } catch (err) {
    res.status(500).json({ error: 'Ошибка загрузки пользователей' });
  }
});

module.exports = router;
