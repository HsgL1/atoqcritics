// Вход: ключ подписи и подписанные куки.
const crypto = require('crypto');
const { STEAM_API_KEY, DATABASE_URL } = require('./config');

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

module.exports = {
  SESSION_SECRET,
  COOKIE_NAME,
  signSteamId,
  verifyCookieValue,
  parseCookies,
  setAuthCookie,
  clearAuthCookie
};
