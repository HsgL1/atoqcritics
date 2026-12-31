// Кто зашёл и что ему можно: код доступа, вошедший человек, админ.
const crypto = require('crypto');
const net = require('net');
const { isAdminUser } = require('./config');
const { getBaseUrl } = require('./http');
const { signSteamId, SESSION_SECRET, verifyCookieValue, parseCookies, COOKIE_NAME } = require('./session');
const { pool } = require('./db');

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

function setSiteAccessCode(code) {
  cachedAccessCode = code;
  cachedAccessCodeLoaded = true;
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

// The database is across the ocean: asking it who came adds 0.15 s to every request. So a found
// person is remembered for a minute. A ban, trust or a new name must work at once, so whoever
// changes the users table calls forgetVisitor.
const VISITOR_TTL_MS = 60 * 1000;
const visitors = new Map();
let visitorChanges = 0;

async function findVisitor(steamId) {
  const known = visitors.get(steamId);
  if (known && Date.now() - known.ts < VISITOR_TTL_MS) return { ...known.user };
  const before = visitorChanges;
  const { rows } = await pool.query('SELECT * FROM users WHERE steam_id = $1', [steamId]);
  // An answer that was on its way while someone changed is already out of date
  if (rows[0] && before === visitorChanges) visitors.set(steamId, { ts: Date.now(), user: rows[0] });
  return rows[0] ? { ...rows[0] } : null;
}

function forgetVisitor(steamId) {
  visitorChanges++;
  visitors.delete(String(steamId));
}

// Runs before every address below it: finds out who came and whether the access code was entered.
async function loadVisitor(req, res, next) {
  const cookies = parseCookies(req);
  req.cookies = cookies;
  req.activeAccessCode = await getSiteAccessCode();
  req.pinValid = hasValidPinCookie(cookies, req.activeAccessCode);
  const steamId = verifyCookieValue(cookies[COOKIE_NAME]);
  if (steamId) {
    try {
      const found = await findVisitor(steamId);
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
}

// Код доступа не спрашивают у админа и у тех, кого админ отметил доверенными.
function needsAccessCode(req) {
  return Boolean(req.activeAccessCode && !req.pinValid && !isAdminUser(req.user) && !(req.user && req.user.is_trusted));
}

function requireAuth(req, res, next) {
  if (req.bannedUser) {
    return res.status(403).json({ error: 'Ваш аккаунт заблокирован администратором', banned: true });
  }
  if (!req.user) {
    return res.status(401).json({ error: 'Требуется авторизация через Steam' });
  }
  if (needsAccessCode(req)) {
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

module.exports = {
  getSiteAccessCode,
  setSiteAccessCode,
  setPinCookie,
  PIN_WINDOW_MS,
  PIN_MAX_ATTEMPTS,
  pinAttempts,
  visitorKey,
  loadVisitor,
  forgetVisitor,
  needsAccessCode,
  requireAuth,
  requireAdmin
};
