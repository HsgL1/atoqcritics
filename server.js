require('dotenv').config();
const path = require('path');
const crypto = require('crypto');
const net = require('net');
const express = require('express');
const { Pool } = require('pg');

const PORT = process.env.PORT || 3000;
const STEAM_API_KEY = (process.env.STEAM_API_KEY || '').trim().replace(/^["']|["']$/g, '');
const DATABASE_URL = (process.env.DATABASE_URL || '').trim().replace(/^["']|["']$/g, '');
const OPENCRITIC_API_KEY = (process.env.OPENCRITIC_API_KEY || process.env.RAPIDAPI_KEY || '').trim().replace(/^["']|["']$/g, '');
const RAWG_API_KEY = (process.env.RAWG_API_KEY || '').trim().replace(/^["']|["']$/g, '');

// The key that signs login cookies. Whoever knows it can log in as anyone, so a key that
// was ever written down in a public place must not be used. These are SHA-256 hashes of such keys.
const KNOWN_KEYS = new Set([
  '409e2ef5a01a247580b14e21fbe918dc5bbc611fc7889d9994c455054595921f',
  '0e5f11316f32b0d58728ba26600eeb3225297588d4bab14af50fa9fb164c953b'
]);
function loadSessionSecret() {
  const own = (process.env.SESSION_SECRET || '').trim();
  const bare = own.replace(/^["']|["']$/g, '');
  if (bare && !KNOWN_KEYS.has(crypto.createHash('sha256').update(bare).digest('hex'))) return own;
  // The site keeps working without a good key of its own: it makes one from the server's other
  // secrets, which stay the same between restarts, so people don't have to log in again each time.
  if (STEAM_API_KEY && DATABASE_URL) {
    console.warn('[Session] SESSION_SECRET не задан или небезопасен. Ключ входа составлен из других секретов сервера.');
    return crypto.createHmac('sha256', STEAM_API_KEY).update('atoq-session-key:' + DATABASE_URL).digest('hex');
  }
  console.warn('[Session] SESSION_SECRET не задан или небезопасен. Ключ входа случайный: после перезапуска придётся войти заново.');
  return crypto.randomBytes(32).toString('hex');
}
const SESSION_SECRET = loadSessionSecret();

const ADMIN_STEAM_IDS = new Set(
  (process.env.ADMIN_STEAM_IDS || '76561198211793707')
    .split(',')
    .map(s => s.trim())
    .filter(Boolean)
);
function isAdminUser(user) {
  return Boolean(user && ADMIN_STEAM_IDS.has(String(user.steam_id)));
}

function getBaseUrl(req) {
  const host = (req.headers['x-forwarded-host'] || req.get('host') || '').split(',')[0].trim();
  const isLocal = host.startsWith('localhost') || host.startsWith('127.0.0.1');
  const proto = isLocal ? 'http' : 'https';
  return `${proto}://${host}`;
}

// ==================== STEAM API HELPERS WITH RETRY & XML FALLBACK ====================
async function fetchWithRetry(url, attempts = 2) {
  let lastStatus = 0;
  for (let i = 0; i < attempts; i++) {
    try {
      const r = await fetch(url, {
        headers: { 'User-Agent': 'AToQcritics/2.3 (+https://store.steampowered.com)' }
      });
      lastStatus = r.status;
      if (r.ok) return { ok: true, status: r.status, response: r };
      if (r.status === 403 || r.status === 401) return { ok: false, status: r.status, response: r };
    } catch (err) {
      lastStatus = 0;
    }
    if (i < attempts - 1) await new Promise(res => setTimeout(res, 700));
  }
  return { ok: false, status: lastStatus, response: null };
}

async function fetchSteamProfile(steamId) {
  // 1. Try official Steam Web API GetPlayerSummaries
  if (STEAM_API_KEY) {
    const apiUrl = `https://api.steampowered.com/ISteamUser/GetPlayerSummaries/v2/?key=${encodeURIComponent(STEAM_API_KEY)}&steamids=${encodeURIComponent(steamId)}`;
    const res = await fetchWithRetry(apiUrl, 2);
    if (res.ok) {
      try {
        const data = await res.response.json();
        const p = data && data.response && data.response.players && data.response.players[0];
        if (p && p.personaname) {
          return {
            found: true,
            name: p.personaname,
            avatar: p.avatarfull || p.avatarmedium || p.avatar || '',
            profileUrl: p.profileurl || `https://steamcommunity.com/profiles/${steamId}`
          };
        }
      } catch (e) {
        console.warn('Steam summary JSON parse error:', e.message);
      }
    } else {
      console.warn('Steam GetPlayerSummaries failed with status:', res.status);
    }
  }

  // 2. Fallback to public Steam Community XML profile (works even if api.steampowered.com rate-limits)
  const xmlRes = await fetchWithRetry(`https://steamcommunity.com/profiles/${encodeURIComponent(steamId)}/?xml=1`, 1);
  if (xmlRes.ok) {
    try {
      const xml = await xmlRes.response.text();
      const nameMatch = xml.match(/<steamID><!\[CDATA\[([\s\S]*?)\]\]><\/steamID>/i) || xml.match(/<steamID>([^<]+)<\/steamID>/i);
      const avatarMatch = xml.match(/<avatarFull><!\[CDATA\[([\s\S]*?)\]\]><\/avatarFull>/i) || xml.match(/<avatarFull>([^<]+)<\/avatarFull>/i);
      if (nameMatch && nameMatch[1].trim()) {
        return {
          found: true,
          name: nameMatch[1].trim(),
          avatar: avatarMatch ? avatarMatch[1].trim() : '',
          profileUrl: `https://steamcommunity.com/profiles/${steamId}`
        };
      }
    } catch (e) {
      console.warn('Steam XML fallback parse error:', e.message);
    }
  }

  return { found: false };
}

async function fetchSteamAchievements(steamId, appId) {
  if (!STEAM_API_KEY || !steamId || !appId) return null;
  try {
    const url = `https://api.steampowered.com/ISteamUserStats/GetPlayerAchievements/v1/?key=${encodeURIComponent(STEAM_API_KEY)}&steamid=${encodeURIComponent(steamId)}&appid=${encodeURIComponent(appId)}`;
    const res = await fetchWithRetry(url, 2);
    if (!res.ok) return null;
    const data = await res.response.json();
    const stats = data && data.playerstats;
    if (!stats || !stats.success || !Array.isArray(stats.achievements) || stats.achievements.length === 0) {
      return null;
    }
    const total = stats.achievements.length;
    const unlocked = stats.achievements.filter(a => Number(a.achieved) === 1).length;
    return { unlocked, total };
  } catch {
    return null;
  }
}

async function fetchSteamGameMetadata(appId) {
  if (!appId || appId <= 0) return { genres: [], userTags: [] };
  const genres = [];
  const userTags = [];
  const seenG = new Set();
  const seenT = new Set();

  // 1. Official Steam Russian Genres from appdetails
  try {
    const url = `https://store.steampowered.com/api/appdetails?appids=${encodeURIComponent(appId)}&l=russian`;
    const res = await fetchWithRetry(url, 2);
    if (res.ok) {
      const data = await res.response.json();
      const entry = data && data[String(appId)];
      if (entry && entry.success && entry.data && Array.isArray(entry.data.genres)) {
        entry.data.genres.forEach(g => {
          const clean = String(g.description || '').trim();
          if (clean && !seenG.has(clean.toLowerCase())) {
            seenG.add(clean.toLowerCase());
            genres.push(clean);
          }
        });
      }
    }
  } catch {}

  // 2. Real Steam Community User Tags ("Метки": Похожа на Dark Souls, Открытый мир, Глубокий сюжет, etc.)
  try {
    const storeRes = await fetch(`https://store.steampowered.com/app/${encodeURIComponent(appId)}/?l=russian`, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36',
        'Accept-Language': 'ru-RU,ru;q=0.9',
        'Cookie': 'birthtime=568022401; lastagecheckage=1-January-1988; wants_mature_content=1'
      }
    });
    if (storeRes.ok) {
      const html = await storeRes.text();
      const modalMatch = html.match(/InitAppTagModal\(\s*\d+\s*,\s*(\[[\s\S]*?\])\s*,/);
      if (modalMatch && modalMatch[1]) {
        try {
          const parsed = JSON.parse(modalMatch[1]);
          parsed.forEach(item => {
            const clean = String(item && item.name || '').trim();
            if (clean && !seenT.has(clean.toLowerCase()) && !seenG.has(clean.toLowerCase())) {
              seenT.add(clean.toLowerCase());
              userTags.push(clean);
            }
          });
        } catch {}
      }
      if (!userTags.length) {
        const tagRegex = /class="app_tag"[^>]*>([^<]+)<\/a>/gi;
        let m;
        while ((m = tagRegex.exec(html)) !== null) {
          const clean = String(m[1] || '').trim();
          if (clean && clean !== '+' && !seenT.has(clean.toLowerCase()) && !seenG.has(clean.toLowerCase())) {
            seenT.add(clean.toLowerCase());
            userTags.push(clean);
          }
        }
      }
    }
  } catch {}

  return { genres: genres.slice(0, 6), userTags: userTags.slice(0, 10) };
}

// ==================== SIGNED COOKIE AUTH ====================
const COOKIE_NAME = 'atoq_steam_sid';

function signSteamId(steamId) {
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(String(steamId)).digest('hex');
  return `${steamId}.${sig}`;
}

function verifyCookieValue(val) {
  if (!val || typeof val !== 'string' || !val.includes('.')) return null;
  const idx = val.lastIndexOf('.');
  const steamId = val.slice(0, idx);
  const sig = val.slice(idx + 1);
  const expected = crypto.createHmac('sha256', SESSION_SECRET).update(steamId).digest('hex');
  try {
    const a = Buffer.from(sig, 'hex');
    const b = Buffer.from(expected, 'hex');
    if (a.length !== b.length) return null;
    return crypto.timingSafeEqual(a, b) ? steamId : null;
  } catch {
    return null;
  }
}

function parseCookies(req) {
  const header = req.headers.cookie || '';
  const out = {};
  header.split(';').forEach(part => {
    const eq = part.indexOf('=');
    if (eq > 0) {
      const k = part.slice(0, eq).trim();
      const v = part.slice(eq + 1).trim();
      try { out[k] = decodeURIComponent(v); } catch { out[k] = v; }
    }
  });
  return out;
}

function setAuthCookie(req, res, steamId) {
  const isHttps = req.secure || (req.headers['x-forwarded-proto'] || '').includes('https') || Boolean(process.env.RENDER);
  const parts = [
    `${COOKIE_NAME}=${encodeURIComponent(signSteamId(steamId))}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    'Max-Age=2592000'
  ];
  if (isHttps) parts.push('Secure');
  res.setHeader('Set-Cookie', parts.join('; '));
}

function clearAuthCookie(res) {
  res.setHeader('Set-Cookie', `${COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`);
}

// ==================== CLOUD POSTGRESQL ====================
const pool = new Pool({
  connectionString: DATABASE_URL,
  ssl: DATABASE_URL.includes('localhost') ? false : { rejectUnauthorized: false },
  // The database is on another continent: a new connection costs about a second,
  // a query on an open one 0.15 s. So keep connections open between visits.
  // They still close after 10 idle minutes. At most 6, so that two copies of the
  // server during a deploy plus the backup fit into the free plan's 15.
  max: 6,
  idleTimeoutMillis: 10 * 60 * 1000,
  keepAlive: true
});
// Without this handler a connection dropped by the database while idle
// would stop the whole server. The pool opens a new one by itself.
pool.on('error', err => {
  console.warn('Соединение с базой закрылось, откроется новое:', err.message);
});

async function initDb() {
  if (!DATABASE_URL) {
    console.warn('ВНИМАНИЕ: DATABASE_URL не задан!');
    return;
  }
  await pool.query(`
    CREATE TABLE IF NOT EXISTS users (
      steam_id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      avatar TEXT,
      profile_url TEXT,
      created_at BIGINT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS cached_libraries (
      steam_id TEXT PRIMARY KEY REFERENCES users(steam_id) ON DELETE CASCADE,
      games_json TEXT NOT NULL,
      updated_at BIGINT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS reviews (
      id TEXT PRIMARY KEY,
      user_steam_id TEXT NOT NULL REFERENCES users(steam_id) ON DELETE CASCADE,
      app_id INTEGER NOT NULL,
      game_title TEXT NOT NULL,
      game_img TEXT,
      gameplay INTEGER NOT NULL,
      visuals INTEGER NOT NULL,
      narrative INTEGER NOT NULL,
      audio INTEGER NOT NULL,
      emotions INTEGER NOT NULL,
      total INTEGER NOT NULL,
      hours_played REAL,
      text TEXT NOT NULL,
      created_at BIGINT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS votes (
      review_id TEXT NOT NULL REFERENCES reviews(id) ON DELETE CASCADE,
      user_steam_id TEXT NOT NULL REFERENCES users(steam_id) ON DELETE CASCADE,
      vote INTEGER NOT NULL,
      PRIMARY KEY (review_id, user_steam_id)
    );

    CREATE TABLE IF NOT EXISTS comments (
      id TEXT PRIMARY KEY,
      review_id TEXT NOT NULL REFERENCES reviews(id) ON DELETE CASCADE,
      user_steam_id TEXT NOT NULL REFERENCES users(steam_id) ON DELETE CASCADE,
      text TEXT NOT NULL,
      created_at BIGINT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS reactions (
      review_id TEXT NOT NULL REFERENCES reviews(id) ON DELETE CASCADE,
      user_steam_id TEXT NOT NULL REFERENCES users(steam_id) ON DELETE CASCADE,
      emoji TEXT NOT NULL,
      PRIMARY KEY (review_id, user_steam_id, emoji)
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      recipient_steam_id TEXT NOT NULL REFERENCES users(steam_id) ON DELETE CASCADE,
      actor_steam_id TEXT NOT NULL REFERENCES users(steam_id) ON DELETE CASCADE,
      type TEXT NOT NULL,
      review_id TEXT REFERENCES reviews(id) ON DELETE CASCADE,
      game_title TEXT,
      payload TEXT,
      is_read BOOLEAN DEFAULT FALSE,
      created_at BIGINT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS game_tags (
      app_id INTEGER PRIMARY KEY,
      tags_json TEXT NOT NULL,
      updated_at BIGINT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS custom_game_meta (
      game_key TEXT PRIMARY KEY,
      genres_json TEXT NOT NULL DEFAULT '[]',
      tags_json TEXT NOT NULL DEFAULT '[]',
      updated_at BIGINT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS user_game_lists (
      id TEXT PRIMARY KEY,
      user_steam_id TEXT NOT NULL REFERENCES users(steam_id) ON DELETE CASCADE,
      list_type TEXT NOT NULL,
      app_id INTEGER NOT NULL DEFAULT 0,
      game_title TEXT NOT NULL,
      game_img TEXT,
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at BIGINT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS game_external_ratings (
      game_key TEXT PRIMARY KEY,
      app_id INTEGER NOT NULL DEFAULT 0,
      game_title TEXT NOT NULL,
      mc_score INTEGER,
      mc_url TEXT,
      oc_score INTEGER,
      oc_tier TEXT,
      oc_url TEXT,
      manual_override BOOLEAN DEFAULT FALSE,
      updated_at BIGINT NOT NULL
    );
  `);
  await pool.query(`
    ALTER TABLE reviews ADD COLUMN IF NOT EXISTS ach_unlocked INTEGER;
    ALTER TABLE reviews ADD COLUMN IF NOT EXISTS ach_total INTEGER;
    ALTER TABLE reviews ADD COLUMN IF NOT EXISTS no_narrative BOOLEAN DEFAULT FALSE;
    ALTER TABLE comments ADD COLUMN IF NOT EXISTS reply_to_id TEXT;
    ALTER TABLE comments ADD COLUMN IF NOT EXISTS reply_to_author TEXT;
    ALTER TABLE comments ADD COLUMN IF NOT EXISTS reply_to_text TEXT;
    ALTER TABLE game_tags ADD COLUMN IF NOT EXISTS genres_json TEXT;
    ALTER TABLE game_tags ADD COLUMN IF NOT EXISTS user_tags_json TEXT;
    ALTER TABLE user_game_lists ADD COLUMN IF NOT EXISTS sort_order INTEGER NOT NULL DEFAULT 0;
    ALTER TABLE custom_game_meta ADD COLUMN IF NOT EXISTS labels_json TEXT;
    ALTER TABLE game_external_ratings ADD COLUMN IF NOT EXISTS mc_version INTEGER DEFAULT 1;
    ALTER TABLE reviews ADD COLUMN IF NOT EXISTS ach_updated_at BIGINT DEFAULT 0;
    ALTER TABLE reviews ADD COLUMN IF NOT EXISTS current_hours REAL;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS is_banned BOOLEAN DEFAULT FALSE;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS banned_at BIGINT;
    CREATE TABLE IF NOT EXISTS site_settings (
      key TEXT PRIMARY KEY,
      value TEXT,
      updated_at BIGINT NOT NULL
    );
    ALTER TABLE game_external_ratings ADD COLUMN IF NOT EXISTS oc_checked_at BIGINT;
    CREATE TABLE IF NOT EXISTS api_daily_usage (
      name TEXT PRIMARY KEY,
      day TEXT NOT NULL,
      used INTEGER NOT NULL DEFAULT 0,
      paused_until BIGINT NOT NULL DEFAULT 0
    );
  `);
  console.log('Облачная база PostgreSQL подключена и таблицы готовы.');
  // Backfill achievements for existing reviews in background
  backfillAchievements().catch(() => {});
  backfillGameTags().catch(() => {});
  backfillExternalRatings().catch(() => {});
}

async function backfillAchievements() {
  if (!STEAM_API_KEY) return;
  const { rows } = await pool.query('SELECT id, user_steam_id, app_id FROM reviews WHERE ach_total IS NULL LIMIT 50');
  for (const r of rows) {
    const ach = await fetchSteamAchievements(r.user_steam_id, r.app_id);
    if (ach) {
      await pool.query('UPDATE reviews SET ach_unlocked = $1, ach_total = $2 WHERE id = $3', [ach.unlocked, ach.total, r.id]);
    }
  }
}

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

function normalizeTitleForMatch(t) {
  return String(t || '')
    .toLowerCase()
    .replace(/[™®©]/g, '')
    .replace(/[^a-z0-9а-яё]+/gi, ' ')
    .trim();
}

function slugifyGameTitle(t) {
  return String(t || '')
    .toLowerCase()
    .replace(/[™®©']/g, '')
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

async function fetchJsonWithTimeout(url, headers = {}, timeoutMs = 5000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: controller.signal, headers });
    clearTimeout(timer);
    if (!res.ok) return null;
    return await res.json();
  } catch {
    clearTimeout(timer);
    return null;
  }
}

const steamEnInfoCache = new Map();

async function fetchSteamEnglishInfo(appId) {
  if (!appId || appId <= 0) return null;
  if (steamEnInfoCache.has(appId)) return steamEnInfoCache.get(appId);
  try {
    const r = await fetchWithRetry(`https://store.steampowered.com/api/appdetails?appids=${appId}&l=english&cc=US&filters=basic,metacritic`, 2);
    if (!r.ok) return null;
    const data = await r.response.json();
    const entry = data && data[String(appId)];
    if (!entry || !entry.success || !entry.data) return null;
    const enTitle = entry.data.name ? String(entry.data.name).trim() : null;
    const mc = entry.data.metacritic;
    const steamMc = (mc && Number.isFinite(Number(mc.score)) && Number(mc.score) > 0)
      ? { score: Math.min(100, Math.max(0, Math.round(Number(mc.score)))), url: mc.url || null }
      : null;
    const info = { enTitle, steamMc };
    steamEnInfoCache.set(appId, info);
    return info;
  } catch {
    return null;
  }
}

function cleanGameQueryTitle(t) {
  return String(t || '')
    .replace(/[™®©]/g, '')
    .replace(/ver\.?\s*\d[\d.]*/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function titleTokens(t) {
  return cleanGameQueryTitle(t)
    .toLowerCase()
    .replace(/[^a-z0-9а-яё]+/gi, ' ')
    .trim()
    .split(/\s+/)
    .filter(w => w && w !== 'the' && w !== 'a' && w !== 'an' && w !== 'of');
}

function scoreTitleMatch(queryTitle, candidateTitle) {
  const nq = normalizeTitleForMatch(queryTitle);
  const nc = normalizeTitleForMatch(candidateTitle);
  if (!nq || !nc) return 0;
  if (nq === nc) return 1.0;

  const cq = normalizeTitleForMatch(cleanGameQueryTitle(queryTitle));
  const cc = normalizeTitleForMatch(cleanGameQueryTitle(candidateTitle));
  if (cq && cq === cc) return 0.98;

  // Hard guard against sequel/part/subtitle mismatches (e.g. Part I vs Part II, NieR vs NieR Replicant)
  const qToks = titleTokens(queryTitle);
  const cToks = titleTokens(candidateTitle);
  if (!qToks.length || !cToks.length) return 0;

  // Reject when candidate is a bare 1-word franchise root while query has a specific subtitle (e.g. "NieR" vs "NieR Replicant")
  if (cToks.length === 1 && qToks.length >= 2) return 0.25;
  if (qToks.length === 1 && cToks.length >= 2) return 0.35;

  // Guard Roman/numeric part identifiers (part i vs part ii, 1 vs 2 vs 3)
  const partNum = toks => {
    for (let i = 0; i < toks.length; i++) {
      if (['i', 'ii', 'iii', 'iv', 'v', '1', '2', '3', '4', '5', '6', '7', '8', '9', '10'].includes(toks[i])) {
        const map = { i: '1', ii: '2', iii: '3', iv: '4', v: '5' };
        return map[toks[i]] || toks[i];
      }
    }
    return null;
  };
  const qp = partNum(qToks);
  const cp = partNum(cToks);
  if (qp && cp && qp !== cp) return 0.1;

  // Guard key distinguishing words (remake/remastered/replicant/automata)
  const distinctKeys = ['replicant', 'automata', 'remastered', 'remake', 'royal', 'golden', 'reload', 'requiem'];
  for (const dk of distinctKeys) {
    if (qToks.includes(dk) !== cToks.includes(dk)) {
      // Allow "remastered" mismatch with slight penalty only if rest matches strongly, but strictly separate replicant/automata/requiem
      if (['replicant', 'automata', 'requiem'].includes(dk)) return 0.1;
    }
  }

  const qSet = new Set(qToks);
  const cSet = new Set(cToks);
  let inter = 0;
  for (const w of qSet) if (cSet.has(w)) inter++;
  const dice = (2 * inter) / (qSet.size + cSet.size);
  return dice;
}

function pickBestTitleCandidate(queryTitle, list, getName, hasScoreFn) {
  if (!Array.isArray(list) || !list.length) return null;
  let best = null;
  let bestScore = 0;
  for (const item of list) {
    const name = getName(item);
    let sc = scoreTitleMatch(queryTitle, name);
    // Slight preference for entries that actually have a score when tie-breaking very close matches
    if (sc >= 0.78 && hasScoreFn && hasScoreFn(item)) sc += 0.03;
    if (sc > bestScore) {
      bestScore = sc;
      best = item;
    }
  }
  return bestScore >= 0.72 ? best : null;
}

function extractSlugFromMcUrl(url) {
  const m = String(url || '').match(/metacritic\.com\/game\/(?:(?:pc|playstation-[1-5]|xbox(?:-[a-z0-9]+)?|switch|wii-u|3ds|ios)\/)?([^/?#]+)/i);
  return m ? m[1].replace(/-/g, ' ') : '';
}

function isMcUrlMatchingTitle(url, title) {
  if (!url) return false;
  const slugWords = extractSlugFromMcUrl(url);
  if (!slugWords) return true;
  return scoreTitleMatch(title, slugWords) >= 0.72;
}

function isTargetMcPlatform(entry) {
  const p = entry && entry.platform;
  const text = `${p?.slug || ''} ${p?.name || ''} ${entry?.url || ''}`.toLowerCase();
  return text.includes('pc')
    || text.includes('playstation')
    || /ps[1-5]/.test(text)
    || text.includes('xbox');
}

function toMetacriticPlatformSlug(platformObj, rawUrl) {
  const txt = `${platformObj?.slug || ''} ${platformObj?.name || ''} ${rawUrl || ''}`.toLowerCase();
  if (txt.includes('playstation5') || txt.includes('playstation-5') || txt.includes('playstation 5') || /ps5/.test(txt)) return 'playstation-5';
  if (txt.includes('playstation4') || txt.includes('playstation-4') || txt.includes('playstation 4') || /ps4/.test(txt)) return 'playstation-4';
  if (txt.includes('playstation3') || txt.includes('playstation-3') || txt.includes('playstation 3') || /ps3/.test(txt)) return 'playstation-3';
  if (txt.includes('playstation2') || txt.includes('playstation-2') || txt.includes('playstation 2') || /ps2/.test(txt)) return 'playstation-2';
  if (txt.includes('xbox-series') || txt.includes('xbox series')) return 'xbox-series-x';
  if (txt.includes('xbox-one') || txt.includes('xbox one')) return 'xbox-one';
  if (txt.includes('xbox360') || txt.includes('xbox-360') || txt.includes('xbox 360')) return 'xbox-360';
  if (txt.includes('pc')) return 'pc';
  return null;
}

async function fetchMetacriticPlatformReviewCount(gameSlug, platformSlug, fallbackUrl) {
  const urls = [];
  if (gameSlug && platformSlug) {
    urls.push(`https://www.metacritic.com/game/${gameSlug}/critic-reviews/?platform=${platformSlug}`);
  }
  if (fallbackUrl && !urls.includes(fallbackUrl)) urls.push(fallbackUrl);

  for (const url of urls) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4500);
    try {
      const res = await fetch(url, {
        signal: controller.signal,
        redirect: 'follow',
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
          'Accept': 'text/html,application/xhtml+xml'
        }
      });
      clearTimeout(timer);
      if (!res.ok) continue;
      const html = await res.text();

      // 1. Check explicit "Based on N Critic Reviews" or critic-reviews page count
      const basedMatch = html.match(/Based on\s+(\d{1,4})\s+Critic Reviews?/i)
        || html.match(/"reviewCount"\s*:\s*(\d{1,4})/i)
        || html.match(/"totalResults"\s*:\s*(\d{1,4})/i);
      if (basedMatch) {
        const cnt = Number(basedMatch[1]);
        if (Number.isFinite(cnt) && cnt > 0 && cnt < 5000) return cnt;
      }

      // 2. Fallback: JSON-LD aggregateRating.reviewCount
      const ldMatches = html.match(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi) || [];
      for (const block of ldMatches) {
        const inner = block.replace(/^<script[^>]*>/i, '').replace(/<\/script>$/i, '').trim();
        try {
          const obj = JSON.parse(inner);
          const ar = obj && obj.aggregateRating;
          const cnt = Number(ar && (ar.reviewCount || ar.ratingCount));
          if (Number.isFinite(cnt) && cnt > 0 && cnt < 5000) return Math.round(cnt);
        } catch {}
      }
    } catch {
      clearTimeout(timer);
    }
  }
  return null;
}

async function fetchMetacriticFromRawg(gameTitle) {
  if (!RAWG_API_KEY) return null;
  const cleanQuery = cleanGameQueryTitle(gameTitle);
  if (cleanQuery.length < 2) return null;

  const url = `https://api.rawg.io/api/games?key=${encodeURIComponent(RAWG_API_KEY)}&search=${encodeURIComponent(cleanQuery)}&search_precise=true&page_size=8`;
  const data = await fetchJsonWithTimeout(url, { 'User-Agent': 'AToQcritics/1.0' }, 5000);
  const results = data && Array.isArray(data.results) ? data.results : [];
  if (!results.length) return null;

  const best = pickBestTitleCandidate(gameTitle, results, x => x.name, x => Number(x.metacritic) > 0);
  if (!best || !best.id) return null;

  const detail = await fetchJsonWithTimeout(
    `https://api.rawg.io/api/games/${best.id}?key=${encodeURIComponent(RAWG_API_KEY)}`,
    { 'User-Agent': 'AToQcritics/1.0' },
    5000
  );

  const gameSlug = slugifyGameTitle((detail && detail.name) || best.name || cleanQuery);
  const mcPlatforms = Array.isArray(detail && detail.metacritic_platforms) ? detail.metacritic_platforms : [];
  const targetPlatforms = mcPlatforms
    .filter(isTargetMcPlatform)
    .map(x => ({
      score: Number(x.metascore),
      url: x.url || '',
      mcPlat: toMetacriticPlatformSlug(x.platform, x.url)
    }))
    .filter(x => Number.isFinite(x.score) && x.score > 0 && x.score <= 100);

  let finalScore = null;
  if (targetPlatforms.length === 1) {
    finalScore = Math.round(targetPlatforms[0].score);
  } else if (targetPlatforms.length > 1) {
    // Fetch real critic review count for each platform using modern Metacritic ?platform= URL
    const enriched = await Promise.all(targetPlatforms.slice(0, 5).map(async tp => {
      const cnt = await fetchMetacriticPlatformReviewCount(gameSlug, tp.mcPlat, tp.url);
      return { score: tp.score, count: cnt, mcPlat: tp.mcPlat };
    }));
    const withCounts = enriched.filter(x => Number.isFinite(x.count) && x.count > 0);
    // Verify we didn't accidentally get the exact same lead-page count for all platforms due to redirect
    const distinctCounts = new Set(withCounts.map(x => x.count));
    if (withCounts.length >= 2 && (distinctCounts.size > 1 || withCounts.length === targetPlatforms.length)) {
      const totalWeight = withCounts.reduce((acc, x) => acc + x.count, 0);
      const weightedSum = withCounts.reduce((acc, x) => acc + (x.score * x.count), 0);
      finalScore = Math.round(weightedSum / totalWeight);
    } else if (withCounts.length === 1) {
      const fallbackW = Math.max(4, Math.min(15, Math.round(withCounts[0].count * 0.15)));
      const totalWeight = enriched.reduce((acc, x) => acc + (x.count || fallbackW), 0);
      const weightedSum = enriched.reduce((acc, x) => acc + (x.score * (x.count || fallbackW)), 0);
      finalScore = Math.round(weightedSum / totalWeight);
    } else {
      // If Metacritic HTML blocked reviewCount, prefer RAWG/Metacritic overall lead score (weighted by Metacritic) over naive 50/50 split!
      const rawgOverall = Number((detail && detail.metacritic) || best.metacritic);
      if (Number.isFinite(rawgOverall) && rawgOverall > 0 && rawgOverall <= 100) {
        finalScore = Math.round(rawgOverall);
      } else {
        finalScore = Math.round(targetPlatforms.reduce((a, b) => a + b.score, 0) / targetPlatforms.length);
      }
    }
  } else {
    const fallbackAll = mcPlatforms
      .map(x => Number(x.metascore))
      .filter(n => Number.isFinite(n) && n > 0 && n <= 100);
    if (fallbackAll.length > 0) {
      finalScore = Math.round(fallbackAll.reduce((a, b) => a + b, 0) / fallbackAll.length);
    } else {
      const overall = Number((detail && detail.metacritic) || best.metacritic);
      if (Number.isFinite(overall) && overall > 0 && overall <= 100) {
        finalScore = Math.round(overall);
      }
    }
  }

  if (finalScore === null) return null;
  const rawMcUrl = (detail && detail.metacritic_url) || '';
  const mcUrl = (rawMcUrl && isMcUrlMatchingTitle(rawMcUrl, gameTitle))
    ? rawMcUrl
    : (gameSlug ? `https://www.metacritic.com/game/${gameSlug}/` : null);
  return {
    score: Math.min(100, Math.max(0, finalScore)),
    url: mcUrl
  };
}

async function fetchMetacriticFromWebJsonLd(gameTitle) {
  const fullSlug = slugifyGameTitle(gameTitle);
  const cleanSlug = slugifyGameTitle(cleanGameQueryTitle(gameTitle));
  const candidates = Array.from(new Set([
    fullSlug,
    cleanSlug
  ].filter(s => s && s.length >= 2)));

  for (const slug of candidates) {
    const url = `https://www.metacritic.com/game/${slug}/`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4500);
    try {
      const res = await fetch(url, {
        signal: controller.signal,
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
          'Accept': 'text/html,application/xhtml+xml'
        }
      });
      clearTimeout(timer);
      if (!res.ok) continue;
      const html = await res.text();
      const ldMatches = html.match(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi) || [];
      for (const block of ldMatches) {
        const inner = block.replace(/^<script[^>]*>/i, '').replace(/<\/script>$/i, '').trim();
        try {
          const obj = JSON.parse(inner);
          const ar = obj && obj.aggregateRating;
          const val = ar && Number(ar.ratingValue);
          if (Number.isFinite(val) && val > 0 && val <= 100) {
            return { score: Math.round(val), url };
          }
        } catch {}
      }
    } catch {
      clearTimeout(timer);
    }
  }
  return null;
}

async function fetchMetacriticBest(lookupTitle, steamMcFallback = null) {
  // Primary: RAWG multi-platform arithmetic mean (PC + PlayStation + Xbox)
  const fromRawg = await fetchMetacriticFromRawg(lookupTitle);
  if (fromRawg) return fromRawg;
  // Secondary: Metacritic web JSON-LD (catches Sony PC ports & newer releases missing in RAWG like TLOU Part I)
  const fromWeb = await fetchMetacriticFromWebJsonLd(lookupTitle);
  if (fromWeb) return fromWeb;
  // Tertiary: Steam PC Metacritic
  return steamMcFallback || null;
}

// ==================== OpenCritic (RapidAPI) daily budget ====================
// The free RapidAPI plan allows only a small number of requests per day.
// The counter lives in the database, so restarts of the server (Render's free
// plan sleeps and wakes up several times a day) no longer reset it.
// Every request to RapidAPI counts: a game lookup is usually 2 requests (search + details).
const OC_DAILY_LIMIT = Math.max(2, Math.floor(Number(process.env.OPENCRITIC_DAILY_LIMIT) || 20));
// Part of the daily budget kept for people rating new games; the background backfill never touches it.
const OC_USER_RESERVE = Math.min(6, Math.floor(OC_DAILY_LIMIT / 3));
const OC_BACKFILL_LIMIT = OC_DAILY_LIMIT - OC_USER_RESERVE;
// Part of the backfill share kept for updating games that already have both scores.
// Such an update takes one request, because the game's OpenCritic id is known.
const OC_REFRESH_PER_RUN = Math.min(3, Math.floor(OC_BACKFILL_LIMIT / 4));
const RATINGS_REFRESH_AFTER_MS = 30 * 24 * 60 * 60 * 1000;
// A game that OpenCritic doesn't know is not searched again for this long.
const OC_RECHECK_MS = 14 * 24 * 60 * 60 * 1000;

let openCriticRateLimitedUntil = 0;

function utcDayString(ts = Date.now()) {
  return new Date(ts).toISOString().slice(0, 10);
}

function nextUtcMidnight(ts = Date.now()) {
  const d = new Date(ts);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1);
}

// Atomically takes one request from today's budget. Returns false when the budget
// (up to `cap`) is used up, when RapidAPI said the quota is exhausted, or on DB errors.
async function takeOpenCriticRequest(cap = OC_DAILY_LIMIT) {
  const now = Date.now();
  if (now < openCriticRateLimitedUntil) return false;
  try {
    const { rows } = await pool.query(`
      INSERT INTO api_daily_usage (name, day, used, paused_until)
      VALUES ('opencritic', $1, 1, 0)
      ON CONFLICT (name) DO UPDATE SET
        used = CASE WHEN api_daily_usage.day = EXCLUDED.day THEN api_daily_usage.used + 1 ELSE 1 END,
        day = EXCLUDED.day
      WHERE api_daily_usage.paused_until <= $3
        AND (api_daily_usage.day <> EXCLUDED.day OR api_daily_usage.used < $2)
      RETURNING used
    `, [utcDayString(now), cap, now]);
    if (!rows.length) {
      const st = await pool.query("SELECT paused_until FROM api_daily_usage WHERE name = 'opencritic'");
      const pausedUntil = Number(st.rows[0] && st.rows[0].paused_until) || 0;
      if (pausedUntil > now) openCriticRateLimitedUntil = pausedUntil;
      return false;
    }
    return true;
  } catch (err) {
    console.warn('[OpenCritic] Could not read daily budget, skipping lookup:', err.message);
    return false;
  }
}

async function openCriticBudgetLeft(cap = OC_DAILY_LIMIT) {
  const now = Date.now();
  if (now < openCriticRateLimitedUntil) return 0;
  try {
    const { rows } = await pool.query("SELECT day, used, paused_until FROM api_daily_usage WHERE name = 'opencritic'");
    const r = rows[0];
    if (!r) return cap;
    if (Number(r.paused_until) > now) {
      openCriticRateLimitedUntil = Number(r.paused_until);
      return 0;
    }
    if (r.day !== utcDayString(now)) return cap;
    return Math.max(0, cap - Number(r.used || 0));
  } catch {
    return 0;
  }
}

// RapidAPI answered 429: stop all OpenCritic requests until the next UTC day, also across restarts.
async function pauseOpenCriticUntilTomorrow() {
  const until = nextUtcMidnight();
  openCriticRateLimitedUntil = until;
  console.warn(`[OpenCritic] RapidAPI daily quota reached (429), pausing OpenCritic lookups until ${new Date(until).toISOString()}.`);
  try {
    await pool.query(`
      INSERT INTO api_daily_usage (name, day, used, paused_until)
      VALUES ('opencritic', $1, $2, $3)
      ON CONFLICT (name) DO UPDATE SET paused_until = EXCLUDED.paused_until
    `, [utcDayString(), OC_DAILY_LIMIT, until]);
  } catch {}
}

// Returns { found: {score, tier, url} | null, checked: boolean }.
// `checked` is true only when OpenCritic actually answered the search, so a game
// that is simply not on OpenCritic isn't searched again for OC_RECHECK_MS.
// With opts.knownId the search is skipped, so the lookup takes one request instead of two.
async function fetchOpenCriticByTitle(gameTitle, opts = {}) {
  const notChecked = { found: null, checked: false };
  const cleanQuery = cleanGameQueryTitle(gameTitle);
  if (cleanQuery.length < 2) return notChecked;
  const searchCap = opts.budgetCap || OC_DAILY_LIMIT;

  const hosts = [];
  if (OPENCRITIC_API_KEY) {
    hosts.push({
      name: 'rapidapi',
      base: 'https://opencritic-api.p.rapidapi.com',
      headers: {
        'x-rapidapi-key': OPENCRITIC_API_KEY,
        'x-rapidapi-host': 'opencritic-api.p.rapidapi.com',
        'Accept': 'application/json'
      }
    });
  }
  hosts.push({
    name: 'direct',
    base: 'https://api.opencritic.com/api',
    headers: {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
      'Accept': 'application/json',
      'Referer': 'https://opencritic.com/'
    }
  });

  let checked = false;
  for (const h of hosts) {
    const isRapid = h.name === 'rapidapi';
    if (isRapid && !(await takeOpenCriticRequest(searchCap))) continue;
    let best = opts.knownId ? { id: opts.knownId, name: gameTitle } : null;
    if (!best) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 5000);
      let results = null;
      try {
        const res = await fetch(`${h.base}/game/search?criteria=${encodeURIComponent(cleanQuery)}`, {
          signal: controller.signal,
          headers: h.headers
        });
        clearTimeout(timer);
        if (res.status === 429 && isRapid) {
          await pauseOpenCriticUntilTomorrow();
          continue;
        }
        if (!res.ok) {
          if (isRapid) console.warn(`[OpenCritic] RapidAPI search status ${res.status} for "${cleanQuery}"`);
          continue;
        }
        results = await res.json();
      } catch {
        clearTimeout(timer);
        continue;
      }
      if (!Array.isArray(results)) continue;
      if (!results.length) { checked = true; continue; }

      best = pickBestTitleCandidate(gameTitle, results, x => x.name, null);
      if (!best || !best.id) { checked = true; continue; }

      // The details request also counts; it may use the whole daily limit so a started lookup can finish.
      if (isRapid && !(await takeOpenCriticRequest(OC_DAILY_LIMIT))) continue;
    }
    let detail = null;
    const dController = new AbortController();
    const dTimer = setTimeout(() => dController.abort(), 5000);
    try {
      const dRes = await fetch(`${h.base}/game/${best.id}`, { signal: dController.signal, headers: h.headers });
      clearTimeout(dTimer);
      if (dRes.status === 429 && isRapid) {
        await pauseOpenCriticUntilTomorrow();
        continue;
      }
      if (dRes.ok) detail = await dRes.json();
    } catch {
      clearTimeout(dTimer);
    }
    if (!detail) continue;
    checked = true;
    const rawScore = Number(detail.topCriticScore);
    if (!Number.isFinite(rawScore) || rawScore < 0) continue;
    const slug = slugifyGameTitle(detail.name || best.name || 'game') || 'game';
    return {
      found: {
        score: Math.min(100, Math.max(0, Math.round(rawScore))),
        tier: detail.tier || null,
        url: `https://opencritic.com/game/${best.id}/${slug}`
      },
      checked: true
    };
  }
  return { found: null, checked };
}

const MC_LOGIC_VERSION = 7;

async function ensureExternalRatings(appId, gameTitle, force = false, opts = {}) {
  const numAppId = Number(appId) || 0;
  const cleanTitle = String(gameTitle || '').trim();
  if (numAppId <= 0 && !cleanTitle) return null;
  const gKey = numAppId > 0 ? `steam_${numAppId}` : `custom_${cleanTitle.toLowerCase()}`;
  const allowOc = opts.allowOc !== false;

  try {
    const existing = await pool.query('SELECT * FROM game_external_ratings WHERE game_key = $1', [gKey]);
    const row = existing.rows[0];
    const isUpToDateMc = row && Number(row.mc_version || 1) >= MC_LOGIC_VERSION;
    const hasBoth = row && row.mc_score !== null && row.oc_score !== null && isUpToDateMc;
    // OpenCritic was asked recently and doesn't know this game: don't spend the daily limit on it again yet.
    const ocRecentlyChecked = !!row && row.oc_score === null && (Date.now() - Number(row.oc_checked_at || 0)) < OC_RECHECK_MS;
    const FRESH_MS = hasBoth ? (14 * 24 * 60 * 60 * 1000) : (4 * 60 * 60 * 1000);

    // An update of both known scores, asked by the daily run. Scores set by hand stay as they are.
    const refresh = opts.refresh === true && !!hasBoth && !row.manual_override;
    const knownOcId = refresh ? (/opencritic\.com\/game\/(\d+)/.exec(row.oc_url || '') || [])[1] : null;

    if (row && !force && !refresh && isUpToDateMc) {
      if (row.manual_override && (!allowOc || row.oc_score !== null)) {
        return { mcScore: row.mc_score, mcUrl: row.mc_url, ocScore: row.oc_score, ocTier: row.oc_tier, ocUrl: row.oc_url };
      }
      if ((Date.now() - Number(row.updated_at || 0)) < FRESH_MS && (row.oc_score !== null || !allowOc || ocRecentlyChecked)) {
        return { mcScore: row.mc_score, mcUrl: row.mc_url, ocScore: row.oc_score, ocTier: row.oc_tier, ocUrl: row.oc_url };
      }
    }

    const needMc = force || refresh || !row || row.mc_score === null || !isUpToDateMc;
    const needOc = allowOc && (force || refresh || !row || (row.oc_score === null && !ocRecentlyChecked) || !isUpToDateMc);
    if (!needMc && !needOc) {
      return row ? { mcScore: row.mc_score, mcUrl: row.mc_url, ocScore: row.oc_score, ocTier: row.oc_tier, ocUrl: row.oc_url } : null;
    }

    const steamInfo = numAppId > 0 ? await fetchSteamEnglishInfo(numAppId) : null;
    const lookupTitle = (steamInfo && steamInfo.enTitle) ? steamInfo.enTitle : cleanTitle;

    const [mc, ocLookup] = await Promise.all([
      needMc ? fetchMetacriticBest(lookupTitle, steamInfo ? steamInfo.steamMc : null) : Promise.resolve(null),
      needOc ? fetchOpenCriticByTitle(lookupTitle, { budgetCap: opts.ocBudgetCap, knownId: knownOcId }) : Promise.resolve(null)
    ]);
    const oc = ocLookup ? ocLookup.found : null;
    const finalOcCheckedAt = (ocLookup && ocLookup.checked) ? Date.now() : (row ? (row.oc_checked_at || null) : null);

    const prevMcValid = row && (!row.mc_url || isMcUrlMatchingTitle(row.mc_url, lookupTitle));
    const finalMcScore = mc ? mc.score : (prevMcValid ? row.mc_score : null);
    const finalMcUrl = mc ? mc.url : (prevMcValid ? row.mc_url : null);
    const finalOcScore = oc ? oc.score : (row ? row.oc_score : null);
    const finalOcTier = oc ? oc.tier : (row ? row.oc_tier : null);
    const finalOcUrl = oc ? oc.url : (row ? row.oc_url : null);

    await pool.query(`
      INSERT INTO game_external_ratings (game_key, app_id, game_title, mc_score, mc_url, oc_score, oc_tier, oc_url, manual_override, mc_version, updated_at, oc_checked_at)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, FALSE, $9, $10, $11)
      ON CONFLICT (game_key) DO UPDATE SET
        game_title = EXCLUDED.game_title,
        mc_score = EXCLUDED.mc_score,
        mc_url = EXCLUDED.mc_url,
        oc_score = EXCLUDED.oc_score,
        oc_tier = EXCLUDED.oc_tier,
        oc_url = EXCLUDED.oc_url,
        manual_override = FALSE,
        mc_version = EXCLUDED.mc_version,
        updated_at = EXCLUDED.updated_at,
        oc_checked_at = EXCLUDED.oc_checked_at
    `, [gKey, numAppId, cleanTitle, finalMcScore, finalMcUrl, finalOcScore, finalOcTier, finalOcUrl, MC_LOGIC_VERSION, Date.now(), finalOcCheckedAt]);

    return {
      mcScore: finalMcScore,
      mcUrl: finalMcUrl,
      ocScore: finalOcScore,
      ocTier: finalOcTier,
      ocUrl: finalOcUrl
    };
  } catch (err) {
    console.error('[ExternalRatings] ensureExternalRatings error:', err.message);
    return null;
  }
}

let backfillRatingsRunning = false;
// The backfill runs at most once per this period. The time of the last run is kept in the
// database, so waking up from sleep on Render's free plan no longer starts it again.
const RATINGS_BACKFILL_EVERY_MS = 20 * 60 * 60 * 1000;

// Critics keep reviewing, so the scores we already show are asked again, the oldest first.
async function refreshOldestRatings(now = Date.now()) {
  const { rows } = await pool.query(`
    SELECT er.app_id, er.game_title, er.oc_url
    FROM game_external_ratings er
    WHERE er.mc_score IS NOT NULL AND er.oc_score IS NOT NULL
      AND COALESCE(er.manual_override, FALSE) = FALSE
      AND COALESCE(er.mc_version, 1) >= $1
      AND er.updated_at <= $2
      AND EXISTS (
        SELECT 1 FROM reviews r
        WHERE (CASE WHEN r.app_id > 0 THEN 'steam_' || r.app_id::text ELSE 'custom_' || LOWER(TRIM(r.game_title)) END) = er.game_key
      )
    ORDER BY er.updated_at ASC
    LIMIT $3
  `, [MC_LOGIC_VERSION, now - RATINGS_REFRESH_AFTER_MS, OC_REFRESH_PER_RUN]);
  let done = 0;
  for (const row of rows) {
    const need = /opencritic\.com\/game\/\d+/.test(row.oc_url || '') ? 1 : 2;
    if (OPENCRITIC_API_KEY && (await openCriticBudgetLeft(OC_BACKFILL_LIMIT)) < need) break;
    await ensureExternalRatings(row.app_id, row.game_title, false, { refresh: true, ocBudgetCap: OC_BACKFILL_LIMIT });
    done++;
    await new Promise(res => setTimeout(res, 500));
  }
  return done;
}

async function backfillExternalRatings() {
  if (backfillRatingsRunning) return;
  backfillRatingsRunning = true;
  try {
    const now = Date.now();
    // Claim today's run atomically: only proceeds if the last run was long enough ago.
    const claim = await pool.query(`
      INSERT INTO site_settings (key, value, updated_at)
      VALUES ('ratings_backfill_last_run', $1, $2)
      ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = EXCLUDED.updated_at
      WHERE site_settings.updated_at <= $3
      RETURNING key
    `, [String(now), now, now - RATINGS_BACKFILL_EVERY_MS]);
    if (!claim.rows.length) {
      console.log('[ExternalRatings] Auto-backfill skipped: already ran in the last 20h.');
      return;
    }

    console.log(`[ExternalRatings] Auto-backfill v${MC_LOGIC_VERSION} start (RAWG: ${RAWG_API_KEY ? 'ON' : 'OFF'}, OpenCritic: ${OPENCRITIC_API_KEY ? 'ON' : 'OFF'}, OC budget for backfill: ${OC_BACKFILL_LIMIT}/${OC_DAILY_LIMIT} requests per day)`);
    const ocRecheckBefore = now - OC_RECHECK_MS;
    const { rows } = await pool.query(`
      SELECT app_id, game_title, gkey, has_mc_v4, has_oc
      FROM (
        SELECT DISTINCT ON (sub.gkey)
          sub.app_id,
          sub.game_title,
          sub.gkey,
          sub.latest_at,
          (er.mc_score IS NOT NULL AND COALESCE(er.mc_version, 1) >= $1) AS has_mc_v4,
          (COALESCE(er.mc_version, 1) >= $1 AND (er.oc_score IS NOT NULL OR COALESCE(er.oc_checked_at, 0) > $2)) AS has_oc
        FROM (
          SELECT r.app_id, r.game_title, r.created_at AS latest_at,
            CASE WHEN r.app_id > 0 THEN 'steam_' || r.app_id::text ELSE 'custom_' || LOWER(TRIM(r.game_title)) END AS gkey
          FROM reviews r
        ) sub
        LEFT JOIN game_external_ratings er ON er.game_key = sub.gkey
        WHERE er.game_key IS NULL
          OR COALESCE(er.mc_version, 1) < $1
          OR er.mc_score IS NULL
          OR (er.oc_score IS NULL AND COALESCE(er.oc_checked_at, 0) <= $2)
        ORDER BY sub.gkey, sub.latest_at DESC
      ) t
      ORDER BY has_mc_v4 ASC, latest_at DESC
      LIMIT 250
    `, [MC_LOGIC_VERSION, ocRecheckBefore]);
    console.log(`[ExternalRatings] Queued ${rows.length} games for MC/OC check.`);
    let ocLookups = 0;
    for (const row of rows) {
      // A lookup needs up to 2 requests (search + details); stop OC lookups when the backfill share is used up.
      const wantOc = !row.has_oc && (OPENCRITIC_API_KEY
        ? (await openCriticBudgetLeft(OC_BACKFILL_LIMIT - OC_REFRESH_PER_RUN)) >= 2
        : ocLookups < 10);
      if (wantOc) ocLookups++;
      if (row.has_mc_v4 && !wantOc) continue;
      await ensureExternalRatings(row.app_id, row.game_title, false, { allowOc: !!wantOc, ocBudgetCap: OC_BACKFILL_LIMIT });
      await new Promise(res => setTimeout(res, 500));
    }
    const refreshed = await refreshOldestRatings(now);
    console.log(`[ExternalRatings] Auto-backfill done (OC lookups this run: ${ocLookups}, known scores updated: ${refreshed}).`);
  } catch (err) {
    console.error('[ExternalRatings] Backfill error:', err.message);
  } finally {
    backfillRatingsRunning = false;
  }
}

setInterval(() => {
  backfillExternalRatings().catch(() => {});
}, 4 * 60 * 60 * 1000);

// ==================== EXPRESS APP ====================
const app = express();
app.set('trust proxy', 1);
// Marks answers of this server, so the page and its service worker can tell them
// from the hosting's own page shown while the free server is waking up.
app.use((req, res, next) => {
  res.setHeader('X-Atoq-App', '1');
  next();
});
app.use(express.json({ limit: '5mb' }));
app.use(express.static(path.join(__dirname, 'public')));

// Health check for the daily keep-alive (GitHub Actions). It reads one real
// table, so the visit counts as database activity and the free Supabase
// project is not paused for inactivity. It makes no OpenCritic requests.
app.get('/api/health', async (req, res) => {
  res.set('Cache-Control', 'no-store');
  if (!DATABASE_URL) return res.status(503).json({ ok: false, db: false });
  try {
    await pool.query('SELECT 1 FROM users LIMIT 1');
    res.json({ ok: true, db: true });
  } catch (err) {
    console.error('Health check DB error:', err.message);
    res.status(503).json({ ok: false, db: false });
  }
});

const PIN_COOKIE_NAME = 'atoq_pin_ok';
let cachedAccessCode = null;
let cachedAccessCodeLoaded = false;

async function getSiteAccessCode() {
  if (cachedAccessCodeLoaded) return cachedAccessCode;
  try {
    const { rows } = await pool.query("SELECT value FROM site_settings WHERE key = 'access_code' LIMIT 1");
    if (rows[0]) {
      const val = String(rows[0].value || '').trim();
      cachedAccessCode = /^\d{4}$/.test(val) ? val : '';
    } else {
      const envCode = String(process.env.SITE_ACCESS_CODE || '').trim();
      cachedAccessCode = /^\d{4}$/.test(envCode) ? envCode : '';
    }
    cachedAccessCodeLoaded = true;
  } catch {
    return '';
  }
  return cachedAccessCode;
}

function makePinToken(code) {
  return signSteamId('pin_' + crypto.createHash('sha256').update(String(code) + ':' + SESSION_SECRET).digest('hex').slice(0, 24));
}

function hasValidPinCookie(cookies, activeCode) {
  if (!activeCode) return true;
  const raw = cookies && cookies[PIN_COOKIE_NAME];
  if (!raw) return false;
  const verified = verifyCookieValue(raw);
  const expected = 'pin_' + crypto.createHash('sha256').update(String(activeCode) + ':' + SESSION_SECRET).digest('hex').slice(0, 24);
  return verified === expected;
}

function setPinCookie(req, res, code) {
  const isSecure = !getBaseUrl(req).startsWith('http://');
  const maxAge = 30 * 24 * 60 * 60;
  res.append('Set-Cookie', `${PIN_COOKIE_NAME}=${encodeURIComponent(makePinToken(code))}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${isSecure ? '; Secure' : ''}`);
}

const PIN_WINDOW_MS = 5 * 60 * 1000;
const PIN_MAX_ATTEMPTS = 12;
const pinAttempts = new Map();

// Who is entering the code. A visitor can write anything into X-Forwarded-For: the proxies in
// front of the site only add to it. CF-Connecting-IP is set by Cloudflare, which stands in front
// of every Render site, so on Render that one is used. Without it, the address that the nearest
// proxy saw (req.ip) is used, which the visitor can't choose either.
function visitorKey(req) {
  const fromCloudflare = process.env.RENDER ? String(req.headers['cf-connecting-ip'] || '').trim() : '';
  const ip = net.isIP(fromCloudflare) ? fromCloudflare : String(req.ip || 'unknown');
  if (net.isIP(ip) !== 6 || ip.toLowerCase().startsWith('::ffff:')) return ip;
  // One home connection gets a whole /64 block of IPv6 addresses, so the block counts as one visitor.
  try {
    const [head, tail] = new URL(`http://[${ip}]/`).hostname.slice(1, -1).split('::');
    const left = head ? head.split(':') : [];
    const right = tail ? tail.split(':') : [];
    const full = tail === undefined ? left : [...left, ...Array(8 - left.length - right.length).fill('0'), ...right];
    return full.slice(0, 4).join(':') + '::/64';
  } catch {
    return ip;
  }
}

app.use(async (req, res, next) => {
  const cookies = parseCookies(req);
  req.cookies = cookies;
  req.activeAccessCode = await getSiteAccessCode();
  req.pinValid = hasValidPinCookie(cookies, req.activeAccessCode);
  const steamId = verifyCookieValue(cookies[COOKIE_NAME]);
  if (steamId) {
    try {
      const { rows } = await pool.query('SELECT * FROM users WHERE steam_id = $1', [steamId]);
      const found = rows[0] || null;
      if (found && found.is_banned && !isAdminUser(found)) {
        req.bannedUser = found;
        req.user = null;
      } else {
        req.user = found;
      }
    } catch (err) {
      console.error('DB user lookup error:', err.message);
      req.user = null;
    }
  }
  next();
});

function requireAuth(req, res, next) {
  if (req.bannedUser) {
    return res.status(403).json({ error: 'Ваш аккаунт заблокирован администратором', banned: true });
  }
  if (!req.user) {
    return res.status(401).json({ error: 'Требуется авторизация через Steam' });
  }
  if (req.activeAccessCode && !req.pinValid && !isAdminUser(req.user)) {
    return res.status(403).json({ error: 'Требуется 4-значный код доступа', pinRequired: true });
  }
  next();
}

function requireAdmin(req, res, next) {
  if (!req.user || !isAdminUser(req.user)) {
    return res.status(403).json({ error: 'Доступно только администратору' });
  }
  next();
}

// ==================== DIRECT STEAM OPENID 2.0 ====================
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

app.get('/auth/steam', (req, res) => {
  if (req.activeAccessCode && !req.pinValid && !isAdminUser(req.user)) {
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

app.get('/auth/steam/return', async (req, res) => {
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

app.post('/api/logout', (req, res) => {
  clearAuthCookie(res);
  res.json({ ok: true });
});

app.get('/api/me', async (req, res) => {
  // Auto-heal fallback Steam_xxxxxx nickname or missing avatar automatically
  if (req.user && (/^Steam_\d+$/.test(req.user.name) || !req.user.avatar)) {
    try {
      const prof = await fetchSteamProfile(req.user.steam_id);
      if (prof.found) {
        const { rows } = await pool.query(
          `UPDATE users SET name = $1, avatar = CASE WHEN $2 <> '' THEN $2 ELSE avatar END, profile_url = $3 WHERE steam_id = $4 RETURNING *`,
          [prof.name, prof.avatar, prof.profileUrl, req.user.steam_id]
        );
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
  const pinRequired = Boolean(req.activeAccessCode && !req.pinValid && !isAdm);
  if (pinRequired) {
    return res.json({ user: null, banned: false, pinRequired: true });
  }
  res.json({ user: req.user ? { ...req.user, isAdmin: isAdm } : null, banned: false, pinRequired: false });
});

app.get('/api/users', requireAuth, async (req, res) => {
  try {
    const { rows } = await pool.query('SELECT steam_id, name, avatar, profile_url, created_at FROM users WHERE COALESCE(is_banned, FALSE) = FALSE ORDER BY created_at DESC');
    res.json({ users: rows });
  } catch (err) {
    res.status(500).json({ error: 'Ошибка загрузки пользователей' });
  }
});

// ==================== 4-DIGIT ACCESS CODE & ADMIN MODERATION ====================
app.post('/api/access-code/verify', async (req, res) => {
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

app.get('/api/admin/overview', requireAuth, requireAdmin, async (req, res) => {
  try {
    const activeCode = await getSiteAccessCode();
    const { rows } = await pool.query(`
      SELECT u.steam_id, u.name, u.avatar, u.is_banned, u.banned_at, u.created_at,
        (SELECT COUNT(*)::int FROM reviews r WHERE r.user_steam_id = u.steam_id) AS review_count
      FROM users u
      ORDER BY COALESCE(u.is_banned, FALSE) DESC, u.created_at DESC
    `);
    const allUsers = rows.map(r => ({
      steam_id: r.steam_id,
      name: r.name,
      avatar: r.avatar,
      isBanned: Boolean(r.is_banned),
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

app.post('/api/admin/access-code', requireAuth, requireAdmin, async (req, res) => {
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
    cachedAccessCode = raw;
    cachedAccessCodeLoaded = true;
    if (raw) setPinCookie(req, res, raw);
    res.json({ ok: true, accessCode: raw, accessCodeEnabled: Boolean(raw) });
  } catch (err) {
    res.status(500).json({ error: 'Не удалось сохранить код доступа' });
  }
});

app.post('/api/admin/users/:steamId/ban', requireAuth, requireAdmin, async (req, res) => {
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

app.delete('/api/admin/reactions', requireAuth, requireAdmin, async (req, res) => {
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

// ==================== REAL STEAM LIBRARY (WITH DB CACHE + RETRY) ====================
app.get('/api/steam/library', requireAuth, async (req, res) => {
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

app.get('/api/steam/cover/:appId', async (req, res) => {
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

app.get('/api/steam/poster/:appId', async (req, res) => {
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

const steamBrowseCache = new Map();

app.get('/api/steam/browse', requireAuth, async (req, res) => {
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

app.get('/api/steam/search', requireAuth, async (req, res) => {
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

// ==================== REVIEWS, VOTES & COMMENTS ====================
// The whole feed, or with `onlyId` just that review in the same form.
async function hydrateReviews(onlyId = null) {
  const args = onlyId ? [onlyId] : [];
  const ofReview = col => onlyId ? `WHERE ${col} = $1` : '';
  const ofGame = onlyId ? `WHERE game_key = (
      SELECT CASE WHEN app_id > 0 THEN 'steam_' || app_id::text ELSE 'custom_' || LOWER(TRIM(game_title)) END
      FROM reviews WHERE id = $1
    )` : '';
  const [revRes, voteRes, commRes, reactRes, customMetaRes, extRatingsRes] = await Promise.all([
    pool.query(`
      SELECT r.*, u.name AS author_name, u.avatar AS author_avatar, u.profile_url AS author_url, gt.tags_json AS game_tags_json, gt.genres_json AS game_genres_json, gt.user_tags_json AS game_user_tags_json
      FROM reviews r
      JOIN users u ON u.steam_id = r.user_steam_id
      LEFT JOIN game_tags gt ON gt.app_id = r.app_id
      ${ofReview('r.id')}
      ORDER BY r.created_at DESC
    `, args),
    pool.query(`SELECT * FROM votes ${ofReview('review_id')}`, args),
    pool.query(`
      SELECT c.*, u.name AS author_name, u.avatar AS author_avatar
      FROM comments c
      JOIN users u ON u.steam_id = c.user_steam_id
      ${ofReview('c.review_id')}
      ORDER BY c.created_at ASC
    `, args),
    pool.query(`SELECT * FROM reactions ${ofReview('review_id')}`, args),
    pool.query(`SELECT * FROM custom_game_meta ${ofGame}`, args),
    pool.query(`SELECT * FROM game_external_ratings ${ofGame}`, args)
  ]);

  const extRatingsMap = {};
  extRatingsRes.rows.forEach(er => {
    extRatingsMap[er.game_key] = {
      mcScore: er.mc_score !== null && er.mc_score !== undefined ? Number(er.mc_score) : null,
      mcUrl: er.mc_url || null,
      ocScore: er.oc_score !== null && er.oc_score !== undefined ? Number(er.oc_score) : null,
      ocTier: er.oc_tier || null,
      ocUrl: er.oc_url || null
    };
  });

  const customMetaMap = {};
  customMetaRes.rows.forEach(cm => {
    try {
      customMetaMap[cm.game_key] = {
        genres: JSON.parse(cm.genres_json || '[]'),
        labels: JSON.parse(cm.labels_json || '[]'),
        tags: JSON.parse(cm.tags_json || '[]')
      };
    } catch {}
  });

  const mergeUnique = (a, b) => {
    const out = [];
    const seen = new Set();
    [...(a || []), ...(b || [])].forEach(item => {
      const clean = String(item || '').trim();
      if (clean && !seen.has(clean.toLowerCase())) {
        seen.add(clean.toLowerCase());
        out.push(clean);
      }
    });
    return out;
  };

  const likesMap = {};
  const dislikesMap = {};
  voteRes.rows.forEach(v => {
    if (v.vote === 1) (likesMap[v.review_id] ||= []).push(v.user_steam_id);
    if (v.vote === -1) (dislikesMap[v.review_id] ||= []).push(v.user_steam_id);
  });

  const commentsMap = {};
  commRes.rows.forEach(c => {
    (commentsMap[c.review_id] ||= []).push({
      id: c.id,
      userId: c.user_steam_id,
      authorName: c.author_name,
      authorAvatar: c.author_avatar,
      text: c.text,
      replyToId: c.reply_to_id || null,
      replyToAuthor: c.reply_to_author || null,
      replyToText: c.reply_to_text || null,
      createdAt: Number(c.created_at)
    });
  });

  const reactionsMap = {};
  reactRes.rows.forEach(rx => {
    const bucket = (reactionsMap[rx.review_id] ||= {});
    (bucket[rx.emoji] ||= []).push(rx.user_steam_id);
  });

  return revRes.rows.map(r => {
    const gKey = r.app_id > 0 ? `steam_${r.app_id}` : `custom_${String(r.game_title || '').trim().toLowerCase()}`;
    const cMeta = customMetaMap[gKey] || { genres: [], tags: [] };
    const baseGenres = r.app_id > 0
      ? (r.game_genres_json ? JSON.parse(r.game_genres_json) : (r.game_tags_json ? JSON.parse(r.game_tags_json) : []))
      : ['Сторонняя игра'];
    const baseTags = r.app_id > 0
      ? (r.game_user_tags_json ? JSON.parse(r.game_user_tags_json) : [])
      : [];
    return {
    id: r.id,
    userId: r.user_steam_id,
    authorName: r.author_name,
    authorAvatar: r.author_avatar,
    appId: r.app_id,
    gameTitle: r.game_title,
    gameImg: r.game_img,
    gameGenres: mergeUnique(baseGenres, cMeta.genres),
    gameLabels: mergeUnique(baseTags, cMeta.labels),
    gameTags: mergeUnique([], cMeta.tags),
    customGenres: cMeta.genres,
    customLabels: cMeta.labels || [],
    customTags: cMeta.tags,
    externalRatings: extRatingsMap[gKey] || null,
    scores: {
      gameplay: r.gameplay,
      visuals: r.visuals,
      narrative: r.narrative,
      audio: r.audio,
      emotions: r.emotions
    },
    total: r.total,
    noNarrative: Boolean(r.no_narrative),
    hoursPlayed: r.hours_played !== null && r.hours_played !== undefined ? Number(r.hours_played) : null,
    currentHours: r.current_hours !== null && r.current_hours !== undefined ? Number(r.current_hours) : null,
    achUnlocked: r.ach_unlocked !== null && r.ach_unlocked !== undefined ? Number(r.ach_unlocked) : null,
    achTotal: r.ach_total !== null && r.ach_total !== undefined ? Number(r.ach_total) : null,
    text: r.text,
    createdAt: Number(r.created_at),
    likes: likesMap[r.id] || [],
    dislikes: dislikesMap[r.id] || [],
    comments: commentsMap[r.id] || [],
    reactions: reactionsMap[r.id] || {}
    };
  });
}

app.get('/api/reviews', requireAuth, async (req, res) => {
  try {
    res.json({ reviews: await hydrateReviews() });
    if (req.user && req.user.steam_id) {
      refreshUserAchievementsInBg(req.user.steam_id).catch(() => {});
    }
  } catch (err) {
    res.status(500).json({ error: 'Ошибка загрузки ленты' });
  }
});

app.post('/api/reviews', requireAuth, async (req, res) => {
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

app.put('/api/reviews/:id', requireAuth, async (req, res) => {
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

app.delete('/api/reviews/:id', requireAuth, async (req, res) => {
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

// A like, a reaction or a comment changes one review, so a page that asks with ?one=1
// gets only that review. Pages opened before this version still get the whole feed.
async function changedReviews(req, reviewId) {
  if (req.query.one !== '1') return { reviews: await hydrateReviews() };
  const [review] = await hydrateReviews(reviewId);
  return { review: review || null };
}

app.post('/api/reviews/:id/vote', requireAuth, async (req, res) => {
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

const ALLOWED_EMOJIS = ['🔥', '❤️', '😂', '🤯', '💯', '👑', '🐐', '🗿', '💀', '🤡', '🤮', '💩', '😢', '⚡', '🎯', '🫡'];

app.post('/api/reviews/:id/react', requireAuth, async (req, res) => {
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

app.post('/api/reviews/:id/comments', requireAuth, async (req, res) => {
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

app.delete('/api/comments/:id', requireAuth, async (req, res) => {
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

function broadcastSseEvent(payload) {
  const line = `data: ${JSON.stringify(payload)}\n\n`;
  for (const set of notifClients.values()) {
    for (const res of set) {
      try { res.write(line); } catch {}
    }
  }
}

const userAchLastCheck = new Map();
const userAchInFlight = new Set();

async function syncUserPlaytimeHours(steamId) {
  if (!STEAM_API_KEY || !steamId) return;
  try {
    const { rows: revRows } = await pool.query(
      'SELECT id, app_id, hours_played, current_hours FROM reviews WHERE user_steam_id = $1 AND app_id > 0',
      [steamId]
    );
    if (!revRows.length) return;
    const url = `https://api.steampowered.com/IPlayerService/GetOwnedGames/v1/?key=${encodeURIComponent(STEAM_API_KEY)}&steamid=${encodeURIComponent(steamId)}&include_played_free_games=true&format=json`;
    const r = await fetchWithRetry(url, 2);
    if (!r.ok) return;
    const data = await r.response.json();
    const games = (data && data.response && data.response.games) || [];
    if (!games.length) return;

    const hoursByApp = new Map();
    for (const g of games) {
      const hrs = Math.round(((Number(g.playtime_forever) || 0) / 60) * 10) / 10;
      if (hrs > 0) hoursByApp.set(Number(g.appid), hrs);
    }

    for (const rev of revRows) {
      const liveHrs = hoursByApp.get(Number(rev.app_id));
      if (!liveHrs) continue;
      const prevCur = rev.current_hours !== null && rev.current_hours !== undefined ? Number(rev.current_hours) : null;
      const baseHrs = rev.hours_played !== null && rev.hours_played !== undefined ? Number(rev.hours_played) : null;
      const effectiveHrs = baseHrs !== null ? Math.max(liveHrs, baseHrs) : liveHrs;
      if (prevCur === null || Math.abs(effectiveHrs - prevCur) >= 0.1) {
        await pool.query('UPDATE reviews SET current_hours = $1 WHERE id = $2', [effectiveHrs, rev.id]);
        broadcastSseEvent({
          eventType: 'hours_updated',
          reviewId: rev.id,
          userId: steamId,
          currentHours: effectiveHrs
        });
      }
    }
  } catch (err) {
    console.warn('[LiveHours] sync error:', err.message);
  }
}

async function refreshUserAchievementsInBg(steamId, force = false) {
  if (!STEAM_API_KEY || !steamId) return;
  const now = Date.now();
  const COOLDOWN_MS = 15 * 60 * 1000;
  if (!force && (now - (userAchLastCheck.get(steamId) || 0)) < COOLDOWN_MS) return;
  if (userAchInFlight.has(steamId)) return;
  userAchInFlight.add(steamId);
  userAchLastCheck.set(steamId, now);
  try {
    await syncUserPlaytimeHours(steamId);
    const staleCutoff = now - COOLDOWN_MS;
    const platCutoff = now - (7 * 24 * 60 * 60 * 1000);
    const { rows } = await pool.query(`
      SELECT id, app_id, game_title, ach_unlocked, ach_total
      FROM reviews
      WHERE user_steam_id = $1
        AND app_id > 0
        AND (
          ( (ach_total IS NULL OR ach_total = 0 OR ach_unlocked < ach_total) AND COALESCE(ach_updated_at, 0) < $2 )
          OR ( ach_total > 0 AND ach_unlocked >= ach_total AND COALESCE(ach_updated_at, 0) < $3 )
        )
      ORDER BY created_at DESC
      LIMIT 30
    `, [steamId, staleCutoff, platCutoff]);

    for (const r of rows) {
      const ach = await fetchSteamAchievements(steamId, Number(r.app_id));
      const ts = Date.now();
      if (ach) {
        const changed = Number(r.ach_unlocked) !== ach.unlocked || Number(r.ach_total) !== ach.total;
        await pool.query(
          'UPDATE reviews SET ach_unlocked = $1, ach_total = $2, ach_updated_at = $3 WHERE id = $4',
          [ach.unlocked, ach.total, ts, r.id]
        );
        if (changed) {
          broadcastSseEvent({
            eventType: 'achievements_updated',
            reviewId: r.id,
            userId: steamId,
            gameTitle: r.game_title,
            achUnlocked: ach.unlocked,
            achTotal: ach.total
          });
        }
      } else {
        await pool.query('UPDATE reviews SET ach_updated_at = $1 WHERE id = $2', [ts, r.id]);
      }
      await new Promise(res => setTimeout(res, 350));
    }
  } catch (err) {
    console.warn('[LiveAch] refresh error:', err.message);
  } finally {
    userAchInFlight.delete(steamId);
  }
}

async function refreshAllIncompleteAchievements() {
  if (!STEAM_API_KEY) return;
  try {
    const { rows } = await pool.query(`
      SELECT DISTINCT user_steam_id FROM reviews
      WHERE app_id > 0
      LIMIT 40
    `);
    for (const row of rows) {
      await refreshUserAchievementsInBg(row.user_steam_id, false);
    }
  } catch {}
}

setInterval(() => {
  refreshAllIncompleteAchievements().catch(() => {});
}, 3 * 60 * 60 * 1000);

app.get('/api/notifications/stream', requireAuth, (req, res) => {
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

app.get('/api/notifications', requireAuth, async (req, res) => {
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

app.post('/api/notifications/read', requireAuth, async (req, res) => {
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

app.delete('/api/notifications', requireAuth, async (req, res) => {
  try {
    await pool.query('DELETE FROM notifications WHERE recipient_steam_id = $1', [req.user.steam_id]);
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: 'Ошибка очистки уведомлений' });
  }
});

app.post('/api/games/meta', requireAuth, async (req, res) => {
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

app.post('/api/games/ratings/prefetch', requireAuth, async (req, res) => {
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

app.post('/api/games/ratings/refresh', requireAuth, async (req, res) => {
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

async function fetchAllLists() {
  const { rows } = await pool.query('SELECT * FROM user_game_lists ORDER BY sort_order ASC, created_at DESC');
  return rows.map(r => ({
    id: r.id,
    userId: r.user_steam_id,
    listType: r.list_type,
    appId: Number(r.app_id) || 0,
    gameTitle: r.game_title,
    gameImg: r.game_img || '',
    sortOrder: Number(r.sort_order) || 0,
    createdAt: Number(r.created_at)
  }));
}

app.get('/api/lists', requireAuth, async (req, res) => {
  try {
    res.json({ lists: await fetchAllLists() });
  } catch (err) {
    res.status(500).json({ error: 'Ошибка загрузки списков игр' });
  }
});

app.post('/api/lists', requireAuth, async (req, res) => {
  try {
    const { listType, appId, gameTitle, gameImg } = req.body || {};
    if (!['want', 'playing'].includes(listType) || !gameTitle) {
      return res.status(400).json({ error: 'Укажите игру и список' });
    }
    const numAppId = Number(appId) || 0;
    const cleanTitle = String(gameTitle).trim().slice(0, 150);
    const cleanImg = gameImg ? String(gameImg) : (numAppId > 0 ? `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${numAppId}/header.jpg` : '');

    // Check if this game is already in user's lists — if so, move/update it cleanly instead of duplicating
    const existing = numAppId > 0
      ? await pool.query('SELECT id FROM user_game_lists WHERE user_steam_id = $1 AND app_id = $2 LIMIT 1', [req.user.steam_id, numAppId])
      : await pool.query('SELECT id FROM user_game_lists WHERE user_steam_id = $1 AND app_id = 0 AND LOWER(TRIM(game_title)) = LOWER(TRIM($2)) LIMIT 1', [req.user.steam_id, cleanTitle]);

    const minRes = await pool.query('SELECT COALESCE(MIN(sort_order), 1) AS min_ord FROM user_game_lists WHERE user_steam_id = $1 AND list_type = $2', [req.user.steam_id, listType]);
    const nextSortOrder = (Number(minRes.rows[0]?.min_ord) || 1) - 1;

    if (existing.rows[0]) {
      await pool.query('UPDATE user_game_lists SET list_type = $1, game_img = COALESCE(NULLIF($2, \'\'), game_img), sort_order = $3, created_at = $4 WHERE id = $5', [listType, cleanImg, nextSortOrder, Date.now(), existing.rows[0].id]);
      return res.json({ id: existing.rows[0].id, lists: await fetchAllLists() });
    }

    const id = 'lst_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7);
    await pool.query(`
      INSERT INTO user_game_lists (id, user_steam_id, list_type, app_id, game_title, game_img, sort_order, created_at)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
    `, [id, req.user.steam_id, listType, numAppId, cleanTitle, cleanImg, nextSortOrder, Date.now()]);

    res.status(201).json({ id, lists: await fetchAllLists() });
  } catch (err) {
    res.status(500).json({ error: 'Ошибка добавления игры в список' });
  }
});

app.put('/api/lists/reorder', requireAuth, async (req, res) => {
  try {
    const { listType, orderedIds } = req.body || {};
    if (!['want', 'playing'].includes(listType) || !Array.isArray(orderedIds)) {
      return res.status(400).json({ error: 'Неверные данные сортировки' });
    }
    const cleanIds = orderedIds.map(x => String(x || '').trim()).filter(Boolean).slice(0, 500);
    if (!cleanIds.length) return res.json({ ok: true });
    await pool.query(`
      UPDATE user_game_lists AS u
      SET sort_order = v.ord
      FROM (
        SELECT unnest($1::text[]) AS id, generate_series(0, array_length($1::text[], 1) - 1) AS ord
      ) AS v
      WHERE u.id = v.id AND u.user_steam_id = $2 AND u.list_type = $3
    `, [cleanIds, req.user.steam_id, listType]);
    res.json({ ok: true });
  } catch (err) {
    console.error('Reorder lists error:', err);
    res.status(500).json({ error: 'Ошибка сохранения порядка игр' });
  }
});

app.patch('/api/lists/:id', requireAuth, async (req, res) => {
  try {
    const listType = req.body && req.body.listType;
    if (!['want', 'playing'].includes(listType)) return res.status(400).json({ error: 'Invalid listType' });
    const { rows } = await pool.query('SELECT user_steam_id FROM user_game_lists WHERE id = $1', [req.params.id]);
    if (!rows[0]) return res.status(404).json({ error: 'Запись не найдена' });
    if (rows[0].user_steam_id !== req.user.steam_id) return res.status(403).json({ error: 'Нет прав' });
    const minRes = await pool.query('SELECT COALESCE(MIN(sort_order), 1) AS min_ord FROM user_game_lists WHERE user_steam_id = $1 AND list_type = $2', [req.user.steam_id, listType]);
    const nextSortOrder = (Number(minRes.rows[0]?.min_ord) || 1) - 1;
    await pool.query('UPDATE user_game_lists SET list_type = $1, sort_order = $2, created_at = $3 WHERE id = $4', [listType, nextSortOrder, Date.now(), req.params.id]);
    res.json({ ok: true, lists: await fetchAllLists() });
  } catch (err) {
    res.status(500).json({ error: 'Ошибка перемещения игры' });
  }
});

app.delete('/api/lists/:id', requireAuth, async (req, res) => {
  try {
    const { rows } = await pool.query('SELECT user_steam_id FROM user_game_lists WHERE id = $1', [req.params.id]);
    if (!rows[0]) return res.status(404).json({ error: 'Запись не найдена' });
    if (rows[0].user_steam_id !== req.user.steam_id) return res.status(403).json({ error: 'Нет прав' });
    await pool.query('DELETE FROM user_game_lists WHERE id = $1', [req.params.id]);
    res.json({ ok: true, lists: await fetchAllLists() });
  } catch (err) {
    res.status(500).json({ error: 'Ошибка удаления игры из списка' });
  }
});

initDb()
  .then(() => {
    app.listen(PORT, () => console.log(`AToQcritics server running on port ${PORT}`));
  })
  .catch(err => {
    console.error('Не удалось инициализировать базу данных:', err);
    process.exit(1);
  });
