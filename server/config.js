// Настройки: всё, что сервер берёт из переменных окружения, и список админов.

const PORT = process.env.PORT || 3000;
const STEAM_API_KEY = (process.env.STEAM_API_KEY || '').trim().replace(/^["']|["']$/g, '');
const DATABASE_URL = (process.env.DATABASE_URL || '').trim().replace(/^["']|["']$/g, '');
const OPENCRITIC_API_KEY = (process.env.OPENCRITIC_API_KEY || process.env.RAPIDAPI_KEY || '').trim().replace(/^["']|["']$/g, '');
const RAWG_API_KEY = (process.env.RAWG_API_KEY || '').trim().replace(/^["']|["']$/g, '');

const ADMIN_STEAM_IDS = new Set(
  (process.env.ADMIN_STEAM_IDS || '76561198211793707')
    .split(',')
    .map(s => s.trim())
    .filter(Boolean)
);

function isAdminUser(user) {
  return Boolean(user && ADMIN_STEAM_IDS.has(String(user.steam_id)));
}

module.exports = {
  PORT,
  STEAM_API_KEY,
  DATABASE_URL,
  OPENCRITIC_API_KEY,
  RAWG_API_KEY,
  ADMIN_STEAM_IDS,
  isAdminUser
};
